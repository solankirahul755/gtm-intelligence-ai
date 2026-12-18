import { GoogleGenAI } from '@google/genai';
import type {
  BuyerPersona,
  Company,
  CompanySignal,
  CompanyTechnology,
  GTMPlaybook,
  ICPMatchResult,
  LeadScore,
  ResearchAssistantAnswer,
  ResearchSource,
} from '../../src/types/gtm.ts';

function getConfiguredGeminiClient(): GoogleGenAI | null {
  if (process.env.GTM_DISABLE_LIVE_AI === 'true') {
    return null;
  }
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function withTimeout<T>(promise: Promise<T>, ms = 12_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`AI request timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timer!);
  }
}

export interface CompanyIntelligenceContext {
  company: Company;
  technologies: CompanyTechnology[];
  signals: CompanySignal[];
  personas: BuyerPersona[];
  sources: ResearchSource[];
  latestScore: LeadScore | null;
  icpMatch: ICPMatchResult | null;
}

export function buildDeterministicResearchAnswer(
  question: string,
  ctx: CompanyIntelligenceContext,
): ResearchAssistantAnswer {
  const { company, technologies, signals, personas, sources, latestScore, icpMatch } = ctx;
  const q = question.toLowerCase();

  const verifiedFacts: string[] = [];
  const inferredHypotheses: string[] = [];
  const unavailableInfo: string[] = [];
  const citedSourceUrls = Array.from(
    new Set([
      company.website,
      ...sources.map((s) => s.url).filter(Boolean),
      ...signals.filter((s) => s.sourceUrl).map((s) => s.sourceUrl),
      ...technologies.filter((t) => t.sourceUrl).map((t) => t.sourceUrl),
    ]),
  ).slice(0, 6);

  if (company.description) {
    verifiedFacts.push(`${company.name} operates in ${company.industry} (${company.aiCategory}): ${company.description}`);
  }
  if (company.companyStage && company.companyStage !== 'Unknown') {
    verifiedFacts.push(`Recorded stage: ${company.companyStage} (${company.employeeRange} employees, HQ: ${company.headquarters}).`);
  } else {
    unavailableInfo.push('Verified funding stage and headcount range are currently unavailable.');
  }

  const verifiedTech = technologies.filter((t) => t.verificationStatus === 'verified').map((t) => t.technologyName);
  const inferredTech = technologies.filter((t) => t.verificationStatus !== 'verified').map((t) => t.technologyName);

  if (verifiedTech.length > 0) {
    verifiedFacts.push(`Publicly documented stack includes: ${verifiedTech.join(', ')}.`);
  }
  if (inferredTech.length > 0) {
    inferredHypotheses.push(`Inferred/unverified technologies: ${inferredTech.join(', ')}.`);
  }
  if (technologies.length === 0) {
    unavailableInfo.push('Technology stack has not been verified or recorded yet.');
  }

  const verifiedSignals = signals.filter((s) => s.verificationStatus === 'verified' && s.isCurrent);
  const inferredSignals = signals.filter((s) => s.verificationStatus !== 'verified' && s.isCurrent);
  if (verifiedSignals.length > 0) {
    verifiedFacts.push(`Current verified buying signals: ${verifiedSignals.map((s) => s.title).join('; ')}.`);
  }
  if (inferredSignals.length > 0) {
    inferredHypotheses.push(`Inferred/unverified signals: ${inferredSignals.map((s) => s.title).join('; ')}.`);
  }
  if (signals.length === 0) {
    unavailableInfo.push('No current hiring, launch, or infrastructure signals are recorded.');
  }

  if (company.technicalPainPoints) {
    inferredHypotheses.push(`Technical challenge hypothesis: ${company.technicalPainPoints}`);
  } else {
    unavailableInfo.push('Specific engineering pain points have not been publicly confirmed.');
  }

  if (personas.length === 0) {
    unavailableInfo.push('No buyer personas or decision makers have been mapped yet.');
  }

  let directAnswer = '';
  if (/what does .* build|product|about/.test(q)) {
    directAnswer = `${company.name} builds ${company.description} Category: ${company.aiCategory}. AI involvement: ${company.aiInvolvement || 'Not separately specified'}.`;
  } else if (/tech|stack|framework|cloud/.test(q)) {
    directAnswer =
      technologies.length > 0
        ? `${company.name} has ${verifiedTech.length} verified technologies (${verifiedTech.join(', ') || 'none'}) and ${inferredTech.length} inferred technologies (${inferredTech.join(', ') || 'none'}).`
        : `Technology stack data is currently unavailable for ${company.name}.`;
  } else if (/icp|fit|match|good/.test(q)) {
    directAnswer = icpMatch
      ? `${company.name} scores ${icpMatch.matchPercentage}% against "${icpMatch.icpProfileName}". ${icpMatch.qualificationReasons.join(' ')} ${icpMatch.disqualificationReasons.join(' ')}`.trim()
      : `No ICP evaluation has been run yet for ${company.name}.`;
  } else if (/persona|who|approach|buyer|contact/.test(q)) {
    const sorted = [...personas].sort((a, b) => b.relevanceScore - a.relevanceScore);
    directAnswer =
      sorted.length > 0
        ? `Recommended primary persona: ${sorted[0].jobTitle} (${sorted[0].decisionAuthority}, relevance ${sorted[0].relevanceScore}/100). Focus on: ${sorted[0].painPoints}.`
        : `No buyer personas are mapped yet for ${company.name}. Create a role-based persona for CTO or VP of Engineering first.`;
  } else if (/signal|hiring|recent|news/.test(q)) {
    directAnswer =
      signals.length > 0
        ? `${signals.length} signal(s) tracked for ${company.name}: ${signals.slice(0, 3).map((s) => `[${s.verificationStatus}] ${s.title}`).join('; ')}.`
        : `No recent buying signals are available for ${company.name}.`;
  } else if (/problem|pain|challenge|need|why/.test(q)) {
    directAnswer =
      company.technicalPainPoints || company.infrastructureNeeds
        ? `Hypothesis based on ${company.name}'s architecture (${company.aiCategory}): ${company.technicalPainPoints || company.infrastructureNeeds}. Note: treat unverified pain points as outreach hypotheses until confirmed on discovery.`
        : `Direct evidence of technical challenges or product need is unavailable for ${company.name}.`;
  } else {
    directAnswer = `${company.name} (${company.industry}, ${company.companyStage}) holds a lead score of ${latestScore?.totalScore ?? 'N/A'}/100 (confidence ${latestScore?.confidenceScore ?? 0}%). ${verifiedFacts[0] ?? ''}`;
  }

  return {
    question,
    companyId: company.id,
    companyName: company.name,
    directAnswer: directAnswer.trim(),
    verifiedFacts,
    inferredHypotheses,
    unavailableInfo,
    citedSourceUrls,
    confidenceNote: company.isDemoData
      ? 'Includes labeled demo fixture data; verify against live public sources before external outreach.'
      : `Grounded in ${sources.length} stored research source(s). Last verified: ${company.lastVerifiedAt ?? 'Not yet verified'}.`,
    provider: 'deterministic_fallback',
  };
}

export async function answerCompanyResearchQuestion(
  question: string,
  ctx: CompanyIntelligenceContext,
): Promise<ResearchAssistantAnswer> {
  const client = getConfiguredGeminiClient();
  const fallback = buildDeterministicResearchAnswer(question, ctx);
  if (!client) {
    return fallback;
  }

  const contextPayload = {
    company: {
      name: ctx.company.name,
      website: ctx.company.website,
      industry: ctx.company.industry,
      aiCategory: ctx.company.aiCategory,
      stage: ctx.company.companyStage,
      employees: ctx.company.employeeRange,
      description: ctx.company.description,
      aiInvolvement: ctx.company.aiInvolvement,
      hiringSummary: ctx.company.hiringSummary,
      infrastructureNeeds: ctx.company.infrastructureNeeds,
      technicalPainPoints: ctx.company.technicalPainPoints,
      isDemoData: ctx.company.isDemoData,
      lastVerifiedAt: ctx.company.lastVerifiedAt,
    },
    technologies: ctx.technologies.map((t) => ({
      name: t.technologyName,
      status: t.verificationStatus,
      sourceUrl: t.sourceUrl,
    })),
    signals: ctx.signals.map((s) => ({
      type: s.signalType,
      title: s.title,
      description: s.description,
      status: s.verificationStatus,
      publishedAt: s.publishedAt,
      sourceUrl: s.sourceUrl,
    })),
    personas: ctx.personas.map((p) => ({
      title: p.jobTitle,
      authority: p.decisionAuthority,
      painPoints: p.painPoints,
      relevanceScore: p.relevanceScore,
      status: p.verificationStatus,
    })),
    sources: ctx.sources.map((s) => ({ url: s.url, summary: s.claimSummary, status: s.verificationStatus })),
    icpMatch: ctx.icpMatch,
    latestScore: ctx.latestScore
      ? { total: ctx.latestScore.totalScore, confidence: ctx.latestScore.confidenceScore, priority: ctx.latestScore.priorityCategory }
      : null,
  };

  try {
    const interaction = await client.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
      system_instruction:
        'You are a rigorous B2B GTM Intelligence Research Analyst. Answer ONLY using the provided JSON context. Never invent facts, customer names, emails, or metrics. Explicitly separate verified facts from inferred hypotheses, admit when information is unavailable, and cite only URLs present in the context.',
      input: `Question: ${question}\n\nStored Research Context:\n${JSON.stringify(contextPayload)}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            directAnswer: { type: 'string' },
            verifiedFacts: { type: 'array', items: { type: 'string' } },
            inferredHypotheses: { type: 'array', items: { type: 'string' } },
            unavailableInfo: { type: 'array', items: { type: 'string' } },
            citedSourceUrls: { type: 'array', items: { type: 'string' } },
            confidenceNote: { type: 'string' },
          },
          required: [
            'directAnswer',
            'verifiedFacts',
            'inferredHypotheses',
            'unavailableInfo',
            'citedSourceUrls',
            'confidenceNote',
          ],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text || '{}') as Partial<ResearchAssistantAnswer>;
    if (!parsed.directAnswer) {
      return fallback;
    }
    return {
      question,
      companyId: ctx.company.id,
      companyName: ctx.company.name,
      directAnswer: parsed.directAnswer,
      verifiedFacts: parsed.verifiedFacts ?? fallback.verifiedFacts,
      inferredHypotheses: parsed.inferredHypotheses ?? fallback.inferredHypotheses,
      unavailableInfo: parsed.unavailableInfo ?? fallback.unavailableInfo,
      citedSourceUrls: parsed.citedSourceUrls?.length ? parsed.citedSourceUrls : fallback.citedSourceUrls,
      confidenceNote: parsed.confidenceNote ?? fallback.confidenceNote,
      provider: 'gemini',
    };
  } catch {
    return fallback;
  }
}

export function buildDeterministicPlaybook(
  ctx: CompanyIntelligenceContext,
  persona: BuyerPersona | null,
  icpProfileId: number | null,
  productContext = 'developer observability, deterministic agent evaluation, and low-latency cloud runtime infrastructure',
): Omit<GTMPlaybook, 'id' | 'createdAt' | 'updatedAt'> {
  const { company, technologies, signals, sources } = ctx;
  const targetPersona = persona ?? ctx.personas[0] ?? null;
  const personaTitle = targetPersona?.jobTitle || 'VP of Engineering / CTO';

  const verifiedFactsUsed: string[] = [
    `${company.name} builds in ${company.aiCategory}: ${company.description}`,
  ];
  const verifiedTech = technologies.filter((t) => t.verificationStatus === 'verified').map((t) => t.technologyName);
  if (verifiedTech.length > 0) {
    verifiedFactsUsed.push(`Publicly documented stack: ${verifiedTech.join(', ')}`);
  }
  const topSignal = signals.find((s) => s.verificationStatus === 'verified' && s.isCurrent) ?? signals[0];
  if (topSignal) {
    verifiedFactsUsed.push(`Signal (${topSignal.verificationStatus}): ${topSignal.title}`);
  }

  const labeledHypotheses: string[] = [
    `[Hypothesis] Scaling ${company.aiCategory} workloads likely introduces ${company.technicalPainPoints || 'latency variance and evaluation reliability bottlenecks'}.`,
    `[Hypothesis] ${personaTitle} prioritizes ${targetPersona?.businessPriorities || 'engineering velocity and predictable inference/infra unit economics'}.`,
  ];

  const sourceUrls = Array.from(
    new Set([company.website, ...sources.map((s) => s.url).filter(Boolean)]),
  ).slice(0, 5);

  const signalLead = topSignal
    ? `Noticed your recent update around ${topSignal.title.toLowerCase()} at ${company.name}.`
    : `Been following ${company.name}'s work in ${company.aiCategory}.`;

  const techMention = verifiedTech.length
    ? `Given your public stack (${verifiedTech.slice(0, 3).join(', ')}), teams at your stage often run into ${company.technicalPainPoints || 'eval regressions and trace latency as agent workflows scale'}.`
    : `Teams building ${company.aiCategory} at the ${company.companyStage} stage often hit ${company.technicalPainPoints || 'reliability and observability bottlenecks in production'}.`;

  return {
    companyId: company.id,
    companyName: company.name,
    icpProfileId,
    personaId: targetPersona?.id ?? null,
    personaTitle,
    outreachAngle: `Anchor outreach on ${company.name}'s ${topSignal ? topSignal.signalType.toLowerCase() : company.aiCategory} momentum and frame ${productContext} around ${personaTitle} priorities.`,
    businessProblemHypothesis: `As ${company.name} expands ${company.aiCategory} adoption (${company.companyStage}), engineering time spent debugging non-deterministic runs slows release cadence and erodes margin.`,
    technicalPainHypothesis: company.technicalPainPoints || company.infrastructureNeeds || `Production trace visibility, regression testing, and orchestration latency across ${company.aiCategory} pipelines.`,
    productPositioning: `Purpose-built infrastructure and evaluation layer for ${company.aiCategory} engineering teams.`,
    valueProposition: `Help ${company.name}'s ${targetPersona?.department || 'Engineering'} org catch regressions earlier and cut debugging time without re-architecting core pipelines.`,
    coldEmailSubject: `${company.name} — ${company.aiCategory} reliability & evals`,
    coldEmailBody: `Hi ${personaTitle},\n\n${signalLead}\n\n${techMention}\n\nWe help ${company.aiCategory} teams instrument ${productContext} so engineers spend less time chasing flaky runs and more time shipping core features.\n\nIf improving ${company.infrastructureNeeds ? company.infrastructureNeeds.split(',')[0].toLowerCase() : 'production reliability'} is on your Q1/Q2 roadmap, would you be open to comparing notes over a brief 15-minute technical walkthrough?\n\nBest,\n[Your Name]`,
    linkedinConnectionDraft: `Hi — following ${company.name}'s work in ${company.aiCategory}${topSignal ? ` and your ${topSignal.title.toLowerCase()}` : ''}. Would love to connect with fellow ${targetPersona?.department || 'engineering'} leaders building in this space.`,
    linkedinFollowupDraft: `Thanks for connecting! Quick question as ${company.name} scales ${company.aiCategory}: how is your team currently handling ${company.technicalPainPoints ? company.technicalPainPoints.split(' and ')[0].toLowerCase() : 'pre-release evals and trace latency'}? Happy to share benchmarks from similar ${company.companyStage} teams if helpful.`,
    secondFollowupEmail: `Hi ${personaTitle},\n\nSharing a quick follow-up on my earlier note regarding ${company.name}'s ${company.aiCategory} stack.\n\nOne pattern we keep seeing with ${company.companyStage} engineering teams is silent quality drift between prompt/model updates and tool execution. We put together a short 3-step diagnostic checklist for ${personaTitle}s — happy to send it over with zero strings attached.\n\nBest,\n[Your Name]`,
    finalFollowupMessage: `Hi ${personaTitle} — I'll pause outreach here so I don't crowd your inbox. If ${company.technicalPainPoints ? company.technicalPainPoints.toLowerCase() : 'agent observability or eval automation'} becomes a priority at ${company.name} later this quarter, feel free to reply anytime.`,
    suggestedCta: 'Offer a 15-minute technical architecture walkthrough or share a zero-obligation diagnostic checklist.',
    verifiedFactsUsed,
    labeledHypotheses,
    sourceUrls,
    generationProvider: 'deterministic_fallback',
    approvalStatus: 'draft',
  };
}

export async function generateOutboundPlaybook(
  ctx: CompanyIntelligenceContext,
  persona: BuyerPersona | null,
  icpProfileId: number | null,
  productContext?: string,
): Promise<Omit<GTMPlaybook, 'id' | 'createdAt' | 'updatedAt'>> {
  const fallback = buildDeterministicPlaybook(ctx, persona, icpProfileId, productContext);
  const client = getConfiguredGeminiClient();
  if (!client) {
    return fallback;
  }

  try {
    const interaction = await withTimeout(
      client.interactions.create({
        model: 'gemini-4-hydrogen',
        store: false,
        system_instruction:
          'You are a Principal GTM Engineer writing personalized outbound playbooks for developer tool & AI infrastructure buyers. Ground every claim strictly in provided company facts. Never invent customer logos, fake familiarity, clickbait subject lines, or unverified metrics. Clearly label hypotheses.',
        input: JSON.stringify({
          company: {
            name: ctx.company.name,
            website: ctx.company.website,
            stage: ctx.company.companyStage,
            aiCategory: ctx.company.aiCategory,
            description: ctx.company.description,
            painPoints: ctx.company.technicalPainPoints,
            infraNeeds: ctx.company.infrastructureNeeds,
          },
          targetPersona: persona ?? ctx.personas[0] ?? null,
          verifiedTechnologies: ctx.technologies.filter((t) => t.verificationStatus === 'verified').map((t) => t.technologyName),
          signals: ctx.signals.slice(0, 3).map((s) => ({ title: s.title, status: s.verificationStatus, url: s.sourceUrl })),
          ourProductContext: productContext ?? 'AI agent observability & evaluation infrastructure',
        }),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              outreachAngle: { type: 'string' },
              businessProblemHypothesis: { type: 'string' },
              technicalPainHypothesis: { type: 'string' },
              productPositioning: { type: 'string' },
              valueProposition: { type: 'string' },
              coldEmailSubject: { type: 'string' },
              coldEmailBody: { type: 'string' },
              linkedinConnectionDraft: { type: 'string' },
              linkedinFollowupDraft: { type: 'string' },
              secondFollowupEmail: { type: 'string' },
              finalFollowupMessage: { type: 'string' },
              suggestedCta: { type: 'string' },
              verifiedFactsUsed: { type: 'array', items: { type: 'string' } },
              labeledHypotheses: { type: 'array', items: { type: 'string' } },
            },
            required: [
              'outreachAngle',
              'businessProblemHypothesis',
              'technicalPainHypothesis',
              'productPositioning',
              'valueProposition',
              'coldEmailSubject',
              'coldEmailBody',
              'linkedinConnectionDraft',
              'linkedinFollowupDraft',
              'secondFollowupEmail',
              'finalFollowupMessage',
              'suggestedCta',
              'verifiedFactsUsed',
              'labeledHypotheses',
            ],
          },
        },
      }),
      12_000,
    );

    const parsed = JSON.parse(interaction.output_text || '{}') as Partial<GTMPlaybook>;
    if (!parsed.coldEmailBody || !parsed.outreachAngle) {
      return fallback;
    }

    return {
      ...fallback,
      ...parsed,
      generationProvider: 'gemini',
      approvalStatus: 'draft',
    };
  } catch {
    return fallback;
  }
}
