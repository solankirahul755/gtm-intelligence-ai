export type VerificationStatus = 'verified' | 'ai_inferred' | 'unverified' | 'unavailable';

export type DataOrigin = 'verified_research' | 'demo_fixture' | 'manual_entry' | 'csv_import';

export type ResearchStatus = 'not_started' | 'in_progress' | 'researched' | 'needs_review';

export type PriorityCategory = 'High Priority' | 'Medium Priority' | 'Low Priority' | 'Poor Fit';

export type CampaignStatus =
  | 'Draft'
  | 'Researching'
  | 'Ready for Review'
  | 'Approved'
  | 'Contacted'
  | 'Replied'
  | 'Meeting Scheduled'
  | 'Qualified'
  | 'Disqualified';

export type SignalType =
  | 'New AI Product Launch'
  | 'Engineering Team Expansion'
  | 'AI/ML Hiring'
  | 'Cloud Infrastructure Hiring'
  | 'New Funding Announcement'
  | 'New Developer Platform'
  | 'Public Infrastructure Migration'
  | 'Rapid Product Expansion'
  | 'Publicly Documented Engineering Challenges'
  | 'New AI Agent or LLM Product Launch';

export interface User {
  id: number;
  email: string;
  name: string;
  role: 'admin' | 'analyst' | 'demo';
  createdAt: string;
  updatedAt: string;
}

export interface Company {
  id: number;
  name: string;
  normalizedDomain: string;
  website: string;
  headquarters: string;
  geography: string;
  industry: string;
  aiCategory: string;
  description: string;
  companyStage: string;
  employeeRange: string;
  engineeringTeamSize: string;
  businessModel: string;
  aiInvolvement: string;
  hiringSummary: string;
  infrastructureNeeds: string;
  technicalPainPoints: string;
  researchStatus: ResearchStatus;
  dataOrigin: DataOrigin;
  isDemoData: boolean;
  lastVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
  // Computed / joined summaries
  latestScore?: number | null;
  latestConfidence?: number | null;
  priorityCategory?: PriorityCategory | null;
  icpMatchPercentage?: number | null;
  technologies?: CompanyTechnology[];
  signals?: CompanySignal[];
  personas?: BuyerPersona[];
  sources?: ResearchSource[];
}

export interface CompanyWebsite {
  id: number;
  companyId: number;
  url: string;
  pageTitle: string;
  metaDescription: string;
  productSummary: string;
  fetchStatus: 'fetched' | 'manual' | 'unavailable';
  fetchedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyTechnology {
  id: number;
  companyId: number;
  technologyName: string;
  category: string;
  verificationStatus: VerificationStatus;
  sourceUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface CompanySignal {
  id: number;
  companyId: number;
  companyName?: string;
  signalType: SignalType | string;
  title: string;
  description: string;
  sourceUrl: string;
  publishedAt: string | null;
  detectedAt: string;
  verificationStatus: VerificationStatus;
  relevanceScore: number;
  isCurrent: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BuyerPersona {
  id: number;
  companyId: number;
  companyName?: string;
  jobTitle: string;
  department: string;
  decisionAuthority: 'Primary Decision Maker' | 'Technical Champion' | 'Economic Buyer' | 'Influencer';
  technicalResponsibilities: string;
  businessPriorities: string;
  painPoints: string;
  productRelevance: string;
  relevanceScore: number;
  verificationStatus: VerificationStatus;
  sourceUrl: string;
  contacts?: Contact[];
  createdAt: string;
  updatedAt: string;
}

export interface Contact {
  id: number;
  companyId: number;
  personaId: number | null;
  fullName: string;
  roleTitle: string;
  isRoleBasedPlaceholder: boolean;
  profileUrl: string;
  verificationStatus: VerificationStatus;
  sourceUrl: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ICPProfile {
  id: number;
  name: string;
  description: string;
  targetIndustries: string[];
  targetStages: string[];
  employeeRanges: string[];
  geographies: string[];
  requiredTechStack: string[];
  aiCategories: string[];
  hiringSignalsRequired: string[];
  engineeringTeamSizes: string[];
  infrastructureRequirements: string[];
  painPoints: string[];
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ICPMatchResult {
  companyId: number;
  icpProfileId: number;
  icpProfileName: string;
  matchPercentage: number;
  matchingCriteria: Array<{ criterion: string; detail: string; weight: number }>;
  missingCriteria: Array<{ criterion: string; detail: string }>;
  qualificationReasons: string[];
  disqualificationReasons: string[];
  evaluatedAt: string;
}

export interface ScoringWeights {
  companyStage: number;
  techStackCompatibility: number;
  hiringSignals: number;
  aiProductRelevance: number;
  infrastructurePain: number;
  buyerPersonaAccess: number;
}

export interface ScoreCriterionBreakdown {
  key: keyof ScoringWeights;
  label: string;
  maxPoints: number;
  earnedPoints: number;
  evidenceType: 'verified' | 'ai_inferred' | 'missing';
  evidence: string;
  explanation: string;
  unverifiedFlag: boolean;
}

export interface LeadScore {
  id: number;
  companyId: number;
  companyName?: string;
  icpProfileId: number | null;
  totalScore: number;
  confidenceScore: number;
  priorityCategory: PriorityCategory;
  weights: ScoringWeights;
  breakdown: ScoreCriterionBreakdown[];
  unverifiedCriteriaCount: number;
  missingCriteriaCount: number;
  scoredAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchSource {
  id: number;
  companyId: number;
  url: string;
  sourceType: 'company_website' | 'engineering_blog' | 'careers_page' | 'press_release' | 'github' | 'directory' | 'manual';
  title: string;
  claimSummary: string;
  verificationStatus: VerificationStatus;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GTMPlaybook {
  id: number;
  companyId: number;
  companyName?: string;
  icpProfileId: number | null;
  personaId: number | null;
  personaTitle: string;
  outreachAngle: string;
  businessProblemHypothesis: string;
  technicalPainHypothesis: string;
  productPositioning: string;
  valueProposition: string;
  coldEmailSubject: string;
  coldEmailBody: string;
  linkedinConnectionDraft: string;
  linkedinFollowupDraft: string;
  secondFollowupEmail: string;
  finalFollowupMessage: string;
  suggestedCta: string;
  verifiedFactsUsed: string[];
  labeledHypotheses: string[];
  sourceUrls: string[];
  generationProvider: 'gemini' | 'deterministic_fallback';
  approvalStatus: 'draft' | 'approved';
  createdAt: string;
  updatedAt: string;
}

export interface OutboundCampaign {
  id: number;
  name: string;
  objective: string;
  icpProfileId: number | null;
  icpProfileName?: string;
  status: CampaignStatus;
  targetCompanyIds: number[];
  targetPersonaIds: number[];
  followUpReminderDate: string | null;
  notes: string;
  createdByUserId: number | null;
  messageCount?: number;
  approvedCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface OutboundMessage {
  id: number;
  campaignId: number;
  companyId: number;
  companyName?: string;
  personaId: number | null;
  personaTitle?: string;
  channel: 'cold_email' | 'linkedin_connect' | 'linkedin_followup' | 'followup_email_2' | 'final_followup';
  subject: string;
  body: string;
  status: 'draft' | 'approved' | 'copied_for_manual_send' | 'sent_manually';
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLog {
  id: number;
  userId: number | null;
  userName?: string;
  entityType: string;
  entityId: number | null;
  action: string;
  details: string;
  createdAt: string;
}

export interface ResearchAssistantAnswer {
  question: string;
  companyId: number;
  companyName: string;
  directAnswer: string;
  verifiedFacts: string[];
  inferredHypotheses: string[];
  unavailableInfo: string[];
  citedSourceUrls: string[];
  confidenceNote: string;
  provider: 'gemini' | 'deterministic_fallback';
}
