import type {
  BuyerPersona,
  Company,
  CompanySignal,
  CompanyTechnology,
  ICPProfile,
  PriorityCategory,
  ResearchSource,
  ScoreCriterionBreakdown,
  ScoringWeights,
} from '../../src/types/gtm.ts';

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  companyStage: 15,
  techStackCompatibility: 20,
  hiringSignals: 15,
  aiProductRelevance: 20,
  infrastructurePain: 20,
  buyerPersonaAccess: 10,
};

export function validateScoringWeights(weights: ScoringWeights): { valid: boolean; total: number; error?: string } {
  const keys: Array<keyof ScoringWeights> = [
    'companyStage',
    'techStackCompatibility',
    'hiringSignals',
    'aiProductRelevance',
    'infrastructurePain',
    'buyerPersonaAccess',
  ];
  let total = 0;
  for (const key of keys) {
    const val = weights[key];
    if (typeof val !== 'number' || !Number.isFinite(val) || val < 0 || val > 100) {
      return { valid: false, total: 0, error: `Invalid weight for ${key}` };
    }
    total += val;
  }
  if (total !== 100) {
    return { valid: false, total, error: `Scoring weights must sum to 100 (currently ${total})` };
  }
  return { valid: true, total };
}

export function classifyLeadPriority(score: number): PriorityCategory {
  if (score >= 80) return 'High Priority';
  if (score >= 60) return 'Medium Priority';
  if (score >= 40) return 'Low Priority';
  return 'Poor Fit';
}

export interface LeadScoreComputationInput {
  company: Company;
  icpProfile?: ICPProfile | null;
  technologies: CompanyTechnology[];
  signals: CompanySignal[];
  personas: BuyerPersona[];
  sources: ResearchSource[];
  weights?: ScoringWeights;
}

export interface ComputedLeadScore {
  totalScore: number;
  confidenceScore: number;
  priorityCategory: PriorityCategory;
  weights: ScoringWeights;
  breakdown: ScoreCriterionBreakdown[];
  unverifiedCriteriaCount: number;
  missingCriteriaCount: number;
  scoredAt: string;
}

export function computeLeadScore(input: LeadScoreComputationInput): ComputedLeadScore {
  const weights = input.weights ?? DEFAULT_SCORING_WEIGHTS;
  const { company, icpProfile, technologies, signals, personas, sources } = input;
  const breakdown: ScoreCriterionBreakdown[] = [];

  const hasVerifiedSource = sources.some((s) => s.verificationStatus === 'verified');
  const stageKnown = Boolean(company.companyStage && company.companyStage !== 'Unknown');

  // 1. Company Stage (default 15)
  {
    const maxPoints = weights.companyStage;
    if (!stageKnown) {
      breakdown.push({
        key: 'companyStage',
        label: 'Company Stage',
        maxPoints,
        earnedPoints: 0,
        evidenceType: 'missing',
        evidence: 'Stage unknown / not recorded',
        explanation: 'Missing company stage data receives 0 points to prevent inflated scoring.',
        unverifiedFlag: false,
      });
    } else {
      const targetStages = icpProfile?.targetStages?.length
        ? icpProfile.targetStages.map((s) => s.toLowerCase())
        : ['seed', 'series a', 'series b', 'series c', 'growth'];
      const stageLower = company.companyStage.toLowerCase();
      const aligned = targetStages.some((t) => stageLower.includes(t) || t.includes(stageLower));
      const stageSourceVerified =
        company.lastVerifiedAt !== null ||
        sources.some((s) => s.verificationStatus === 'verified' && /funding|stage|series|about/i.test(s.claimSummary));
      const rawFactor = aligned ? 1 : 0.45;
      const confidenceDiscount = stageSourceVerified ? 1 : 0.75;
      const earnedPoints = Math.round(maxPoints * rawFactor * confidenceDiscount);

      breakdown.push({
        key: 'companyStage',
        label: 'Company Stage',
        maxPoints,
        earnedPoints,
        evidenceType: stageSourceVerified ? 'verified' : 'ai_inferred',
        evidence: `Stage: ${company.companyStage} (${company.employeeRange} employees)`,
        explanation: aligned
          ? `Stage "${company.companyStage}" matches target ICP maturity${stageSourceVerified ? ' with verified record.' : ' (unverified/inferred; discounted).'} `
          : `Stage "${company.companyStage}" partially aligns with ICP target stages.`,
        unverifiedFlag: !stageSourceVerified,
      });
    }
  }

  // 2. Technology Stack Compatibility (default 20)
  {
    const maxPoints = weights.techStackCompatibility;
    if (technologies.length === 0) {
      breakdown.push({
        key: 'techStackCompatibility',
        label: 'Technology Stack Compatibility',
        maxPoints,
        earnedPoints: 0,
        evidenceType: 'missing',
        evidence: 'No technologies documented',
        explanation: 'No verified or inferred stack data available; 0 points awarded.',
        unverifiedFlag: false,
      });
    } else {
      const required = icpProfile?.requiredTechStack?.length
        ? icpProfile.requiredTechStack.map((t) => t.toLowerCase())
        : ['python', 'typescript', 'kubernetes', 'pytorch', 'langchain', 'docker', 'aws', 'gcp'];
      const matchedTechs = technologies.filter((t) =>
        required.some(
          (req) =>
            t.technologyName.toLowerCase().includes(req) ||
            req.includes(t.technologyName.toLowerCase()),
        ),
      );
      const verifiedMatches = matchedTechs.filter((t) => t.verificationStatus === 'verified');
      const inferredMatches = matchedTechs.filter((t) => t.verificationStatus !== 'verified');
      const verifiedAll = technologies.filter((t) => t.verificationStatus === 'verified');

      let ratio = 0;
      if (matchedTechs.length > 0) {
        const weightedMatchCount = verifiedMatches.length + inferredMatches.length * 0.65;
        ratio = Math.min(1, weightedMatchCount / Math.min(3, required.length));
      } else if (verifiedAll.length > 0) {
        ratio = 0.25;
      }

      const earnedPoints = Math.round(maxPoints * ratio);
      const anyVerified = verifiedMatches.length > 0 || verifiedAll.length > 0;
      breakdown.push({
        key: 'techStackCompatibility',
        label: 'Technology Stack Compatibility',
        maxPoints,
        earnedPoints,
        evidenceType: anyVerified ? 'verified' : 'ai_inferred',
        evidence: matchedTechs.length
          ? `Matched: ${matchedTechs.map((t) => `${t.technologyName} (${t.verificationStatus})`).join(', ')}`
          : `Observed stack: ${technologies.map((t) => t.technologyName).slice(0, 4).join(', ')}`,
        explanation: matchedTechs.length
          ? `${verifiedMatches.length} verified and ${inferredMatches.length} inferred stack matches against ICP requirements.`
          : 'Documented technologies have minimal overlap with ICP target stack.',
        unverifiedFlag: verifiedMatches.length === 0,
      });
    }
  }

  // 3. Hiring Signals (default 15)
  {
    const maxPoints = weights.hiringSignals;
    const currentHiringSignals = signals.filter(
      (s) =>
        s.isCurrent &&
        (/hiring|expansion|team/i.test(s.signalType) || /hiring|engineer|mlops|ai engineer|devops/i.test(s.title)),
    );
    const hasHiringText = Boolean(company.hiringSummary && company.hiringSummary.trim().length > 0 && !/unavailable|none/i.test(company.hiringSummary));

    if (currentHiringSignals.length === 0 && !hasHiringText) {
      breakdown.push({
        key: 'hiringSignals',
        label: 'Hiring Signals',
        maxPoints,
        earnedPoints: 0,
        evidenceType: 'missing',
        evidence: 'No current hiring signals detected',
        explanation: 'No active engineering or AI/infra hiring evidence found; 0 points awarded.',
        unverifiedFlag: false,
      });
    } else {
      const verifiedCount = currentHiringSignals.filter((s) => s.verificationStatus === 'verified').length;
      const inferredCount = currentHiringSignals.filter((s) => s.verificationStatus !== 'verified').length;
      let ratio = 0.45;
      if (verifiedCount >= 1) {
        ratio = Math.min(1, 0.75 + verifiedCount * 0.25);
      } else if (inferredCount >= 1) {
        ratio = 0.6;
      }
      const earnedPoints = Math.round(maxPoints * ratio);
      breakdown.push({
        key: 'hiringSignals',
        label: 'Hiring Signals',
        maxPoints,
        earnedPoints,
        evidenceType: verifiedCount > 0 ? 'verified' : 'ai_inferred',
        evidence:
          currentHiringSignals.length > 0
            ? currentHiringSignals.map((s) => `${s.title} (${s.verificationStatus})`).join('; ')
            : company.hiringSummary,
        explanation:
          verifiedCount > 0
            ? `${verifiedCount} current verified hiring signal(s) indicate active team scaling.`
            : 'Hiring signal is inferred or unverified; partial points awarded with flag.',
        unverifiedFlag: verifiedCount === 0,
      });
    }
  }

  // 4. AI/LLM Product Relevance (default 20)
  {
    const maxPoints = weights.aiProductRelevance;
    const meaningfulCategory = company.aiCategory && company.aiCategory !== 'Unknown' ? company.aiCategory : '';
    const aiText = `${meaningfulCategory} ${company.aiInvolvement} ${company.description}`.trim();
    if (!aiText || /unavailable/i.test(company.aiInvolvement)) {
      breakdown.push({
        key: 'aiProductRelevance',
        label: 'AI / LLM Product Relevance',
        maxPoints,
        earnedPoints: 0,
        evidenceType: 'missing',
        evidence: 'AI/LLM product relevance not established',
        explanation: 'Insufficient product description or AI involvement evidence; 0 points awarded.',
        unverifiedFlag: false,
      });
    } else {
      const targetCategories = icpProfile?.aiCategories?.length
        ? icpProfile.aiCategories.map((c) => c.toLowerCase())
        : ['ai agent', 'llm', 'developer tools', 'ai infrastructure', 'mlops', 'autonomous', 'cloud infrastructure'];
      const matches = targetCategories.filter((cat) => aiText.toLowerCase().includes(cat));
      const productVerified =
        sources.some((s) => s.verificationStatus === 'verified') && company.researchStatus === 'researched';
      const ratio = matches.length >= 2 ? 1 : matches.length === 1 ? 0.8 : 0.35;
      const earnedPoints = Math.round(maxPoints * ratio * (productVerified ? 1 : 0.8));

      breakdown.push({
        key: 'aiProductRelevance',
        label: 'AI / LLM Product Relevance',
        maxPoints,
        earnedPoints,
        evidenceType: productVerified ? 'verified' : 'ai_inferred',
        evidence: `${company.aiCategory}: ${company.aiInvolvement || company.description.slice(0, 110)}`,
        explanation:
          matches.length > 0
            ? `Strong product relevance to ${matches.join(', ')}${productVerified ? ' backed by verified sources.' : ' (needs source verification).'}`
            : 'Tangential AI/developer tooling relevance.',
        unverifiedFlag: !productVerified,
      });
    }
  }

  // 5. Infrastructure or Engineering Pain Indicators (default 20)
  {
    const maxPoints = weights.infrastructurePain;
    const painSignals = signals.filter(
      (s) =>
        s.isCurrent &&
        (/migration|challenge|expansion|platform|launch/i.test(s.signalType) ||
          /latency|scale|eval|orchestration|gpu|observability|deployment/i.test(s.description)),
    );
    const hasInfraText = Boolean(company.technicalPainPoints.trim() || company.infrastructureNeeds.trim());

    if (!hasInfraText && painSignals.length === 0) {
      breakdown.push({
        key: 'infrastructurePain',
        label: 'Infrastructure & Engineering Pain Indicators',
        maxPoints,
        earnedPoints: 0,
        evidenceType: 'missing',
        evidence: 'No infrastructure or engineering pain indicators recorded',
        explanation: 'Missing engineering pain indicators receive 0 points.',
        unverifiedFlag: false,
      });
    } else {
      const verifiedPainSignal = painSignals.some((s) => s.verificationStatus === 'verified');
      const targetPains = icpProfile?.painPoints?.length
        ? icpProfile.painPoints.map((p) => p.toLowerCase())
        : ['latency', 'observability', 'evals', 'gpu', 'orchestration', 'reliability', 'scaling', 'ci/cd', 'cost'];
      const combinedPain = `${company.technicalPainPoints} ${company.infrastructureNeeds} ${painSignals.map((s) => s.description).join(' ')}`.toLowerCase();
      const matchedPains = targetPains.filter((p) => combinedPain.includes(p));

      let ratio = matchedPains.length >= 2 ? 0.95 : matchedPains.length === 1 ? 0.75 : 0.5;
      if (!verifiedPainSignal) {
        ratio *= 0.8;
      }
      const earnedPoints = Math.round(maxPoints * ratio);
      breakdown.push({
        key: 'infrastructurePain',
        label: 'Infrastructure & Engineering Pain Indicators',
        maxPoints,
        earnedPoints,
        evidenceType: verifiedPainSignal ? 'verified' : 'ai_inferred',
        evidence: company.technicalPainPoints || company.infrastructureNeeds || painSignals.map((s) => s.title).join('; '),
        explanation: verifiedPainSignal
          ? `Verified technical challenge/signal indicators (${matchedPains.slice(0, 3).join(', ') || 'documented scale needs'}).`
          : 'Pain indicators are AI-inferred from product architecture rather than publicly confirmed incidents.',
        unverifiedFlag: !verifiedPainSignal,
      });
    }
  }

  // 6. Buyer Persona Accessibility (default 10)
  {
    const maxPoints = weights.buyerPersonaAccess;
    if (personas.length === 0) {
      breakdown.push({
        key: 'buyerPersonaAccess',
        label: 'Buyer Persona Accessibility',
        maxPoints,
        earnedPoints: 0,
        evidenceType: 'missing',
        evidence: 'No buyer personas mapped',
        explanation: 'No buyer personas or decision makers mapped yet; 0 points awarded.',
        unverifiedFlag: false,
      });
    } else {
      const decisionMakers = personas.filter(
        (p) => p.decisionAuthority === 'Primary Decision Maker' || p.decisionAuthority === 'Economic Buyer',
      );
      const verifiedPersonas = personas.filter((p) => p.verificationStatus === 'verified');
      let ratio = decisionMakers.length > 0 ? 0.85 : 0.6;
      if (verifiedPersonas.length > 0) ratio = 1;
      const earnedPoints = Math.round(maxPoints * ratio);

      breakdown.push({
        key: 'buyerPersonaAccess',
        label: 'Buyer Persona Accessibility',
        maxPoints,
        earnedPoints,
        evidenceType: verifiedPersonas.length > 0 ? 'verified' : 'ai_inferred',
        evidence: `${personas.length} persona(s) mapped (${personas.map((p) => p.jobTitle).slice(0, 2).join(', ')})`,
        explanation:
          verifiedPersonas.length > 0
            ? 'Verified decision-maker or technical champion persona available.'
            : 'Role-based buyer persona mapped; individual contact details pending public verification.',
        unverifiedFlag: verifiedPersonas.length === 0,
      });
    }
  }

  const totalScore = Math.max(
    0,
    Math.min(
      100,
      breakdown.reduce((sum, item) => sum + item.earnedPoints, 0),
    ),
  );

  // Separate Score Confidence calculation (0-100%)
  const verifiedCriteriaCount = breakdown.filter((b) => b.evidenceType === 'verified').length;
  const inferredCriteriaCount = breakdown.filter((b) => b.evidenceType === 'ai_inferred').length;
  const unverifiedCriteriaCount = breakdown.filter((b) => b.unverifiedFlag).length;
  const missingCriteriaCount = breakdown.filter((b) => b.evidenceType === 'missing').length;

  let confidenceRaw =
    (verifiedCriteriaCount * 15) +
    (inferredCriteriaCount * 6) +
    (hasVerifiedSource ? 10 : 0);
  if (company.researchStatus === 'researched' && company.lastVerifiedAt) {
    confidenceRaw += 10;
  }
  const confidenceScore = Math.max(0, Math.min(100, Math.round(confidenceRaw)));

  return {
    totalScore,
    confidenceScore,
    priorityCategory: classifyLeadPriority(totalScore),
    weights,
    breakdown,
    unverifiedCriteriaCount,
    missingCriteriaCount,
    scoredAt: new Date().toISOString(),
  };
}
