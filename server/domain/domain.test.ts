import test from 'node:test';
import assert from 'node:assert/strict';
import { resetDbForTests } from '../db.ts';
import { evaluateCompanyAgainstIcp } from './icpEngine.ts';
import {
  classifyLeadPriority,
  computeLeadScore,
  DEFAULT_SCORING_WEIGHTS,
  validateScoringWeights,
} from './scoringEngine.ts';
import { parseCsv, sanitizeCsvCell, serializeToCsv } from './csvUtils.ts';
import {
  hashPassword,
  normalizeDomain,
  signSessionToken,
  SlidingWindowRateLimiter,
  validatePublicHttpUrl,
  verifyPassword,
  verifySessionToken,
} from './security.ts';
import type {
  BuyerPersona,
  Company,
  CompanySignal,
  CompanyTechnology,
  ICPProfile,
  ResearchSource,
} from '../../src/types/gtm.ts';

function makeSampleCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 1,
    name: 'AgentGrid Labs',
    normalizedDomain: 'agentgrid.dev',
    website: 'https://agentgrid.dev',
    headquarters: 'San Francisco, CA',
    geography: 'North America',
    industry: 'AI Developer Tools',
    aiCategory: 'AI Agents & Agent Infrastructure',
    description: 'Builds deterministic sandboxes, evaluation harnesses, and trace observability for autonomous AI agents.',
    companyStage: 'Series A',
    employeeRange: '25-50',
    engineeringTeamSize: '15-35',
    businessModel: 'Usage-based + Enterprise SaaS',
    aiInvolvement: 'Core multi-agent runtime and LLM tool-use evaluation platform',
    hiringSummary: 'Hiring Senior Platform Engineer and AI Systems Engineer',
    infrastructureNeeds: 'Low-latency container isolation, GPU inference routing, trace observability',
    technicalPainPoints: 'Agent sandbox cold-start latency and LLM eval regression reliability',
    researchStatus: 'researched',
    dataOrigin: 'demo_fixture',
    isDemoData: true,
    lastVerifiedAt: '2026-11-15T10:00:00.000Z',
    createdAt: '2026-11-15T10:00:00.000Z',
    updatedAt: '2026-11-15T10:00:00.000Z',
    ...overrides,
  };
}

function makeSampleIcp(overrides: Partial<ICPProfile> = {}): ICPProfile {
  return {
    id: 1,
    name: 'AI Agent & DevTools Series A',
    description: 'B2B AI agent and developer tool startups scaling production workloads',
    targetIndustries: ['AI Developer Tools', 'AI Infrastructure'],
    targetStages: ['Seed', 'Series A', 'Series B'],
    employeeRanges: ['11-25', '25-50', '51-150'],
    geographies: ['North America', 'Europe'],
    requiredTechStack: ['TypeScript', 'Python', 'Kubernetes'],
    aiCategories: ['AI Agents', 'LLM Applications', 'Developer Tools'],
    hiringSignalsRequired: ['Platform Engineer', 'AI', 'MLOps'],
    engineeringTeamSizes: ['10-25', '15-35', '25-60'],
    infrastructureRequirements: ['container', 'observability', 'GPU'],
    painPoints: ['latency', 'reliability', 'eval'],
    isDefault: true,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

test('SQLite schema initializes all 14 core tables and enforces unique domain constraint', () => {
  const db = resetDbForTests(':memory:');
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
    .all() as Array<{ name: string }>;
  const names = new Set(tables.map((t) => t.name));

  for (const required of [
    'companies',
    'company_websites',
    'company_technologies',
    'company_signals',
    'buyer_personas',
    'contacts',
    'icp_profiles',
    'lead_scores',
    'research_sources',
    'outbound_campaigns',
    'outbound_messages',
    'gtm_playbooks',
    'users',
    'activity_logs',
  ]) {
    assert.ok(names.has(required), `Missing table ${required}`);
  }

  db.prepare(
    "INSERT INTO companies (name, normalized_domain, website, industry, ai_category, description) VALUES (?, ?, ?, ?, ?, ?)",
  ).run('Acme AI', 'acme.ai', 'https://acme.ai', 'AI Tools', 'AI Agents', 'Test company');

  assert.throws(() => {
    db.prepare(
      "INSERT INTO companies (name, normalized_domain, website, industry, ai_category, description) VALUES (?, ?, ?, ?, ?, ?)",
    ).run('Acme AI Duplicate', 'acme.ai', 'https://www.acme.ai', 'AI Tools', 'AI Agents', 'Duplicate');
  });
});

test('ICP matching computes high match for aligned company and identifies missing criteria for sparse company', () => {
  const company = makeSampleCompany();
  const icp = makeSampleIcp();
  const techs: CompanyTechnology[] = [
    { id: 1, companyId: 1, technologyName: 'TypeScript', category: 'Language', verificationStatus: 'verified', sourceUrl: 'https://agentgrid.dev/docs', createdAt: '', updatedAt: '' },
    { id: 2, companyId: 1, technologyName: 'Python', category: 'Language', verificationStatus: 'verified', sourceUrl: 'https://agentgrid.dev/docs', createdAt: '', updatedAt: '' },
    { id: 3, companyId: 1, technologyName: 'Kubernetes', category: 'Infra', verificationStatus: 'verified', sourceUrl: 'https://agentgrid.dev/careers', createdAt: '', updatedAt: '' },
  ];
  const signals: CompanySignal[] = [
    {
      id: 1,
      companyId: 1,
      signalType: 'Engineering Team Expansion',
      title: 'Hiring Senior Platform Engineer',
      description: 'Expanding container isolation runtime team',
      sourceUrl: 'https://agentgrid.dev/careers',
      publishedAt: '2026-11-10',
      detectedAt: '2026-11-15',
      verificationStatus: 'verified',
      relevanceScore: 90,
      isCurrent: true,
      createdAt: '',
      updatedAt: '',
    },
  ];

  const match = evaluateCompanyAgainstIcp(company, icp, techs, signals);
  assert.ok(match.matchPercentage >= 90, `Expected >= 90, got ${match.matchPercentage}`);
  assert.equal(match.missingCriteria.length, 0);
  assert.ok(match.qualificationReasons.length > 0);

  const sparse = makeSampleCompany({
    companyStage: 'Unknown',
    employeeRange: 'Unknown',
    engineeringTeamSize: 'Unknown',
    hiringSummary: '',
    infrastructureNeeds: '',
    technicalPainPoints: '',
    industry: 'Retail E-commerce',
    aiCategory: 'Consumer Marketplace',
    description: 'Traditional ecommerce shop',
  });
  const sparseMatch = evaluateCompanyAgainstIcp(sparse, icp, [], []);
  assert.ok(sparseMatch.matchPercentage < 30);
  assert.ok(sparseMatch.missingCriteria.length >= 7);
  assert.ok(sparseMatch.disqualificationReasons.length >= 1);
});

test('Lead scoring awards 0 points for missing data and separates confidence from score', () => {
  const weightsCheck = validateScoringWeights(DEFAULT_SCORING_WEIGHTS);
  assert.equal(weightsCheck.valid, true);
  assert.equal(weightsCheck.total, 100);

  const invalidWeights = validateScoringWeights({ ...DEFAULT_SCORING_WEIGHTS, companyStage: 30 });
  assert.equal(invalidWeights.valid, false);

  const sparseCompany = makeSampleCompany({
    companyStage: 'Unknown',
    aiCategory: 'Unknown',
    aiInvolvement: '',
    description: '',
    hiringSummary: '',
    infrastructureNeeds: '',
    technicalPainPoints: '',
    researchStatus: 'not_started',
    lastVerifiedAt: null,
  });

  const sparseScore = computeLeadScore({
    company: sparseCompany,
    icpProfile: makeSampleIcp(),
    technologies: [],
    signals: [],
    personas: [],
    sources: [],
  });

  assert.equal(sparseScore.totalScore, 0);
  assert.equal(sparseScore.confidenceScore, 0);
  assert.equal(sparseScore.priorityCategory, 'Poor Fit');
  assert.equal(sparseScore.missingCriteriaCount, 6);

  const richCompany = makeSampleCompany();
  const techs: CompanyTechnology[] = [
    { id: 1, companyId: 1, technologyName: 'TypeScript', category: 'Language', verificationStatus: 'verified', sourceUrl: 'https://agentgrid.dev', createdAt: '', updatedAt: '' },
    { id: 2, companyId: 1, technologyName: 'Python', category: 'Language', verificationStatus: 'verified', sourceUrl: 'https://agentgrid.dev', createdAt: '', updatedAt: '' },
    { id: 3, companyId: 1, technologyName: 'Kubernetes', category: 'Infra', verificationStatus: 'verified', sourceUrl: 'https://agentgrid.dev', createdAt: '', updatedAt: '' },
  ];
  const signals: CompanySignal[] = [
    {
      id: 1,
      companyId: 1,
      signalType: 'AI/ML Hiring',
      title: 'Hiring Senior Platform Engineer & AI Systems Lead',
      description: 'Addressing agent latency and reliability at scale',
      sourceUrl: 'https://agentgrid.dev/careers',
      publishedAt: '2026-12-01',
      detectedAt: '2026-12-02',
      verificationStatus: 'verified',
      relevanceScore: 95,
      isCurrent: true,
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 2,
      companyId: 1,
      signalType: 'Public Infrastructure Migration',
      title: 'Migrating sandbox observability pipeline',
      description: 'Scaling GPU and eval orchestration latency',
      sourceUrl: 'https://agentgrid.dev/blog',
      publishedAt: '2026-12-03',
      detectedAt: '2026-12-04',
      verificationStatus: 'verified',
      relevanceScore: 88,
      isCurrent: true,
      createdAt: '',
      updatedAt: '',
    },
  ];
  const personas: BuyerPersona[] = [
    {
      id: 1,
      companyId: 1,
      jobTitle: 'VP of Engineering',
      department: 'Engineering',
      decisionAuthority: 'Primary Decision Maker',
      technicalResponsibilities: 'Platform reliability',
      businessPriorities: 'Shipping speed',
      painPoints: 'Eval regressions',
      productRelevance: 'High',
      relevanceScore: 92,
      verificationStatus: 'verified',
      sourceUrl: 'https://agentgrid.dev/about',
      createdAt: '',
      updatedAt: '',
    },
  ];
  const sources: ResearchSource[] = [
    {
      id: 1,
      companyId: 1,
      url: 'https://agentgrid.dev/about',
      sourceType: 'company_website',
      title: 'About AgentGrid',
      claimSummary: 'Series A funding and product overview',
      verificationStatus: 'verified',
      verifiedAt: '2026-12-01',
      createdAt: '',
      updatedAt: '',
    },
  ];

  const richScore = computeLeadScore({
    company: richCompany,
    icpProfile: makeSampleIcp(),
    technologies: techs,
    signals,
    personas,
    sources,
  });

  assert.ok(richScore.totalScore >= 85, `Expected >= 85, got ${richScore.totalScore}`);
  assert.equal(richScore.priorityCategory, 'High Priority');
  assert.ok(richScore.confidenceScore >= 80, `Expected high confidence, got ${richScore.confidenceScore}`);
  assert.equal(classifyLeadPriority(80), 'High Priority');
  assert.equal(classifyLeadPriority(79), 'Medium Priority');
  assert.equal(classifyLeadPriority(60), 'Medium Priority');
  assert.equal(classifyLeadPriority(59), 'Low Priority');
  assert.equal(classifyLeadPriority(40), 'Low Priority');
  assert.equal(classifyLeadPriority(39), 'Poor Fit');
});

test('CSV export neutralizes formula injection and parses quoted fields cleanly', () => {
  assert.equal(sanitizeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(sanitizeCsvCell('+1+1'), "'+1+1");
  assert.equal(sanitizeCsvCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
  assert.equal(sanitizeCsvCell('Normal, "Quoted" Value'), `"Normal, ""Quoted"" Value"`);

  const csv = serializeToCsv(['name', 'formula', 'notes'], [
    { name: 'LangSmith', formula: '=1+1', notes: 'Hello, "world"' },
  ]);
  const parsed = parseCsv(csv);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].name, 'LangSmith');
  assert.equal(parsed.rows[0].formula, "'=1+1");
  assert.equal(parsed.rows[0].notes, 'Hello, "world"');
});

test('Security helpers verify scrypt passwords, HMAC tokens, SSRF blocks, and rate limits', () => {
  const hashed = hashPassword('StrongPass!2026');
  assert.equal(verifyPassword('StrongPass!2026', hashed), true);
  assert.equal(verifyPassword('WrongPass', hashed), false);

  const token = signSessionToken({ userId: 7, email: 'gtm@example.com', role: 'admin' }, 300);
  const decoded = verifySessionToken(token);
  assert.ok(decoded);
  assert.equal(decoded.userId, 7);
  assert.equal(verifySessionToken(`${token}tampered`), null);

  assert.equal(normalizeDomain('https://www.Langfuse.com/docs'), 'langfuse.com');
  assert.equal(validatePublicHttpUrl('http://127.0.0.1:3000/admin').valid, false);
  assert.equal(validatePublicHttpUrl('http://169.254.169.254/latest').valid, false);
  assert.equal(validatePublicHttpUrl('javascript:alert(1)').valid, false);
  assert.equal(validatePublicHttpUrl('https://vercel.com').valid, true);

  const limiter = new SlidingWindowRateLimiter(2, 60_000);
  assert.equal(limiter.check('user-1').allowed, true);
  assert.equal(limiter.check('user-1').allowed, true);
  assert.equal(limiter.check('user-1').allowed, false);
});
