import type { DatabaseSync } from 'node:sqlite';
import { evaluateCompanyAgainstIcp } from '../domain/icpEngine.ts';
import {
  computeLeadScore,
  DEFAULT_SCORING_WEIGHTS,
  validateScoringWeights,
} from '../domain/scoringEngine.ts';
import { normalizeDomain } from '../domain/security.ts';
import type {
  ActivityLog,
  BuyerPersona,
  CampaignStatus,
  Company,
  CompanySignal,
  CompanyTechnology,
  CompanyWebsite,
  Contact,
  DataOrigin,
  GTMPlaybook,
  ICPMatchResult,
  ICPProfile,
  LeadScore,
  OutboundCampaign,
  OutboundMessage,
  ResearchSource,
  ResearchStatus,
  ScoringWeights,
  User,
  VerificationStatus,
} from '../../src/types/gtm.ts';

function parseJsonArray(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function parseNumberArray(raw: unknown): number[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(Number).filter(Number.isFinite) : [];
  } catch {
    return [];
  }
}

export function mapUser(row: Record<string, unknown>): User {
  return {
    id: Number(row.id),
    email: String(row.email),
    name: String(row.name),
    role: row.role as User['role'],
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapIcpProfile(row: Record<string, unknown>): ICPProfile {
  return {
    id: Number(row.id),
    name: String(row.name),
    description: String(row.description ?? ''),
    targetIndustries: parseJsonArray(row.target_industries_json),
    targetStages: parseJsonArray(row.target_stages_json),
    employeeRanges: parseJsonArray(row.employee_ranges_json),
    geographies: parseJsonArray(row.geographies_json),
    requiredTechStack: parseJsonArray(row.required_tech_stack_json),
    aiCategories: parseJsonArray(row.ai_categories_json),
    hiringSignalsRequired: parseJsonArray(row.hiring_signals_required_json),
    engineeringTeamSizes: parseJsonArray(row.engineering_team_sizes_json),
    infrastructureRequirements: parseJsonArray(row.infrastructure_requirements_json),
    painPoints: parseJsonArray(row.pain_points_json),
    isDefault: Boolean(row.is_default),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapCompany(row: Record<string, unknown>): Company {
  return {
    id: Number(row.id),
    name: String(row.name),
    normalizedDomain: String(row.normalized_domain),
    website: String(row.website),
    headquarters: String(row.headquarters ?? 'Unavailable'),
    geography: String(row.geography ?? 'North America'),
    industry: String(row.industry),
    aiCategory: String(row.ai_category),
    description: String(row.description),
    companyStage: String(row.company_stage ?? 'Unknown'),
    employeeRange: String(row.employee_range ?? 'Unknown'),
    engineeringTeamSize: String(row.engineering_team_size ?? 'Unknown'),
    businessModel: String(row.business_model ?? 'B2B SaaS'),
    aiInvolvement: String(row.ai_involvement ?? ''),
    hiringSummary: String(row.hiring_summary ?? ''),
    infrastructureNeeds: String(row.infrastructure_needs ?? ''),
    technicalPainPoints: String(row.technical_pain_points ?? ''),
    researchStatus: row.research_status as ResearchStatus,
    dataOrigin: row.data_origin as DataOrigin,
    isDemoData: Boolean(row.is_demo_data),
    lastVerifiedAt: row.last_verified_at ? String(row.last_verified_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    latestScore: row.latest_score !== undefined && row.latest_score !== null ? Number(row.latest_score) : null,
    latestConfidence:
      row.latest_confidence !== undefined && row.latest_confidence !== null ? Number(row.latest_confidence) : null,
    priorityCategory: row.priority_category ? (String(row.priority_category) as Company['priorityCategory']) : null,
  };
}

export function mapTechnology(row: Record<string, unknown>): CompanyTechnology {
  return {
    id: Number(row.id),
    companyId: Number(row.company_id),
    technologyName: String(row.technology_name),
    category: String(row.category),
    verificationStatus: row.verification_status as VerificationStatus,
    sourceUrl: String(row.source_url ?? ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapSignal(row: Record<string, unknown>): CompanySignal {
  return {
    id: Number(row.id),
    companyId: Number(row.company_id),
    companyName: row.company_name ? String(row.company_name) : undefined,
    signalType: String(row.signal_type),
    title: String(row.title),
    description: String(row.description),
    sourceUrl: String(row.source_url ?? ''),
    publishedAt: row.published_at ? String(row.published_at) : null,
    detectedAt: String(row.detected_at),
    verificationStatus: row.verification_status as VerificationStatus,
    relevanceScore: Number(row.relevance_score),
    isCurrent: Boolean(row.is_current),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapPersona(row: Record<string, unknown>): BuyerPersona {
  return {
    id: Number(row.id),
    companyId: Number(row.company_id),
    companyName: row.company_name ? String(row.company_name) : undefined,
    jobTitle: String(row.job_title),
    department: String(row.department),
    decisionAuthority: row.decision_authority as BuyerPersona['decisionAuthority'],
    technicalResponsibilities: String(row.technical_responsibilities),
    businessPriorities: String(row.business_priorities),
    painPoints: String(row.pain_points),
    productRelevance: String(row.product_relevance),
    relevanceScore: Number(row.relevance_score),
    verificationStatus: row.verification_status as VerificationStatus,
    sourceUrl: String(row.source_url ?? ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapContact(row: Record<string, unknown>): Contact {
  return {
    id: Number(row.id),
    companyId: Number(row.company_id),
    personaId: row.persona_id ? Number(row.persona_id) : null,
    fullName: String(row.full_name),
    roleTitle: String(row.role_title),
    isRoleBasedPlaceholder: Boolean(row.is_role_based_placeholder),
    profileUrl: String(row.profile_url ?? ''),
    verificationStatus: row.verification_status as VerificationStatus,
    sourceUrl: String(row.source_url ?? ''),
    notes: String(row.notes ?? ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapSource(row: Record<string, unknown>): ResearchSource {
  return {
    id: Number(row.id),
    companyId: Number(row.company_id),
    url: String(row.url),
    sourceType: row.source_type as ResearchSource['sourceType'],
    title: String(row.title ?? ''),
    claimSummary: String(row.claim_summary ?? ''),
    verificationStatus: row.verification_status as VerificationStatus,
    verifiedAt: row.verified_at ? String(row.verified_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapLeadScore(row: Record<string, unknown>): LeadScore {
  return {
    id: Number(row.id),
    companyId: Number(row.company_id),
    companyName: row.company_name ? String(row.company_name) : undefined,
    icpProfileId: row.icp_profile_id ? Number(row.icp_profile_id) : null,
    totalScore: Number(row.total_score),
    confidenceScore: Number(row.confidence_score),
    priorityCategory: row.priority_category as LeadScore['priorityCategory'],
    weights: JSON.parse(String(row.weights_json)),
    breakdown: JSON.parse(String(row.breakdown_json)),
    unverifiedCriteriaCount: Number(row.unverified_criteria_count),
    missingCriteriaCount: Number(row.missing_criteria_count),
    scoredAt: String(row.scored_at),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapPlaybook(row: Record<string, unknown>): GTMPlaybook {
  return {
    id: Number(row.id),
    companyId: Number(row.company_id),
    companyName: row.company_name ? String(row.company_name) : undefined,
    icpProfileId: row.icp_profile_id ? Number(row.icp_profile_id) : null,
    personaId: row.persona_id ? Number(row.persona_id) : null,
    personaTitle: String(row.persona_title),
    outreachAngle: String(row.outreach_angle),
    businessProblemHypothesis: String(row.business_problem_hypothesis),
    technicalPainHypothesis: String(row.technical_pain_hypothesis),
    productPositioning: String(row.product_positioning),
    valueProposition: String(row.value_proposition),
    coldEmailSubject: String(row.cold_email_subject),
    coldEmailBody: String(row.cold_email_body),
    linkedinConnectionDraft: String(row.linkedin_connection_draft),
    linkedinFollowupDraft: String(row.linkedin_followup_draft),
    secondFollowupEmail: String(row.second_followup_email),
    finalFollowupMessage: String(row.final_followup_message),
    suggestedCta: String(row.suggested_cta),
    verifiedFactsUsed: parseJsonArray(row.verified_facts_used_json),
    labeledHypotheses: parseJsonArray(row.labeled_hypotheses_json),
    sourceUrls: parseJsonArray(row.source_urls_json),
    generationProvider: row.generation_provider as GTMPlaybook['generationProvider'],
    approvalStatus: row.approval_status as GTMPlaybook['approvalStatus'],
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapCampaign(row: Record<string, unknown>): OutboundCampaign {
  return {
    id: Number(row.id),
    name: String(row.name),
    objective: String(row.objective),
    icpProfileId: row.icp_profile_id ? Number(row.icp_profile_id) : null,
    icpProfileName: row.icp_profile_name ? String(row.icp_profile_name) : undefined,
    status: row.status as CampaignStatus,
    targetCompanyIds: parseNumberArray(row.target_company_ids_json),
    targetPersonaIds: parseNumberArray(row.target_persona_ids_json),
    followUpReminderDate: row.follow_up_reminder_date ? String(row.follow_up_reminder_date) : null,
    notes: String(row.notes ?? ''),
    createdByUserId: row.created_by_user_id ? Number(row.created_by_user_id) : null,
    messageCount: row.message_count !== undefined ? Number(row.message_count) : undefined,
    approvedCount: row.approved_count !== undefined ? Number(row.approved_count) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapOutboundMessage(row: Record<string, unknown>): OutboundMessage {
  return {
    id: Number(row.id),
    campaignId: Number(row.campaign_id),
    companyId: Number(row.company_id),
    companyName: row.company_name ? String(row.company_name) : undefined,
    personaId: row.persona_id ? Number(row.persona_id) : null,
    personaTitle: row.persona_title ? String(row.persona_title) : undefined,
    channel: row.channel as OutboundMessage['channel'],
    subject: String(row.subject ?? ''),
    body: String(row.body),
    status: row.status as OutboundMessage['status'],
    notes: String(row.notes ?? ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function logActivity(
  db: DatabaseSync,
  userId: number | null,
  entityType: string,
  entityId: number | null,
  action: string,
  details: string,
): void {
  db.prepare(
    'INSERT INTO activity_logs (user_id, entity_type, entity_id, action, details) VALUES (?, ?, ?, ?, ?)',
  ).run(userId, entityType, entityId, action, details);
}

export function getScoringWeights(db: DatabaseSync): ScoringWeights {
  const row = db
    .prepare("SELECT value_json FROM app_settings WHERE key = 'scoring_weights'")
    .get() as { value_json?: string } | undefined;
  if (!row?.value_json) return { ...DEFAULT_SCORING_WEIGHTS };
  try {
    const parsed = JSON.parse(row.value_json) as ScoringWeights;
    const check = validateScoringWeights(parsed);
    return check.valid ? parsed : { ...DEFAULT_SCORING_WEIGHTS };
  } catch {
    return { ...DEFAULT_SCORING_WEIGHTS };
  }
}

export function getDefaultIcpProfile(db: DatabaseSync): ICPProfile | null {
  const row = (db.prepare('SELECT * FROM icp_profiles WHERE is_default = 1 LIMIT 1').get() ??
    db.prepare('SELECT * FROM icp_profiles ORDER BY id ASC LIMIT 1').get()) as
    | Record<string, unknown>
    | undefined;
  return row ? mapIcpProfile(row) : null;
}

export function getCompanyRelations(db: DatabaseSync, companyId: number) {
  const companyRow = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId) as
    | Record<string, unknown>
    | undefined;
  if (!companyRow) return null;

  const websiteRow = db
    .prepare('SELECT * FROM company_websites WHERE company_id = ?')
    .get(companyId) as Record<string, unknown> | undefined;
  const techRows = db
    .prepare('SELECT * FROM company_technologies WHERE company_id = ? ORDER BY verification_status ASC, technology_name ASC')
    .all(companyId) as Array<Record<string, unknown>>;
  const signalRows = db
    .prepare('SELECT * FROM company_signals WHERE company_id = ? ORDER BY is_current DESC, relevance_score DESC, id DESC')
    .all(companyId) as Array<Record<string, unknown>>;
  const personaRows = db
    .prepare('SELECT * FROM buyer_personas WHERE company_id = ? ORDER BY relevance_score DESC, id ASC')
    .all(companyId) as Array<Record<string, unknown>>;
  const contactRows = db
    .prepare('SELECT * FROM contacts WHERE company_id = ? ORDER BY id ASC')
    .all(companyId) as Array<Record<string, unknown>>;
  const sourceRows = db
    .prepare('SELECT * FROM research_sources WHERE company_id = ? ORDER BY id DESC')
    .all(companyId) as Array<Record<string, unknown>>;
  const scoreRows = db
    .prepare('SELECT * FROM lead_scores WHERE company_id = ? ORDER BY scored_at DESC, id DESC LIMIT 10')
    .all(companyId) as Array<Record<string, unknown>>;
  const playbookRows = db
    .prepare('SELECT * FROM gtm_playbooks WHERE company_id = ? ORDER BY updated_at DESC, id DESC')
    .all(companyId) as Array<Record<string, unknown>>;

  const company = mapCompany(companyRow);
  const technologies = techRows.map(mapTechnology);
  const signals = signalRows.map(mapSignal);
  const contacts = contactRows.map(mapContact);
  const personas = personaRows.map((row) => {
    const mapped = mapPersona(row);
    mapped.contacts = contacts.filter((c) => c.personaId === mapped.id);
    return mapped;
  });
  const sources = sourceRows.map(mapSource);
  const scoreHistory = scoreRows.map(mapLeadScore);
  const latestScore = scoreHistory[0] ?? null;
  const playbooks = playbookRows.map(mapPlaybook);
  const websiteRecord: CompanyWebsite | null = websiteRow
    ? {
        id: Number(websiteRow.id),
        companyId: Number(websiteRow.company_id),
        url: String(websiteRow.url),
        pageTitle: String(websiteRow.page_title ?? ''),
        metaDescription: String(websiteRow.meta_description ?? ''),
        productSummary: String(websiteRow.product_summary ?? ''),
        fetchStatus: websiteRow.fetch_status as CompanyWebsite['fetchStatus'],
        fetchedAt: String(websiteRow.fetched_at),
        createdAt: String(websiteRow.created_at),
        updatedAt: String(websiteRow.updated_at),
      }
    : null;

  return {
    company: {
      ...company,
      latestScore: latestScore?.totalScore ?? null,
      latestConfidence: latestScore?.confidenceScore ?? null,
      priorityCategory: latestScore?.priorityCategory ?? null,
    },
    websiteRecord,
    technologies,
    signals,
    personas,
    contacts,
    sources,
    latestScore,
    scoreHistory,
    playbooks,
  };
}

export function rescoreCompanyAndPersist(
  db: DatabaseSync,
  companyId: number,
  icpProfileId?: number | null,
  weightsOverride?: ScoringWeights,
): LeadScore | null {
  const rel = getCompanyRelations(db, companyId);
  if (!rel) return null;

  let icpProfile: ICPProfile | null = null;
  if (icpProfileId) {
    const row = db.prepare('SELECT * FROM icp_profiles WHERE id = ?').get(icpProfileId) as
      | Record<string, unknown>
      | undefined;
    if (row) icpProfile = mapIcpProfile(row);
  }
  if (!icpProfile) {
    icpProfile = getDefaultIcpProfile(db);
  }

  const weights = weightsOverride ?? getScoringWeights(db);
  const computed = computeLeadScore({
    company: rel.company,
    icpProfile,
    technologies: rel.technologies,
    signals: rel.signals,
    personas: rel.personas,
    sources: rel.sources,
    weights,
  });

  const result = db
    .prepare(
      `INSERT INTO lead_scores (
        company_id, icp_profile_id, total_score, confidence_score, priority_category,
        weights_json, breakdown_json, unverified_criteria_count, missing_criteria_count, scored_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      companyId,
      icpProfile?.id ?? null,
      computed.totalScore,
      computed.confidenceScore,
      computed.priorityCategory,
      JSON.stringify(computed.weights),
      JSON.stringify(computed.breakdown),
      computed.unverifiedCriteriaCount,
      computed.missingCriteriaCount,
      computed.scoredAt,
    );

  const inserted = db
    .prepare('SELECT * FROM lead_scores WHERE id = ?')
    .get(Number(result.lastInsertRowid)) as Record<string, unknown>;
  return mapLeadScore(inserted);
}

export function listCompaniesWithScores(
  db: DatabaseSync,
  filters: {
    search?: string;
    industry?: string;
    stage?: string;
    aiCategory?: string;
    priority?: string;
    researchStatus?: string;
    origin?: string;
    icpProfileId?: number;
    page?: number;
    pageSize?: number;
  },
): {
  items: Array<Company & { icpMatchPercentage: number }>;
  total: number;
  page: number;
  pageSize: number;
} {
  const icp = filters.icpProfileId
    ? (() => {
        const r = db.prepare('SELECT * FROM icp_profiles WHERE id = ?').get(filters.icpProfileId) as
          | Record<string, unknown>
          | undefined;
        return r ? mapIcpProfile(r) : getDefaultIcpProfile(db);
      })()
    : getDefaultIcpProfile(db);

  const rows = db
    .prepare(`
      SELECT c.*,
        (SELECT ls.total_score FROM lead_scores ls WHERE ls.company_id = c.id ORDER BY ls.scored_at DESC, ls.id DESC LIMIT 1) as latest_score,
        (SELECT ls.confidence_score FROM lead_scores ls WHERE ls.company_id = c.id ORDER BY ls.scored_at DESC, ls.id DESC LIMIT 1) as latest_confidence,
        (SELECT ls.priority_category FROM lead_scores ls WHERE ls.company_id = c.id ORDER BY ls.scored_at DESC, ls.id DESC LIMIT 1) as priority_category
      FROM companies c
      ORDER BY COALESCE(latest_score, 0) DESC, c.id ASC
    `)
    .all() as Array<Record<string, unknown>>;

  const techByCompany = new Map<number, CompanyTechnology[]>();
  for (const row of db.prepare('SELECT * FROM company_technologies').all() as Array<Record<string, unknown>>) {
    const t = mapTechnology(row);
    const list = techByCompany.get(t.companyId) ?? [];
    list.push(t);
    techByCompany.set(t.companyId, list);
  }

  const sigByCompany = new Map<number, CompanySignal[]>();
  for (const row of db.prepare('SELECT * FROM company_signals').all() as Array<Record<string, unknown>>) {
    const s = mapSignal(row);
    const list = sigByCompany.get(s.companyId) ?? [];
    list.push(s);
    sigByCompany.set(s.companyId, list);
  }

  let mapped = rows.map((r) => {
    const c = mapCompany(r);
    const match: ICPMatchResult | null = icp
      ? evaluateCompanyAgainstIcp(c, icp, techByCompany.get(c.id) ?? [], sigByCompany.get(c.id) ?? [])
      : null;
    return {
      ...c,
      icpMatchPercentage: match?.matchPercentage ?? 0,
    };
  });

  if (filters.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    mapped = mapped.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.normalizedDomain.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.aiCategory.toLowerCase().includes(q) ||
        c.industry.toLowerCase().includes(q),
    );
  }
  if (filters.industry && filters.industry !== 'all') {
    mapped = mapped.filter((c) => c.industry === filters.industry);
  }
  if (filters.stage && filters.stage !== 'all') {
    mapped = mapped.filter((c) => c.companyStage === filters.stage);
  }
  if (filters.aiCategory && filters.aiCategory !== 'all') {
    mapped = mapped.filter((c) => c.aiCategory.toLowerCase().includes(filters.aiCategory!.toLowerCase()));
  }
  if (filters.priority && filters.priority !== 'all') {
    mapped = mapped.filter((c) => c.priorityCategory === filters.priority);
  }
  if (filters.researchStatus && filters.researchStatus !== 'all') {
    mapped = mapped.filter((c) => c.researchStatus === filters.researchStatus);
  }
  if (filters.origin && filters.origin !== 'all') {
    mapped = mapped.filter((c) => c.dataOrigin === filters.origin);
  }

  const total = mapped.length;
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 50));
  const start = (page - 1) * pageSize;

  return {
    items: mapped.slice(start, start + pageSize),
    total,
    page,
    pageSize,
  };
}

export function createCompanyRecord(
  db: DatabaseSync,
  payload: {
    name: string;
    website: string;
    headquarters?: string;
    geography?: string;
    industry: string;
    aiCategory: string;
    description: string;
    companyStage?: string;
    employeeRange?: string;
    engineeringTeamSize?: string;
    businessModel?: string;
    aiInvolvement?: string;
    hiringSummary?: string;
    infrastructureNeeds?: string;
    technicalPainPoints?: string;
    researchStatus?: ResearchStatus;
    dataOrigin?: DataOrigin;
    isDemoData?: boolean;
    technologies?: string[];
    sourceUrl?: string;
  },
): { company?: Company; duplicate?: boolean; error?: string } {
  const domain = normalizeDomain(payload.website);
  if (!domain || !payload.name.trim()) {
    return { error: 'Company name and valid website domain are required' };
  }

  const existing = db
    .prepare('SELECT id FROM companies WHERE normalized_domain = ? OR lower(name) = lower(?)')
    .get(domain, payload.name.trim()) as { id?: number } | undefined;

  if (existing?.id) {
    return { duplicate: true, error: `Duplicate company detected for domain "${domain}" or name "${payload.name}"` };
  }

  const website = /^https?:\/\//i.test(payload.website.trim())
    ? payload.website.trim()
    : `https://${domain}`;
  const isVerified = payload.researchStatus === 'researched';
  const lastVerifiedAt = isVerified ? new Date().toISOString() : null;

  const res = db
    .prepare(`
      INSERT INTO companies (
        name, normalized_domain, website, headquarters, geography, industry, ai_category,
        description, company_stage, employee_range, engineering_team_size, business_model,
        ai_involvement, hiring_summary, infrastructure_needs, technical_pain_points,
        research_status, data_origin, is_demo_data, last_verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      payload.name.trim(),
      domain,
      website,
      payload.headquarters?.trim() || 'Unavailable',
      payload.geography?.trim() || 'North America',
      payload.industry.trim(),
      payload.aiCategory.trim(),
      payload.description.trim(),
      payload.companyStage?.trim() || 'Unknown',
      payload.employeeRange?.trim() || 'Unknown',
      payload.engineeringTeamSize?.trim() || 'Unknown',
      payload.businessModel?.trim() || 'B2B SaaS',
      payload.aiInvolvement?.trim() || '',
      payload.hiringSummary?.trim() || '',
      payload.infrastructureNeeds?.trim() || '',
      payload.technicalPainPoints?.trim() || '',
      payload.researchStatus ?? 'not_started',
      payload.dataOrigin ?? 'manual_entry',
      payload.isDemoData ? 1 : 0,
      lastVerifiedAt,
    );

  const companyId = Number(res.lastInsertRowid);

  db.prepare(
    'INSERT INTO company_websites (company_id, url, page_title, meta_description, product_summary, fetch_status) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(companyId, website, payload.name.trim(), payload.description.trim(), payload.description.trim(), 'manual');

  if (payload.sourceUrl?.trim()) {
    db.prepare(
      'INSERT OR IGNORE INTO research_sources (company_id, url, source_type, title, claim_summary, verification_status, verified_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(
      companyId,
      payload.sourceUrl.trim(),
      'manual',
      `${payload.name.trim()} Source`,
      payload.description.trim(),
      isVerified ? 'verified' : 'unverified',
      lastVerifiedAt,
    );
  }

  if (payload.technologies?.length) {
    const insertTech = db.prepare(
      'INSERT OR IGNORE INTO company_technologies (company_id, technology_name, category, verification_status, source_url) VALUES (?, ?, ?, ?, ?)',
    );
    for (const tech of payload.technologies) {
      if (tech.trim()) {
        insertTech.run(companyId, tech.trim(), 'Stack', isVerified ? 'verified' : 'unverified', website);
      }
    }
  }

  rescoreCompanyAndPersist(db, companyId);

  const row = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId) as Record<string, unknown>;
  return { company: mapCompany(row) };
}

export function getAnalyticsSummary(db: DatabaseSync, dateFrom?: string, dateTo?: string) {
  const dateFilterParams: string[] = [];
  let dateWhere = '';
  if (dateFrom) {
    dateWhere += ' AND created_at >= ?';
    dateFilterParams.push(dateFrom);
  }
  if (dateTo) {
    dateWhere += ' AND created_at <= ?';
    dateFilterParams.push(`${dateTo}T23:59:59.999Z`);
  }

  const allCompanies = listCompaniesWithScores(db, { page: 1, pageSize: 500 }).items;
  const totalCompanies = allCompanies.length;
  const demoCompanies = allCompanies.filter((c) => c.isDemoData).length;
  const verifiedReferenceCompanies = totalCompanies - demoCompanies;
  const qualifiedAccounts = allCompanies.filter((c) => c.icpMatchPercentage >= 60).length;
  const highPriorityLeads = allCompanies.filter((c) => (c.latestScore ?? 0) >= 80).length;
  const averageIcpMatch =
    totalCompanies > 0
      ? Math.round(allCompanies.reduce((sum, c) => sum + c.icpMatchPercentage, 0) / totalCompanies)
      : 0;
  const scoredCompanies = allCompanies.filter((c) => c.latestScore !== null && c.latestScore !== undefined);
  const averageLeadScore =
    scoredCompanies.length > 0
      ? Math.round(scoredCompanies.reduce((sum, c) => sum + (c.latestScore ?? 0), 0) / scoredCompanies.length)
      : 0;

  const verifiedSignals = (
    db
      .prepare(`SELECT COUNT(*) as c FROM company_signals WHERE verification_status = 'verified' ${dateWhere}`)
      .get(...dateFilterParams) as { c: number }
  ).c;

  const totalSignals = (
    db.prepare(`SELECT COUNT(*) as c FROM company_signals WHERE 1=1 ${dateWhere}`).get(...dateFilterParams) as {
      c: number;
    }
  ).c;

  const personasIdentified = (
    db.prepare(`SELECT COUNT(*) as c FROM buyer_personas WHERE 1=1 ${dateWhere}`).get(...dateFilterParams) as {
      c: number;
    }
  ).c;

  const campaignsCreated = (
    db.prepare(`SELECT COUNT(*) as c FROM outbound_campaigns WHERE 1=1 ${dateWhere}`).get(...dateFilterParams) as {
      c: number;
    }
  ).c;

  const outreachDraftsGenerated = (
    db.prepare(`SELECT COUNT(*) as c FROM outbound_messages WHERE 1=1 ${dateWhere}`).get(...dateFilterParams) as {
      c: number;
    }
  ).c;

  const playbooksGenerated = (
    db.prepare(`SELECT COUNT(*) as c FROM gtm_playbooks WHERE 1=1 ${dateWhere}`).get(...dateFilterParams) as {
      c: number;
    }
  ).c;

  const pipelineRows = db
    .prepare('SELECT status, COUNT(*) as count FROM outbound_campaigns GROUP BY status')
    .all() as Array<{ status: string; count: number }>;

  const priorityCounts: Record<string, number> = {
    'High Priority': 0,
    'Medium Priority': 0,
    'Low Priority': 0,
    'Poor Fit': 0,
  };
  for (const c of allCompanies) {
    if (c.priorityCategory && priorityCounts[c.priorityCategory] !== undefined) {
      priorityCounts[c.priorityCategory]++;
    }
  }

  const industryCountsMap = new Map<string, number>();
  for (const c of allCompanies) {
    industryCountsMap.set(c.industry, (industryCountsMap.get(c.industry) ?? 0) + 1);
  }
  const industryBreakdown = Array.from(industryCountsMap.entries())
    .map(([industry, count]) => ({ industry, count }))
    .sort((a, b) => b.count - a.count);

  return {
    kpis: {
      totalCompanies,
      demoCompanies,
      verifiedReferenceCompanies,
      qualifiedAccounts,
      highPriorityLeads,
      averageIcpMatch,
      averageLeadScore,
      verifiedSignals,
      totalSignals,
      personasIdentified,
      campaignsCreated,
      outreachDraftsGenerated,
      playbooksGenerated,
    },
    priorityDistribution: Object.entries(priorityCounts).map(([category, count]) => ({ category, count })),
    pipelineDistribution: pipelineRows,
    industryBreakdown,
  };
}

export function getActivityLogs(db: DatabaseSync, limit = 30): ActivityLog[] {
  const rows = db
    .prepare(`
      SELECT a.*, u.name as user_name
      FROM activity_logs a
      LEFT JOIN users u ON u.id = a.user_id
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT ?
    `)
    .all(limit) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    userId: r.user_id ? Number(r.user_id) : null,
    userName: r.user_name ? String(r.user_name) : 'System',
    entityType: String(r.entity_type),
    entityId: r.entity_id ? Number(r.entity_id) : null,
    action: String(r.action),
    details: String(r.details),
    createdAt: String(r.created_at),
  }));
}
