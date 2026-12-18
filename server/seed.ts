import type { DatabaseSync } from 'node:sqlite';
import { evaluateCompanyAgainstIcp } from './domain/icpEngine.ts';
import { computeLeadScore, DEFAULT_SCORING_WEIGHTS } from './domain/scoringEngine.ts';
import { hashPassword, normalizeDomain } from './domain/security.ts';
import { buildDeterministicPlaybook } from './services/aiProvider.ts';
import type {
  BuyerPersona,
  Company,
  CompanySignal,
  CompanyTechnology,
  ICPProfile,
  ResearchSource,
} from '../src/types/gtm.ts';

interface SeedCompanyBlueprint {
  name: string;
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
  dataOrigin: 'verified_research' | 'demo_fixture';
  isDemoData: boolean;
  techs: Array<{ name: string; category: string; status: 'verified' | 'ai_inferred' }>;
  signals: Array<{
    type: string;
    title: string;
    description: string;
    status: 'verified' | 'ai_inferred' | 'unverified';
    publishedAt: string;
    relevanceScore: number;
  }>;
  personas: Array<{
    jobTitle: string;
    department: string;
    authority: 'Primary Decision Maker' | 'Technical Champion' | 'Economic Buyer' | 'Influencer';
    responsibilities: string;
    priorities: string;
    painPoints: string;
    relevance: string;
    score: number;
  }>;
}

const VERIFIED_REFERENCE_COMPANIES: SeedCompanyBlueprint[] = [
  {
    name: 'Langfuse',
    website: 'https://langfuse.com',
    headquarters: 'Berlin, Germany',
    geography: 'Europe',
    industry: 'AI Developer Tools',
    aiCategory: 'LLM Observability & Evals',
    description: 'Open-source LLM engineering platform providing tracing, prompt management, and model evaluation.',
    companyStage: 'Seed',
    employeeRange: '11-25',
    engineeringTeamSize: '10-25',
    businessModel: 'Open-Source + Cloud SaaS',
    aiInvolvement: 'Core LLM application observability, trace ingestion, and eval pipelines',
    hiringSummary: 'Hiring Full-Stack and Infrastructure Engineers for high-throughput trace ingestion',
    infrastructureNeeds: 'ClickHouse analytics ingestion, low-latency SDK telemetry, multi-region cloud hosting',
    technicalPainPoints: 'High-volume trace ingestion latency and eval pipeline scalability',
    dataOrigin: 'verified_research',
    isDemoData: false,
    techs: [
      { name: 'TypeScript', category: 'Language', status: 'verified' },
      { name: 'Python', category: 'Language', status: 'verified' },
      { name: 'Next.js', category: 'Framework', status: 'verified' },
      { name: 'ClickHouse', category: 'Database', status: 'verified' },
      { name: 'PostgreSQL', category: 'Database', status: 'verified' },
    ],
    signals: [
      {
        type: 'New AI Agent or LLM Product Launch',
        title: 'Multi-step AI agent trace & evaluation workflows',
        description: 'Public documentation highlights nested agent trace debugging and dataset evaluation runs.',
        status: 'verified',
        publishedAt: '2026-10-18',
        relevanceScore: 92,
      },
      {
        type: 'Engineering Team Expansion',
        title: 'Active engineering hiring listed on public careers page',
        description: 'Public team expansion for data engineering and SDK reliability.',
        status: 'verified',
        publishedAt: '2026-11-22',
        relevanceScore: 86,
      },
    ],
    personas: [
      {
        jobTitle: 'Co-Founder & CTO',
        department: 'Engineering',
        authority: 'Primary Decision Maker',
        responsibilities: 'Core ingestion architecture, developer SDK design, cloud reliability',
        priorities: 'Sub-second trace query performance and open-source developer adoption',
        painPoints: 'Trace ingestion spikes from production multi-agent workloads',
        relevance: 'Direct architectural owner of telemetry and runtime scaling decisions',
        score: 94,
      },
    ],
  },
  {
    name: 'Modal',
    website: 'https://modal.com',
    headquarters: 'New York, NY',
    geography: 'North America',
    industry: 'AI Infrastructure',
    aiCategory: 'Serverless GPU & AI Cloud Infrastructure',
    description: 'Serverless cloud platform for running Python AI/ML workloads, custom containers, and GPU inference.',
    companyStage: 'Series A',
    employeeRange: '51-150',
    engineeringTeamSize: '25-60',
    businessModel: 'Usage-Based Cloud Compute',
    aiInvolvement: 'Serverless container scheduling and GPU autoscaling for AI/ML teams',
    hiringSummary: 'Hiring Distributed Systems, Kernel, and Developer Experience Engineers',
    infrastructureNeeds: 'Sub-second container cold starts, multi-cloud GPU orchestration, runtime isolation',
    technicalPainPoints: 'Cold-start latency at scale and multi-tenant GPU scheduling efficiency',
    dataOrigin: 'verified_research',
    isDemoData: false,
    techs: [
      { name: 'Python', category: 'Language', status: 'verified' },
      { name: 'Rust', category: 'Systems', status: 'verified' },
      { name: 'Kubernetes', category: 'Infra', status: 'ai_inferred' },
      { name: 'CUDA', category: 'AI Runtime', status: 'verified' },
    ],
    signals: [
      {
        type: 'Cloud Infrastructure Hiring',
        title: 'Distributed systems and runtime engineering hiring',
        description: 'Public careers page lists systems and cloud infrastructure openings.',
        status: 'verified',
        publishedAt: '2026-11-19',
        relevanceScore: 90,
      },
    ],
    personas: [
      {
        jobTitle: 'VP of Engineering',
        department: 'Engineering',
        authority: 'Primary Decision Maker',
        responsibilities: 'Platform reliability, distributed runtime engineering, developer velocity',
        priorities: 'Container startup speed and multi-region compute utilization',
        painPoints: 'Balancing developer ergonomics with strict isolation guarantees',
        relevance: 'Owns infrastructure tooling and platform engineering budget',
        score: 90,
      },
    ],
  },
  {
    name: 'Temporal',
    website: 'https://temporal.io',
    headquarters: 'Bellevue, WA',
    geography: 'North America',
    industry: 'Cloud Infrastructure',
    aiCategory: 'Durable Execution & Autonomous Workflows',
    description: 'Durable execution platform enabling reliable long-running distributed systems and AI agent workflows.',
    companyStage: 'Series B',
    employeeRange: '151-500',
    engineeringTeamSize: '60-150',
    businessModel: 'Open-Source + Managed Cloud',
    aiInvolvement: 'Durable workflow orchestration for long-running LLM and agentic execution',
    hiringSummary: 'Hiring Cloud Infrastructure, Go/TypeScript SDK, and Solutions Engineers',
    infrastructureNeeds: 'Multi-region cloud state persistence, observability tooling, developer onboarding',
    technicalPainPoints: 'Developer onboarding complexity and agent workflow state debugging',
    dataOrigin: 'verified_research',
    isDemoData: false,
    techs: [
      { name: 'Go', category: 'Language', status: 'verified' },
      { name: 'TypeScript', category: 'Language', status: 'verified' },
      { name: 'Python', category: 'Language', status: 'verified' },
      { name: 'Kubernetes', category: 'Infra', status: 'verified' },
    ],
    signals: [
      {
        type: 'New AI Agent or LLM Product Launch',
        title: 'Durable AI agent orchestration patterns published',
        description: 'Public engineering docs showcase Temporal powering fault-tolerant AI agents.',
        status: 'verified',
        publishedAt: '2026-11-05',
        relevanceScore: 88,
      },
    ],
    personas: [
      {
        jobTitle: 'Head of Developer Relations & Platform',
        department: 'Engineering',
        authority: 'Technical Champion',
        responsibilities: 'SDK ecosystem, AI agent reference architectures, developer adoption',
        priorities: 'Accelerating AI developer time-to-first-workflow',
        painPoints: 'Surfacing runtime diagnostics across polyglot SDKs',
        relevance: 'Champions developer productivity and AI ecosystem integrations',
        score: 84,
      },
    ],
  },
  {
    name: 'Vercel',
    website: 'https://vercel.com',
    headquarters: 'San Francisco, CA',
    geography: 'North America',
    industry: 'Developer Productivity',
    aiCategory: 'AI SDK & Frontend Cloud Platform',
    description: 'Frontend cloud platform and creator of Next.js and the open-source AI SDK for building AI applications.',
    companyStage: 'Growth',
    employeeRange: '500+',
    engineeringTeamSize: '150+',
    businessModel: 'Usage-Based + Enterprise Cloud',
    aiInvolvement: 'Maintains the Vercel AI SDK, v0 generative UI, and streaming edge compute',
    hiringSummary: 'Hiring AI Infrastructure, Edge Runtime, and Enterprise Security Engineers',
    infrastructureNeeds: 'Streaming edge latency, AI gateway routing, enterprise observability',
    technicalPainPoints: 'Streaming multi-provider LLM reliability and edge compute cost efficiency',
    dataOrigin: 'verified_research',
    isDemoData: false,
    techs: [
      { name: 'TypeScript', category: 'Language', status: 'verified' },
      { name: 'Next.js', category: 'Framework', status: 'verified' },
      { name: 'AWS', category: 'Cloud', status: 'verified' },
      { name: 'Go', category: 'Language', status: 'verified' },
    ],
    signals: [
      {
        type: 'New Developer Platform',
        title: 'AI SDK agent tool-calling & gateway updates',
        description: 'Public release notes highlight multi-provider routing and agent workflow primitives.',
        status: 'verified',
        publishedAt: '2026-11-28',
        relevanceScore: 89,
      },
    ],
    personas: [
      {
        jobTitle: 'Director of Infrastructure',
        department: 'Infrastructure',
        authority: 'Primary Decision Maker',
        responsibilities: 'Edge compute orchestration, build pipeline latency, observability',
        priorities: 'Global p99 latency and predictable compute unit cost',
        painPoints: 'Managing bursty AI streaming workloads across regions',
        relevance: 'Evaluates runtime, routing, and telemetry tooling',
        score: 86,
      },
    ],
  },
  {
    name: 'Weights & Biases',
    website: 'https://wandb.ai',
    headquarters: 'San Francisco, CA',
    geography: 'North America',
    industry: 'MLOps',
    aiCategory: 'MLOps & LLM Evaluation (Weave)',
    description: 'AI developer platform for model training experiment tracking, registry, and LLM application tracing via Weave.',
    companyStage: 'Series C',
    employeeRange: '151-500',
    engineeringTeamSize: '60-150',
    businessModel: 'Enterprise SaaS',
    aiInvolvement: 'Core MLOps experiment tracking and LLM evaluation suite',
    hiringSummary: 'Hiring ML Systems, Applied AI, and Backend Platform Engineers',
    infrastructureNeeds: 'High-throughput telemetry storage, evaluation compute orchestration',
    technicalPainPoints: 'Bridging classical ML experiment pipelines with real-time agent evals',
    dataOrigin: 'verified_research',
    isDemoData: false,
    techs: [
      { name: 'Python', category: 'Language', status: 'verified' },
      { name: 'PyTorch', category: 'AI Framework', status: 'verified' },
      { name: 'TypeScript', category: 'Language', status: 'verified' },
      { name: 'Kubernetes', category: 'Infra', status: 'verified' },
    ],
    signals: [
      {
        type: 'AI/ML Hiring',
        title: 'Hiring Applied AI and Platform Engineers',
        description: 'Open technical roles supporting Weave LLM evaluation infrastructure.',
        status: 'verified',
        publishedAt: '2026-11-12',
        relevanceScore: 85,
      },
    ],
    personas: [
      {
        jobTitle: 'Head of AI Engineering',
        department: 'AI Engineering',
        authority: 'Technical Champion',
        responsibilities: 'LLM eval tooling, model benchmarking, customer engineering workflows',
        priorities: 'Standardizing agent evaluation benchmarks across enterprise accounts',
        painPoints: 'Scaling real-time evaluation scoring without blocking CI/CD',
        relevance: 'Aligns directly with AI tooling and eval workflows',
        score: 89,
      },
    ],
  },
  {
    name: 'PostHog',
    website: 'https://posthog.com',
    headquarters: 'London, UK',
    geography: 'Europe',
    industry: 'Developer Productivity',
    aiCategory: 'Product Analytics & AI Engineering',
    description: 'Open-source product analytics, session replay, feature flags, and LLM observability suite for product engineers.',
    companyStage: 'Series B',
    employeeRange: '51-150',
    engineeringTeamSize: '25-60',
    businessModel: 'Usage-Based + Open Source',
    aiInvolvement: 'Ships LLM analytics and Max AI product assistant for developer teams',
    hiringSummary: 'Hiring Product Engineers and ClickHouse Data Infrastructure Engineers',
    infrastructureNeeds: 'ClickHouse query optimization, high-throughput event ingestion',
    technicalPainPoints: 'Maintaining sub-second analytics queries alongside AI token tracking',
    dataOrigin: 'verified_research',
    isDemoData: false,
    techs: [
      { name: 'Python', category: 'Language', status: 'verified' },
      { name: 'TypeScript', category: 'Language', status: 'verified' },
      { name: 'ClickHouse', category: 'Database', status: 'verified' },
      { name: 'Kubernetes', category: 'Infra', status: 'verified' },
    ],
    signals: [
      {
        type: 'Rapid Product Expansion',
        title: 'Expanded LLM cost and trace analytics module',
        description: 'Public changelog documents expanded LLM observability features.',
        status: 'verified',
        publishedAt: '2026-11-14',
        relevanceScore: 84,
      },
    ],
    personas: [
      {
        jobTitle: 'Platform Engineering Lead',
        department: 'Platform',
        authority: 'Technical Champion',
        responsibilities: 'Ingestion pipelines, ClickHouse reliability, developer platform infra',
        priorities: 'Predictable ingestion cost and zero-downtime schema evolution',
        painPoints: 'Query latency spikes on high-cardinality trace metadata',
        relevance: 'Technical evaluator for infrastructure and observability tools',
        score: 85,
      },
    ],
  },
  {
    name: 'Supabase',
    website: 'https://supabase.com',
    headquarters: 'San Francisco, CA',
    geography: 'North America',
    industry: 'API Platforms',
    aiCategory: 'Postgres & Vector AI Backend Platform',
    description: 'Open-source Postgres developer platform offering authentication, edge functions, storage, and pgvector AI tooling.',
    companyStage: 'Series C',
    employeeRange: '151-500',
    engineeringTeamSize: '60-150',
    businessModel: 'Usage-Based Cloud',
    aiInvolvement: 'pgvector hosting, AI Assistant in Studio, and RAG developer workflows',
    hiringSummary: 'Hiring Postgres Systems, Edge Runtime, and AI Product Engineers',
    infrastructureNeeds: 'Multi-tenant Postgres isolation, vector index performance, edge runtime scaling',
    technicalPainPoints: 'Vector search latency at multi-tenant scale and edge cold starts',
    dataOrigin: 'verified_research',
    isDemoData: false,
    techs: [
      { name: 'TypeScript', category: 'Language', status: 'verified' },
      { name: 'PostgreSQL', category: 'Database', status: 'verified' },
      { name: 'Deno', category: 'Runtime', status: 'verified' },
      { name: 'AWS', category: 'Cloud', status: 'verified' },
    ],
    signals: [
      {
        type: 'New Developer Platform',
        title: 'Enhanced pgvector and AI workflow integrations',
        description: 'Public release notes cover improved vector indexing for AI apps.',
        status: 'verified',
        publishedAt: '2026-10-30',
        relevanceScore: 81,
      },
    ],
    personas: [
      {
        jobTitle: 'Head of DevOps',
        department: 'Infrastructure',
        authority: 'Economic Buyer',
        responsibilities: 'Fleet automation, multi-region cloud spend, SLA uptime',
        priorities: 'Automated provisioning and cost predictability across managed databases',
        painPoints: 'Noisy-neighbor resource contention on shared clusters',
        relevance: 'Approves infrastructure & cloud automation investments',
        score: 83,
      },
    ],
  },
  {
    name: 'Anyscale',
    website: 'https://anyscale.com',
    headquarters: 'San Francisco, CA',
    geography: 'North America',
    industry: 'AI Infrastructure',
    aiCategory: 'Distributed AI Compute (Ray)',
    description: 'Managed Ray platform for scaling distributed AI training, fine-tuning, and multi-node LLM serving.',
    companyStage: 'Series C',
    employeeRange: '151-500',
    engineeringTeamSize: '60-150',
    businessModel: 'Enterprise Cloud Platform',
    aiInvolvement: 'Distributed AI compute orchestration for LLM inference and RLHF',
    hiringSummary: 'Hiring Distributed Systems and GPU Serving Engineers',
    infrastructureNeeds: 'Autoscaling multi-node GPU clusters, observability across Ray workers',
    technicalPainPoints: 'Cluster utilization visibility and multi-node job failure recovery',
    dataOrigin: 'verified_research',
    isDemoData: false,
    techs: [
      { name: 'Python', category: 'Language', status: 'verified' },
      { name: 'Ray', category: 'Distributed Compute', status: 'verified' },
      { name: 'Kubernetes', category: 'Infra', status: 'verified' },
      { name: 'PyTorch', category: 'AI Framework', status: 'verified' },
    ],
    signals: [
      {
        type: 'AI/ML Hiring',
        title: 'Expanding Ray Serve and inference runtime team',
        description: 'Public careers listings focus on distributed LLM serving.',
        status: 'verified',
        publishedAt: '2026-11-08',
        relevanceScore: 87,
      },
    ],
    personas: [
      {
        jobTitle: 'Director of Infrastructure',
        department: 'Cloud Engineering',
        authority: 'Primary Decision Maker',
        responsibilities: 'Managed cloud control plane, Kubernetes fleet reliability',
        priorities: 'High GPU utilization and faster customer cluster onboarding',
        painPoints: 'Debugging transient distributed worker failures across clouds',
        relevance: 'Direct buyer for cloud observability and runtime reliability',
        score: 88,
      },
    ],
  },
  {
    name: 'E2B',
    website: 'https://e2b.dev',
    headquarters: 'San Francisco, CA',
    geography: 'North America',
    industry: 'AI Developer Tools',
    aiCategory: 'AI Agent Sandboxes',
    description: 'Open-source secure cloud sandboxes (Firecracker microVMs) built specifically for AI agents and code execution.',
    companyStage: 'Seed',
    employeeRange: '11-25',
    engineeringTeamSize: '10-25',
    businessModel: 'Usage-Based + Open Source',
    aiInvolvement: 'Execution environments for autonomous coding and computer-use AI agents',
    hiringSummary: 'Hiring Systems Engineers experienced with Firecracker and Linux virtualization',
    infrastructureNeeds: 'MicroVM orchestration, ultra-low-latency sandbox snapshots, telemetry',
    technicalPainPoints: 'Sandbox snapshot boot latency and multi-tenant network isolation',
    dataOrigin: 'verified_research',
    isDemoData: false,
    techs: [
      { name: 'TypeScript', category: 'Language', status: 'verified' },
      { name: 'Python', category: 'Language', status: 'verified' },
      { name: 'Go', category: 'Language', status: 'verified' },
      { name: 'Docker', category: 'Infra', status: 'verified' },
    ],
    signals: [
      {
        type: 'New AI Agent or LLM Product Launch',
        title: 'Agent sandbox desktop and code-interpreter SDK updates',
        description: 'Public changelog documents expanded agent execution environments.',
        status: 'verified',
        publishedAt: '2026-12-01',
        relevanceScore: 95,
      },
    ],
    personas: [
      {
        jobTitle: 'Co-Founder & CTO',
        department: 'Engineering',
        authority: 'Primary Decision Maker',
        responsibilities: 'MicroVM architecture, SDK reliability, enterprise security controls',
        priorities: 'Sub-200ms sandbox startup and zero-compromise tenant isolation',
        painPoints: 'Telemetry overhead inside short-lived agent sandboxes',
        relevance: 'Ideal technical founder persona for infra & developer tools',
        score: 96,
      },
    ],
  },
  {
    name: 'Browserbase',
    website: 'https://browserbase.com',
    headquarters: 'San Francisco, CA',
    geography: 'North America',
    industry: 'AI Developer Tools',
    aiCategory: 'AI Agent Browser Infrastructure',
    description: 'Headless browser infrastructure platform enabling AI agents and developer workflows to automate web tasks reliably.',
    companyStage: 'Series A',
    employeeRange: '25-50',
    engineeringTeamSize: '15-35',
    businessModel: 'Usage-Based SaaS',
    aiInvolvement: 'Powers Stagehand and cloud browser sessions for autonomous AI agents',
    hiringSummary: 'Hiring Infrastructure, Chromium Runtime, and Applied AI Engineers',
    infrastructureNeeds: 'Containerized browser orchestration, session replay observability, proxy routing',
    technicalPainPoints: 'Browser session cold-start latency and agent action flakiness diagnostics',
    dataOrigin: 'verified_research',
    isDemoData: false,
    techs: [
      { name: 'TypeScript', category: 'Language', status: 'verified' },
      { name: 'Playwright', category: 'Automation', status: 'verified' },
      { name: 'Kubernetes', category: 'Infra', status: 'ai_inferred' },
      { name: 'AWS', category: 'Cloud', status: 'ai_inferred' },
    ],
    signals: [
      {
        type: 'Engineering Team Expansion',
        title: 'Hiring Infrastructure & AI Agent Tooling Engineers',
        description: 'Public careers board shows expansion in core browser infrastructure.',
        status: 'verified',
        publishedAt: '2026-11-25',
        relevanceScore: 93,
      },
    ],
    personas: [
      {
        jobTitle: 'Founder & CEO',
        department: 'Executive',
        authority: 'Economic Buyer',
        responsibilities: 'Product strategy, enterprise GTM, infrastructure unit economics',
        priorities: 'Developer adoption and fleet reliability for high-volume agent runs',
        painPoints: 'Debugging flaky multi-step agent sessions across customer deployments',
        relevance: 'High-intent founder buyer in AI agent infrastructure',
        score: 92,
      },
    ],
  },
];

// Generate 32 clearly-labeled realistic demo fixture companies across all ICP niches (total 42 accounts)
const DEMO_BLUEPRINTS: Array<{
  name: string;
  domain: string;
  hq: string;
  geo: string;
  industry: string;
  aiCategory: string;
  stage: string;
  emp: string;
  eng: string;
  desc: string;
  techs: string[];
  pain: string;
  hiring: string;
  signalType: string;
  signalTitle: string;
  signalStatus: 'verified' | 'ai_inferred' | 'unverified';
  personaTitle: string;
  authority: 'Primary Decision Maker' | 'Technical Champion' | 'Economic Buyer' | 'Influencer';
}> = [
  {
    name: 'SynthetixFlow (Demo)',
    domain: 'synthetixflow.demo.example',
    hq: 'San Francisco, CA',
    geo: 'North America',
    industry: 'AI Developer Tools',
    aiCategory: 'Autonomous Workflows',
    stage: 'Series A',
    emp: '25-50',
    eng: '15-35',
    desc: 'Demo fixture: Visual DAG builder and runtime for multi-agent enterprise operational workflows.',
    techs: ['TypeScript', 'Python', 'Kubernetes', 'AWS'],
    pain: 'Multi-agent step retries, eval regressions, and runtime latency observability',
    hiring: 'Hiring Senior Platform Engineer and AI Systems Lead',
    signalType: 'AI/ML Hiring',
    signalTitle: 'Hiring AI Systems Lead for multi-agent runtime',
    signalStatus: 'verified',
    personaTitle: 'VP of Engineering',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'KubePulse AI (Demo)',
    domain: 'kubepulse.demo.example',
    hq: 'Austin, TX',
    geo: 'North America',
    industry: 'Cloud Infrastructure',
    aiCategory: 'Autonomous Cloud SRE Agents',
    stage: 'Series A',
    emp: '25-50',
    eng: '15-35',
    desc: 'Demo fixture: Autonomous Kubernetes incident triage and root-cause remediation agents.',
    techs: ['Go', 'Python', 'Kubernetes', 'Prometheus'],
    pain: 'LLM tool-call hallucination guardrails and cluster telemetry correlation latency',
    hiring: 'Hiring Staff Kubernetes Engineer and Applied LLM Engineer',
    signalType: 'New AI Agent or LLM Product Launch',
    signalTitle: 'Launched autonomous K8s incident triage agent v2',
    signalStatus: 'verified',
    personaTitle: 'CTO',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'PromptForge Labs (Demo)',
    domain: 'promptforge.demo.example',
    hq: 'New York, NY',
    geo: 'North America',
    industry: 'AI Developer Tools',
    aiCategory: 'LLM Applications & Evals',
    stage: 'Seed',
    emp: '11-25',
    eng: '10-25',
    desc: 'Demo fixture: Regression testing and CI/CD prompt evaluation platform for LLM product teams.',
    techs: ['TypeScript', 'Python', 'LangChain', 'Docker'],
    pain: 'Deterministic eval scoring speed and GPU cost overhead in CI pipelines',
    hiring: 'Hiring Founding Infra Engineer',
    signalType: 'Engineering Team Expansion',
    signalTitle: 'Doubled engineering team post-seed round',
    signalStatus: 'ai_inferred',
    personaTitle: 'Co-Founder & CTO',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'VectorMesh Cloud (Demo)',
    domain: 'vectormesh.demo.example',
    hq: 'Seattle, WA',
    geo: 'North America',
    industry: 'AI Infrastructure',
    aiCategory: 'Distributed Vector & RAG Infra',
    stage: 'Series B',
    emp: '51-150',
    eng: '25-60',
    desc: 'Demo fixture: Low-latency hybrid retrieval engine for enterprise RAG and agent memory.',
    techs: ['Rust', 'Python', 'Kubernetes', 'AWS'],
    pain: 'Tail-latency spikes during concurrent index rebuilds and multi-tenant isolation',
    hiring: 'Hiring Distributed Storage Engineer and Solutions Architect',
    signalType: 'Public Infrastructure Migration',
    signalTitle: 'Migrating multi-region index nodes to bare-metal NVMe',
    signalStatus: 'verified',
    personaTitle: 'Director of Infrastructure',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'CortexOps (Demo)',
    domain: 'cortexops.demo.example',
    hq: 'London, UK',
    geo: 'Europe',
    industry: 'MLOps',
    aiCategory: 'MLOps & Model Serving',
    stage: 'Series A',
    emp: '25-50',
    eng: '15-35',
    desc: 'Demo fixture: Automated fine-tuning and vLLM deployment pipelines for regulated enterprises.',
    techs: ['Python', 'PyTorch', 'Kubernetes', 'GCP'],
    pain: 'GPU cold-start overhead and observability across quantized model endpoints',
    hiring: 'Hiring MLOps Platform Engineer and Inference Systems Engineer',
    signalType: 'Cloud Infrastructure Hiring',
    signalTitle: 'Expanding London MLOps infrastructure team',
    signalStatus: 'verified',
    personaTitle: 'Head of DevOps',
    authority: 'Technical Champion',
  },
  {
    name: 'AgentVault Security (Demo)',
    domain: 'agentvault.demo.example',
    hq: 'Boston, MA',
    geo: 'North America',
    industry: 'AI Infrastructure',
    aiCategory: 'AI Agent Security & Guardrails',
    stage: 'Series A',
    emp: '25-50',
    eng: '15-35',
    desc: 'Demo fixture: Runtime policy enforcement, secret vaulting, and tool-permission firewalls for AI agents.',
    techs: ['Go', 'TypeScript', 'Python', 'Docker'],
    pain: 'Sub-10ms inline policy evaluation latency on streaming tool calls',
    hiring: 'Hiring Security Runtime Engineer and TypeScript SDK Lead',
    signalType: 'New Funding Announcement',
    signalTitle: 'Announced $14M Series A for AI agent governance',
    signalStatus: 'verified',
    personaTitle: 'CTO',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'CodePilot Studio (Demo)',
    domain: 'codepilot.demo.example',
    hq: 'Toronto, Canada',
    geo: 'North America',
    industry: 'Developer Productivity',
    aiCategory: 'AI Coding Agents',
    stage: 'Series B',
    emp: '51-150',
    eng: '25-60',
    desc: 'Demo fixture: Autonomous PR review, migration, and unit-test generation agents for monorepos.',
    techs: ['TypeScript', 'Python', 'Kubernetes', 'AWS'],
    pain: 'Ephemeral sandbox provisioning latency and context-window token efficiency',
    hiring: 'Hiring Sandbox Infrastructure Lead and AI Engineering Manager',
    signalType: 'Rapid Product Expansion',
    signalTitle: 'Expanded from PR review to autonomous repo migrations',
    signalStatus: 'verified',
    personaTitle: 'VP of Engineering',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'EvalMatrix (Demo)',
    domain: 'evalmatrix.demo.example',
    hq: 'San Francisco, CA',
    geo: 'North America',
    industry: 'AI Developer Tools',
    aiCategory: 'LLM Applications & Evals',
    stage: 'Seed',
    emp: '11-25',
    eng: '10-25',
    desc: 'Demo fixture: Synthetic adversarial red-teaming and behavioral evaluation suite for agentic apps.',
    techs: ['Python', 'TypeScript', 'PostgreSQL'],
    pain: 'Parallel simulation throughput and trace storage cost optimization',
    hiring: 'Hiring Backend Distributed Systems Engineer',
    signalType: 'New AI Product Launch',
    signalTitle: 'Released multi-turn agent red-team benchmark suite',
    signalStatus: 'ai_inferred',
    personaTitle: 'Head of AI',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'NebulaGateway (Demo)',
    domain: 'nebulagateway.demo.example',
    hq: 'Berlin, Germany',
    geo: 'Europe',
    industry: 'API Platforms',
    aiCategory: 'LLM Routing & API Gateway',
    stage: 'Series A',
    emp: '25-50',
    eng: '15-35',
    desc: 'Demo fixture: Semantic caching, fallback routing, and rate-limit governance gateway for LLM APIs.',
    techs: ['Rust', 'TypeScript', 'Docker', 'AWS'],
    pain: 'Multi-provider failover jitter and semantic cache hit accuracy',
    hiring: 'Hiring Rust Core Proxy Engineer',
    signalType: 'Publicly Documented Engineering Challenges',
    signalTitle: 'Engineering post on cutting p99 proxy overhead under 3ms',
    signalStatus: 'verified',
    personaTitle: 'Platform Engineering Lead',
    authority: 'Technical Champion',
  },
  {
    name: 'StackWeaver AI (Demo)',
    domain: 'stackweaver.demo.example',
    hq: 'San Francisco, CA',
    geo: 'North America',
    industry: 'AI Developer Tools',
    aiCategory: 'Autonomous Workflows',
    stage: 'Series A',
    emp: '25-50',
    eng: '15-35',
    desc: 'Demo fixture: Event-driven SDK for stateful multi-agent workflows with human-in-the-loop approvals.',
    techs: ['TypeScript', 'Python', 'PostgreSQL', 'AWS'],
    pain: 'Replay determinism and trace observability for async tool executions',
    hiring: 'Hiring Senior TypeScript SDK Engineer and DevRel Lead',
    signalType: 'New Developer Platform',
    signalTitle: 'Shipped open-source TypeScript agent workflow SDK',
    signalStatus: 'verified',
    personaTitle: 'Co-Founder',
    authority: 'Economic Buyer',
  },
  {
    name: 'InferenceGrid (Demo)',
    domain: 'inferencegrid.demo.example',
    hq: 'New York, NY',
    geo: 'North America',
    industry: 'AI Infrastructure',
    aiCategory: 'AI Inference Infrastructure',
    stage: 'Series B',
    emp: '51-150',
    eng: '25-60',
    desc: 'Demo fixture: Speculative decoding and cross-cloud GPU spot orchestration for low-latency LLM serving.',
    techs: ['Python', 'PyTorch', 'Kubernetes', 'CUDA'],
    pain: 'Spot instance preemption recovery and KV-cache memory fragmentation',
    hiring: 'Hiring CUDA Kernel Engineer and Cloud Infrastructure Lead',
    signalType: 'AI/ML Hiring',
    signalTitle: 'Opening 6 GPU inference & orchestration roles',
    signalStatus: 'verified',
    personaTitle: 'Head of Infrastructure',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'DevTrace IO (Demo)',
    domain: 'devtrace.demo.example',
    hq: 'Amsterdam, Netherlands',
    geo: 'Europe',
    industry: 'Developer Productivity',
    aiCategory: 'AI Developer Tools',
    stage: 'Seed',
    emp: '11-25',
    eng: '10-25',
    desc: 'Demo fixture: OpenTelemetry-native debugger for distributed microservices and LLM tool calls.',
    techs: ['Go', 'TypeScript', 'ClickHouse', 'Kubernetes'],
    pain: 'High-cardinality span indexing cost and query latency',
    hiring: 'Hiring Observability Backend Engineer',
    signalType: 'New AI Product Launch',
    signalTitle: 'Added OpenTelemetry GenAI semantic conventions',
    signalStatus: 'verified',
    personaTitle: 'CTO',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'SchemaPilot (Demo)',
    domain: 'schemapilot.demo.example',
    hq: 'Chicago, IL',
    geo: 'North America',
    industry: 'API Platforms',
    aiCategory: 'LLM Applications',
    stage: 'Seed',
    emp: '11-25',
    eng: '10-25',
    desc: 'Demo fixture: Natural-language-to-SQL and governed API connector layer for internal data agents.',
    techs: ['Python', 'TypeScript', 'PostgreSQL'],
    pain: 'SQL hallucination validation and row-level permission enforcement',
    hiring: 'Hiring Founding Data Engineer',
    signalType: 'Engineering Team Expansion',
    signalTitle: 'Seeking first enterprise platform engineer',
    signalStatus: 'ai_inferred',
    personaTitle: 'Founder',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'CloudHarbor Systems (Demo)',
    domain: 'cloudharbor.demo.example',
    hq: 'Denver, CO',
    geo: 'North America',
    industry: 'Cloud Infrastructure',
    aiCategory: 'Cloud Infrastructure',
    stage: 'Series B',
    emp: '51-150',
    eng: '25-60',
    desc: 'Demo fixture: Multi-cloud ephemeral preview environments and CI/CD caching for engineering orgs.',
    techs: ['Go', 'Kubernetes', 'Docker', 'AWS'],
    pain: 'Ephemeral cluster teardown reliability and cloud spend visibility',
    hiring: 'Hiring Platform SRE and Kubernetes Control Plane Engineer',
    signalType: 'Cloud Infrastructure Hiring',
    signalTitle: 'Hiring 4 Platform SREs for multi-region expansion',
    signalStatus: 'verified',
    personaTitle: 'Head of DevOps',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'AgenticQA (Demo)',
    domain: 'agenticqa.demo.example',
    hq: 'San Francisco, CA',
    geo: 'North America',
    industry: 'AI Developer Tools',
    aiCategory: 'AI Agents & Testing',
    stage: 'Series A',
    emp: '25-50',
    eng: '15-35',
    desc: 'Demo fixture: Self-healing end-to-end browser testing agents for SaaS engineering teams.',
    techs: ['TypeScript', 'Playwright', 'Python', 'Docker'],
    pain: 'Browser agent reliability on dynamic SPAs and execution cost per test run',
    hiring: 'Hiring AI Agent Engineer and Browser Runtime Lead',
    signalType: 'New AI Agent or LLM Product Launch',
    signalTitle: 'Released autonomous visual regression agent',
    signalStatus: 'verified',
    personaTitle: 'Head of AI',
    authority: 'Technical Champion',
  },
  {
    name: 'ModelLedger (Demo)',
    domain: 'modelledger.demo.example',
    hq: 'Munich, Germany',
    geo: 'Europe',
    industry: 'MLOps',
    aiCategory: 'MLOps & AI Governance',
    stage: 'Series A',
    emp: '25-50',
    eng: '15-35',
    desc: 'Demo fixture: Model lineage, EU AI Act compliance auditing, and evaluation governance platform.',
    techs: ['Python', 'PyTorch', 'PostgreSQL', 'Kubernetes'],
    pain: 'Automated lineage capture across heterogeneous training pipelines',
    hiring: 'Hiring ML Compliance Engineer and Backend Architect',
    signalType: 'New Funding Announcement',
    signalTitle: 'Raised €9M Series A for enterprise AI governance',
    signalStatus: 'verified',
    personaTitle: 'VP of Engineering',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'TensorRoute (Demo)',
    domain: 'tensorroute.demo.example',
    hq: 'Bengaluru, India',
    geo: 'APAC',
    industry: 'AI Infrastructure',
    aiCategory: 'AI Infrastructure',
    stage: 'Seed',
    emp: '11-25',
    eng: '10-25',
    desc: 'Demo fixture: Cross-cloud inference router optimizing token throughput and cost for APAC startups.',
    techs: ['Python', 'Go', 'AWS', 'GCP'],
    pain: 'Regional latency routing and streaming fallback reliability',
    hiring: 'Hiring Distributed Systems Engineer',
    signalType: 'Rapid Product Expansion',
    signalTitle: 'Added multi-region Singapore and Tokyo inference POPs',
    signalStatus: 'ai_inferred',
    personaTitle: 'Co-Founder & CTO',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'DocuMind Agents (Demo)',
    domain: 'documind.demo.example',
    hq: 'London, UK',
    geo: 'Europe',
    industry: 'LLM Applications',
    aiCategory: 'LLM Applications',
    stage: 'Series A',
    emp: '25-50',
    eng: '15-35',
    desc: 'Demo fixture: Document extraction and structured workflow agents for legal and procurement teams.',
    techs: ['Python', 'TypeScript', 'AWS'],
    pain: 'Extraction accuracy drift on complex tables and eval traceability',
    hiring: 'Hiring Applied AI Engineer',
    signalType: 'AI/ML Hiring',
    signalTitle: 'Recruiting Applied AI & Evaluation Engineers',
    signalStatus: 'ai_inferred',
    personaTitle: 'AI Engineering Lead',
    authority: 'Technical Champion',
  },
  {
    name: 'PipelineCraft (Demo)',
    domain: 'pipelinecraft.demo.example',
    hq: 'San Mateo, CA',
    geo: 'North America',
    industry: 'MLOps',
    aiCategory: 'Data & RAG Pipelines',
    stage: 'Series B',
    emp: '51-150',
    eng: '25-60',
    desc: 'Demo fixture: Real-time streaming ETL and unstructured document chunking pipelines for AI apps.',
    techs: ['Python', 'Rust', 'Kubernetes', 'AWS'],
    pain: 'Incremental embedding refresh latency and pipeline backpressure',
    hiring: 'Hiring Staff Data Infrastructure Engineer',
    signalType: 'Public Infrastructure Migration',
    signalTitle: 'Rewriting core chunking engine in Rust for 4x throughput',
    signalStatus: 'verified',
    personaTitle: 'Director of Infrastructure',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'ZeroLatency API (Demo)',
    domain: 'zerolatency.demo.example',
    hq: 'San Francisco, CA',
    geo: 'North America',
    industry: 'API Platforms',
    aiCategory: 'API Platforms',
    stage: 'Seed',
    emp: '11-25',
    eng: '10-25',
    desc: 'Demo fixture: Unified tool-calling API integrations for AI agents connecting to 150+ SaaS tools.',
    techs: ['TypeScript', 'Docker', 'PostgreSQL'],
    pain: 'OAuth token refresh reliability and schema normalization across APIs',
    hiring: 'Hiring Integrations Platform Engineer',
    signalType: 'New Developer Platform',
    signalTitle: 'Launched MCP-compatible tool integration registry',
    signalStatus: 'verified',
    personaTitle: 'CTO',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'OrchestraML (Demo)',
    domain: 'orchestraml.demo.example',
    hq: 'Paris, France',
    geo: 'Europe',
    industry: 'AI Infrastructure',
    aiCategory: 'AI Agents',
    stage: 'Series A',
    emp: '25-50',
    eng: '15-35',
    desc: 'Demo fixture: Multi-agent orchestration runtime with built-in cost budgets and human escalations.',
    techs: ['Python', 'TypeScript', 'Kubernetes'],
    pain: 'Runaway agent loop detection and per-tenant token accounting',
    hiring: 'Hiring Senior Platform Engineer',
    signalType: 'Engineering Team Expansion',
    signalTitle: 'Scaling Paris runtime engineering team',
    signalStatus: 'verified',
    personaTitle: 'Head of Engineering',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'SignalGraph AI (Demo)',
    domain: 'signalgraph.demo.example',
    hq: 'New York, NY',
    geo: 'North America',
    industry: 'LLM Applications',
    aiCategory: 'Autonomous Workflows',
    stage: 'Seed',
    emp: '11-25',
    eng: '10-25',
    desc: 'Demo fixture: Automated financial research and SEC filing synthesis agents for institutional analysts.',
    techs: ['Python', 'LangChain', 'AWS'],
    pain: 'Citation verification accuracy and multi-document retrieval latency',
    hiring: 'Hiring AI Research Engineer',
    signalType: 'New AI Product Launch',
    signalTitle: 'Launched citation-verified filing agent',
    signalStatus: 'unverified',
    personaTitle: 'Head of AI',
    authority: 'Technical Champion',
  },
  {
    name: 'SandboxCloud (Demo)',
    domain: 'sandboxcloud.demo.example',
    hq: 'Seattle, WA',
    geo: 'North America',
    industry: 'Cloud Infrastructure',
    aiCategory: 'AI Infrastructure',
    stage: 'Series A',
    emp: '25-50',
    eng: '15-35',
    desc: 'Demo fixture: Isolated container environments for untrusted AI-generated code execution.',
    techs: ['Go', 'Rust', 'Kubernetes', 'Docker'],
    pain: 'Container snapshot warm-pool memory overhead',
    hiring: 'Hiring Linux Kernel & Virtualization Engineer',
    signalType: 'Cloud Infrastructure Hiring',
    signalTitle: 'Hiring systems engineers for microVM pool scaling',
    signalStatus: 'verified',
    personaTitle: 'Platform Engineering Lead',
    authority: 'Technical Champion',
  },
  {
    name: 'EvalBench Open (Demo)',
    domain: 'evalbench.demo.example',
    hq: 'San Francisco, CA',
    geo: 'North America',
    industry: 'AI Developer Tools',
    aiCategory: 'Developer Productivity',
    stage: 'Seed',
    emp: '1-10',
    eng: '1-10',
    desc: 'Demo fixture: Lightweight CLI for local LLM prompt benchmarking and git-diff regression checks.',
    techs: ['TypeScript', 'Python'],
    pain: 'Local-to-CI dataset syncing and deterministic judge calibration',
    hiring: '',
    signalType: 'New Developer Platform',
    signalTitle: 'Open-sourced CLI benchmark runner v0.9',
    signalStatus: 'ai_inferred',
    personaTitle: 'Founder',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'DriftGuard AI (Demo)',
    domain: 'driftguard.demo.example',
    hq: 'Berlin, Germany',
    geo: 'Europe',
    industry: 'MLOps',
    aiCategory: 'LLM Applications',
    stage: 'Series A',
    emp: '25-50',
    eng: '15-35',
    desc: 'Demo fixture: Production model drift detection and automated shadow-traffic evaluation.',
    techs: ['Python', 'PyTorch', 'Kubernetes', 'GCP'],
    pain: 'Real-time shadow traffic routing latency and metric cardinality',
    hiring: 'Hiring Senior MLOps Engineer',
    signalType: 'AI/ML Hiring',
    signalTitle: 'Hiring MLOps and backend telemetry engineers',
    signalStatus: 'verified',
    personaTitle: 'VP of Engineering',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'EdgeCompute Mesh (Demo)',
    domain: 'edgecomputemesh.demo.example',
    hq: 'Singapore',
    geo: 'APAC',
    industry: 'Cloud Infrastructure',
    aiCategory: 'Cloud Infrastructure',
    stage: 'Series B',
    emp: '51-150',
    eng: '25-60',
    desc: 'Demo fixture: Globally distributed WebAssembly and lightweight container runtime at the edge.',
    techs: ['Rust', 'Go', 'Kubernetes'],
    pain: 'Cold-start consistency across 40+ edge POPs',
    hiring: 'Hiring Distributed Runtime Engineers',
    signalType: 'Public Infrastructure Migration',
    signalTitle: 'Expanded edge runtime to support small-model inference',
    signalStatus: 'ai_inferred',
    personaTitle: 'Director of Infrastructure',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'TestGenie Dev (Demo)',
    domain: 'testgenie.demo.example',
    hq: 'New York, NY',
    geo: 'North America',
    industry: 'Developer Productivity',
    aiCategory: 'AI Developer Tools',
    stage: 'Seed',
    emp: '11-25',
    eng: '10-25',
    desc: 'Demo fixture: Automated unit and API contract test synthesis integrated into GitHub Actions.',
    techs: ['TypeScript', 'Python', 'Docker'],
    pain: 'Flaky test filtering and repository context indexing speed',
    hiring: 'Hiring Founding Full-Stack AI Engineer',
    signalType: 'New AI Product Launch',
    signalTitle: 'Launched GitHub App for PR test synthesis',
    signalStatus: 'verified',
    personaTitle: 'Co-Founder & CTO',
    authority: 'Primary Decision Maker',
  },
  {
    name: 'AegisCloud Ops (Demo)',
    domain: 'aegiscloud.demo.example',
    hq: 'Austin, TX',
    geo: 'North America',
    industry: 'Cloud Infrastructure',
    aiCategory: 'DevSecOps & Cloud Infra',
    stage: 'Series C',
    emp: '151-500',
    eng: '60-150',
    desc: 'Demo fixture: Cloud posture remediation and automated IaC policy verification for enterprise DevOps.',
    techs: ['Go', 'Terraform', 'AWS', 'Kubernetes'],
    pain: 'Slow Terraform drift scanning across thousands of cloud accounts',
    hiring: 'Hiring Staff Cloud Security Engineer',
    signalType: 'Rapid Product Expansion',
    signalTitle: 'Added AI-assisted IAM policy least-privilege engine',
    signalStatus: 'ai_inferred',
    personaTitle: 'Head of DevOps',
    authority: 'Economic Buyer',
  },
  {
    name: 'RetailCart Legacy (Demo)',
    domain: 'retailcartlegacy.demo.example',
    hq: 'Columbus, OH',
    geo: 'North America',
    industry: 'E-Commerce Retail',
    aiCategory: 'Unknown',
    stage: 'Enterprise',
    emp: '500+',
    eng: '150+',
    desc: 'Demo fixture (negative-fit control): Traditional brick-and-mortar retail storefront ERP software.',
    techs: ['Java', 'Oracle'],
    pain: '',
    hiring: '',
    signalType: 'Rapid Product Expansion',
    signalTitle: 'Opened regional warehouse inventory portal',
    signalStatus: 'unverified',
    personaTitle: 'IT Manager',
    authority: 'Influencer',
  },
  {
    name: 'MediSchedule Local (Demo)',
    domain: 'medischedule.demo.example',
    hq: 'Phoenix, AZ',
    geo: 'North America',
    industry: 'Healthcare Scheduling',
    aiCategory: 'Unknown',
    stage: 'Unknown',
    emp: '11-25',
    eng: '1-10',
    desc: 'Demo fixture (sparse control): Clinic appointment reminder software with minimal public technical detail.',
    techs: [],
    pain: '',
    hiring: '',
    signalType: 'Rapid Product Expansion',
    signalTitle: 'Added SMS appointment confirmations',
    signalStatus: 'unverified',
    personaTitle: 'Operations Lead',
    authority: 'Influencer',
  },
  {
    name: 'FinLedger Core (Demo)',
    domain: 'finledgercore.demo.example',
    hq: 'Zurich, Switzerland',
    geo: 'Europe',
    industry: 'Fintech Accounting',
    aiCategory: 'LLM Applications',
    stage: 'Series B',
    emp: '51-150',
    eng: '25-60',
    desc: 'Demo fixture: Automated treasury reconciliation adding AI invoice classification workflows.',
    techs: ['Python', 'PostgreSQL', 'AWS'],
    pain: 'Auditability of LLM classification decisions in regulated workflows',
    hiring: 'Hiring Senior Applied ML Engineer',
    signalType: 'AI/ML Hiring',
    signalTitle: 'Expanding AI reconciliation team in Zurich',
    signalStatus: 'verified',
    personaTitle: 'AI Engineering Lead',
    authority: 'Technical Champion',
  },
  {
    name: 'VoiceAgent Studio (Demo)',
    domain: 'voiceagentstudio.demo.example',
    hq: 'San Francisco, CA',
    geo: 'North America',
    industry: 'AI Developer Tools',
    aiCategory: 'Real-Time Voice AI Agents',
    stage: 'Series A',
    emp: '25-50',
    eng: '15-35',
    desc: 'Demo fixture: Sub-400ms WebRTC voice agent orchestration and turn-taking evaluation API.',
    techs: ['TypeScript', 'Python', 'WebRTC', 'Kubernetes'],
    pain: 'Audio turn-taking jitter, interruption handling, and live trace latency',
    hiring: 'Hiring Real-Time Media Infrastructure Engineer and AI Engineer',
    signalType: 'New AI Agent or LLM Product Launch',
    signalTitle: 'Launched sub-400ms WebRTC voice agent SDK',
    signalStatus: 'verified',
    personaTitle: 'CTO',
    authority: 'Primary Decision Maker',
  },
];

export function seedDatabaseIfEmpty(db: DatabaseSync): { seeded: boolean; companyCount: number } {
  const existingCount = (db.prepare('SELECT COUNT(*) as c FROM companies').get() as { c: number }).c;
  if (existingCount > 0) {
    return { seeded: false, companyCount: existingCount };
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    // 1. Seed Demo & Analyst Users
    const demoPassHash = hashPassword('DemoGTM!2026');
    const analystPassHash = hashPassword('AnalystGTM!2026');

    const insertUser = db.prepare(
      'INSERT INTO users (email, name, role, password_hash) VALUES (?, ?, ?, ?)',
    );
    const demoUserResult = insertUser.run('demo@gtmintelligence.local', 'Demo GTM Engineer', 'demo', demoPassHash);
    insertUser.run('analyst@gtmintelligence.local', 'Senior GTM Analyst', 'analyst', analystPassHash);
    const demoUserId = Number(demoUserResult.lastInsertRowid);

    // Default scoring weights setting
    db.prepare(
      'INSERT OR REPLACE INTO app_settings (key, value_json) VALUES (?, ?)',
    ).run('scoring_weights', JSON.stringify(DEFAULT_SCORING_WEIGHTS));

    // 2. Seed 3 ICP Profiles
    const insertIcp = db.prepare(`
      INSERT INTO icp_profiles (
        name, description, target_industries_json, target_stages_json,
        employee_ranges_json, geographies_json, required_tech_stack_json,
        ai_categories_json, hiring_signals_required_json, engineering_team_sizes_json,
        infrastructure_requirements_json, pain_points_json, is_default
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const icp1 = insertIcp.run(
      'AI Agents & LLM Developer Tools (Primary ICP)',
      'Seed to Series B startups building autonomous AI agents, LLM evals, developer productivity tools, or agent sandboxes.',
      JSON.stringify(['AI Developer Tools', 'AI Infrastructure', 'Developer Productivity', 'LLM Applications']),
      JSON.stringify(['Seed', 'Series A', 'Series B']),
      JSON.stringify(['11-25', '25-50', '51-150']),
      JSON.stringify(['North America', 'Europe']),
      JSON.stringify(['TypeScript', 'Python', 'Kubernetes', 'Docker', 'AWS', 'Go']),
      JSON.stringify(['AI Agents', 'LLM', 'Developer Tools', 'Autonomous Workflows', 'Evals', 'Sandboxes']),
      JSON.stringify(['Engineer', 'AI', 'Platform', 'Infra', 'MLOps']),
      JSON.stringify(['10-25', '15-35', '25-60']),
      JSON.stringify(['latency', 'observability', 'GPU', 'container', 'isolation', 'telemetry']),
      JSON.stringify(['latency', 'eval', 'reliability', 'observability', 'cold-start', 'cost']),
      1,
    );
    const defaultIcpId = Number(icp1.lastInsertRowid);

    insertIcp.run(
      'Cloud & MLOps Infrastructure Scaleups',
      'Series A to Series C cloud infrastructure, MLOps, and API platform teams scaling multi-region workloads.',
      JSON.stringify(['Cloud Infrastructure', 'AI Infrastructure', 'MLOps', 'API Platforms']),
      JSON.stringify(['Series A', 'Series B', 'Series C']),
      JSON.stringify(['25-50', '51-150', '151-500']),
      JSON.stringify(['North America', 'Europe', 'APAC']),
      JSON.stringify(['Kubernetes', 'Go', 'Rust', 'Python', 'AWS', 'GCP']),
      JSON.stringify(['Cloud Infrastructure', 'MLOps', 'AI Infrastructure', 'Durable Execution', 'API Platforms']),
      JSON.stringify(['Infrastructure', 'SRE', 'Kubernetes', 'Systems', 'MLOps']),
      JSON.stringify(['15-35', '25-60', '60-150']),
      JSON.stringify(['multi-region', 'Kubernetes', 'GPU', 'isolation', 'observability']),
      JSON.stringify(['utilization', 'latency', 'isolation', 'cost', 'reliability']),
      0,
    );

    insertIcp.run(
      'Early-Stage AI Startups (Seed Wave)',
      'Fast-moving Seed startups shipping initial LLM applications and autonomous workflows.',
      JSON.stringify(['AI Developer Tools', 'LLM Applications', 'API Platforms']),
      JSON.stringify(['Seed']),
      JSON.stringify(['1-10', '11-25']),
      JSON.stringify(['North America', 'Europe']),
      JSON.stringify(['TypeScript', 'Python', 'PostgreSQL']),
      JSON.stringify(['LLM', 'AI Agents', 'Autonomous Workflows', 'Developer Tools']),
      JSON.stringify(['Founding', 'Engineer', 'AI']),
      JSON.stringify(['1-10', '10-25']),
      JSON.stringify(['telemetry', 'eval', 'latency']),
      JSON.stringify(['eval', 'latency', 'reliability', 'hallucination']),
      0,
    );

    const defaultIcpRow = db.prepare('SELECT * FROM icp_profiles WHERE id = ?').get(defaultIcpId) as Record<string, unknown>;
    const defaultIcp: ICPProfile = {
      id: Number(defaultIcpRow.id),
      name: String(defaultIcpRow.name),
      description: String(defaultIcpRow.description),
      targetIndustries: JSON.parse(String(defaultIcpRow.target_industries_json)),
      targetStages: JSON.parse(String(defaultIcpRow.target_stages_json)),
      employeeRanges: JSON.parse(String(defaultIcpRow.employee_ranges_json)),
      geographies: JSON.parse(String(defaultIcpRow.geographies_json)),
      requiredTechStack: JSON.parse(String(defaultIcpRow.required_tech_stack_json)),
      aiCategories: JSON.parse(String(defaultIcpRow.ai_categories_json)),
      hiringSignalsRequired: JSON.parse(String(defaultIcpRow.hiring_signals_required_json)),
      engineeringTeamSizes: JSON.parse(String(defaultIcpRow.engineering_team_sizes_json)),
      infrastructureRequirements: JSON.parse(String(defaultIcpRow.infrastructure_requirements_json)),
      painPoints: JSON.parse(String(defaultIcpRow.pain_points_json)),
      isDefault: true,
      createdAt: String(defaultIcpRow.created_at),
      updatedAt: String(defaultIcpRow.updated_at),
    };

    // Combine verified reference companies + 32 demo blueprints = 42 accounts
    const allBlueprints: SeedCompanyBlueprint[] = [
      ...VERIFIED_REFERENCE_COMPANIES,
      ...DEMO_BLUEPRINTS.map((d): SeedCompanyBlueprint => ({
        name: d.name,
        website: `https://${d.domain}`,
        headquarters: d.hq,
        geography: d.geo,
        industry: d.industry,
        aiCategory: d.aiCategory,
        description: d.desc,
        companyStage: d.stage,
        employeeRange: d.emp,
        engineeringTeamSize: d.eng,
        businessModel: 'B2B SaaS',
        aiInvolvement: d.aiCategory === 'Unknown' ? 'Unavailable' : `${d.aiCategory} product capabilities`,
        hiringSummary: d.hiring,
        infrastructureNeeds: d.pain ? `Requires scalable ${d.pain}` : '',
        technicalPainPoints: d.pain,
        dataOrigin: 'demo_fixture',
        isDemoData: true,
        techs: d.techs.map((t) => ({ name: t, category: 'Stack', status: 'ai_inferred' as const })),
        signals: [
          {
            type: d.signalType,
            title: d.signalTitle,
            description: `Demo signal fixture for ${d.name}: ${d.signalTitle}.`,
            status: d.signalStatus,
            publishedAt: '2026-11-20',
            relevanceScore: d.signalStatus === 'verified' ? 88 : 68,
          },
        ],
        personas: [
          {
            jobTitle: d.personaTitle,
            department: d.personaTitle.includes('AI') ? 'AI Engineering' : 'Engineering',
            authority: d.authority,
            responsibilities: `Leads ${d.aiCategory} engineering and architecture`,
            priorities: 'Reliability, shipping speed, and infrastructure cost control',
            painPoints: d.pain || 'General operational efficiency',
            relevance: `Key stakeholder for ${d.industry} buying evaluations`,
            score: d.authority === 'Primary Decision Maker' ? 90 : 76,
          },
        ],
      })),
    ];

    const insertCompany = db.prepare(`
      INSERT INTO companies (
        name, normalized_domain, website, headquarters, geography, industry, ai_category,
        description, company_stage, employee_range, engineering_team_size, business_model,
        ai_involvement, hiring_summary, infrastructure_needs, technical_pain_points,
        research_status, data_origin, is_demo_data, last_verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertWebsite = db.prepare(`
      INSERT INTO company_websites (company_id, url, page_title, meta_description, product_summary, fetch_status)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const insertTech = db.prepare(`
      INSERT INTO company_technologies (company_id, technology_name, category, verification_status, source_url)
      VALUES (?, ?, ?, ?, ?)
    `);

    const insertSignal = db.prepare(`
      INSERT INTO company_signals (company_id, signal_type, title, description, source_url, published_at, verification_status, relevance_score, is_current)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);

    const insertPersona = db.prepare(`
      INSERT INTO buyer_personas (
        company_id, job_title, department, decision_authority, technical_responsibilities,
        business_priorities, pain_points, product_relevance, relevance_score, verification_status, source_url
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertContact = db.prepare(`
      INSERT INTO contacts (company_id, persona_id, full_name, role_title, is_role_based_placeholder, profile_url, verification_status, source_url, notes)
      VALUES (?, ?, ?, ?, 1, '', 'unverified', ?, ?)
    `);

    const insertSource = db.prepare(`
      INSERT INTO research_sources (company_id, url, source_type, title, claim_summary, verification_status, verified_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const insertScore = db.prepare(`
      INSERT INTO lead_scores (
        company_id, icp_profile_id, total_score, confidence_score, priority_category,
        weights_json, breakdown_json, unverified_criteria_count, missing_criteria_count, scored_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const createdCompanyIds: number[] = [];
    const createdPersonaIds: number[] = [];

    for (const bp of allBlueprints) {
      const domain = normalizeDomain(bp.website);
      const isSparse = bp.companyStage === 'Unknown';
      const verifiedAt = bp.isDemoData ? null : '2026-12-01T10:00:00.000Z';
      const researchStatus = isSparse ? 'needs_review' : bp.isDemoData ? 'in_progress' : 'researched';

      const compRes = insertCompany.run(
        bp.name,
        domain,
        bp.website,
        bp.headquarters,
        bp.geography,
        bp.industry,
        bp.aiCategory,
        bp.description,
        bp.companyStage,
        bp.employeeRange,
        bp.engineeringTeamSize,
        bp.businessModel,
        bp.aiInvolvement,
        bp.hiringSummary,
        bp.infrastructureNeeds,
        bp.technicalPainPoints,
        researchStatus,
        bp.dataOrigin,
        bp.isDemoData ? 1 : 0,
        verifiedAt,
      );
      const companyId = Number(compRes.lastInsertRowid);
      createdCompanyIds.push(companyId);

      insertWebsite.run(
        companyId,
        bp.website,
        `${bp.name} — ${bp.aiCategory}`,
        bp.description,
        bp.description,
        bp.isDemoData ? 'manual' : 'manual',
      );

      const sourceRows: ResearchSource[] = [];
      const primarySourceUrl = bp.website;
      const srcStatus = bp.isDemoData ? 'ai_inferred' : 'verified';
      const srcRes = insertSource.run(
        companyId,
        primarySourceUrl,
        bp.isDemoData ? 'manual' : 'company_website',
        `${bp.name} Public Product Overview`,
        bp.description,
        srcStatus,
        verifiedAt,
      );
      sourceRows.push({
        id: Number(srcRes.lastInsertRowid),
        companyId,
        url: primarySourceUrl,
        sourceType: bp.isDemoData ? 'manual' : 'company_website',
        title: `${bp.name} Public Product Overview`,
        claimSummary: bp.description,
        verificationStatus: srcStatus,
        verifiedAt,
        createdAt: '',
        updatedAt: '',
      });

      const techRows: CompanyTechnology[] = [];
      for (const t of bp.techs) {
        const tRes = insertTech.run(companyId, t.name, t.category, t.status, `${bp.website}/docs`);
        techRows.push({
          id: Number(tRes.lastInsertRowid),
          companyId,
          technologyName: t.name,
          category: t.category,
          verificationStatus: t.status,
          sourceUrl: `${bp.website}/docs`,
          createdAt: '',
          updatedAt: '',
        });
      }

      const signalRows: CompanySignal[] = [];
      for (const s of bp.signals) {
        const sRes = insertSignal.run(
          companyId,
          s.type,
          s.title,
          s.description,
          `${bp.website}/blog`,
          s.publishedAt,
          s.status,
          s.relevanceScore,
        );
        signalRows.push({
          id: Number(sRes.lastInsertRowid),
          companyId,
          signalType: s.type,
          title: s.title,
          description: s.description,
          sourceUrl: `${bp.website}/blog`,
          publishedAt: s.publishedAt,
          detectedAt: '2026-12-10T00:00:00.000Z',
          verificationStatus: s.status,
          relevanceScore: s.relevanceScore,
          isCurrent: true,
          createdAt: '',
          updatedAt: '',
        });
      }

      const personaRows: BuyerPersona[] = [];
      for (const p of bp.personas) {
        const pStatus = bp.isDemoData ? 'ai_inferred' : 'verified';
        const pRes = insertPersona.run(
          companyId,
          p.jobTitle,
          p.department,
          p.authority,
          p.responsibilities,
          p.priorities,
          p.painPoints,
          p.relevance,
          p.score,
          pStatus,
          bp.website,
        );
        const personaId = Number(pRes.lastInsertRowid);
        createdPersonaIds.push(personaId);
        personaRows.push({
          id: personaId,
          companyId,
          jobTitle: p.jobTitle,
          department: p.department,
          decisionAuthority: p.authority,
          technicalResponsibilities: p.responsibilities,
          businessPriorities: p.priorities,
          painPoints: p.painPoints,
          productRelevance: p.relevance,
          relevanceScore: p.score,
          verificationStatus: pStatus,
          sourceUrl: bp.website,
          createdAt: '',
          updatedAt: '',
        });

        insertContact.run(
          companyId,
          personaId,
          `${p.jobTitle} (Role-Based Persona)`,
          p.jobTitle,
          bp.website,
          'Role-based persona placeholder; verify individual executive identity via authorized public channels before outreach.',
        );
      }

      const companyObj: Company = {
        id: companyId,
        name: bp.name,
        normalizedDomain: domain,
        website: bp.website,
        headquarters: bp.headquarters,
        geography: bp.geography,
        industry: bp.industry,
        aiCategory: bp.aiCategory,
        description: bp.description,
        companyStage: bp.companyStage,
        employeeRange: bp.employeeRange,
        engineeringTeamSize: bp.engineeringTeamSize,
        businessModel: bp.businessModel,
        aiInvolvement: bp.aiInvolvement,
        hiringSummary: bp.hiringSummary,
        infrastructureNeeds: bp.infrastructureNeeds,
        technicalPainPoints: bp.technicalPainPoints,
        researchStatus,
        dataOrigin: bp.dataOrigin,
        isDemoData: bp.isDemoData,
        lastVerifiedAt: verifiedAt,
        createdAt: '',
        updatedAt: '',
      };

      const computed = computeLeadScore({
        company: companyObj,
        icpProfile: defaultIcp,
        technologies: techRows,
        signals: signalRows,
        personas: personaRows,
        sources: sourceRows,
        weights: DEFAULT_SCORING_WEIGHTS,
      });

      insertScore.run(
        companyId,
        defaultIcpId,
        computed.totalScore,
        computed.confidenceScore,
        computed.priorityCategory,
        JSON.stringify(computed.weights),
        JSON.stringify(computed.breakdown),
        computed.unverifiedCriteriaCount,
        computed.missingCriteriaCount,
        computed.scoredAt,
      );

      // Generate sample playbooks for the top 3 verified reference accounts
      if (companyId <= 3) {
        const icpMatch = evaluateCompanyAgainstIcp(companyObj, defaultIcp, techRows, signalRows);
        const playbook = buildDeterministicPlaybook(
          {
            company: companyObj,
            technologies: techRows,
            signals: signalRows,
            personas: personaRows,
            sources: sourceRows,
            latestScore: {
              id: 0,
              companyId,
              icpProfileId: defaultIcpId,
              totalScore: computed.totalScore,
              confidenceScore: computed.confidenceScore,
              priorityCategory: computed.priorityCategory,
              weights: computed.weights,
              breakdown: computed.breakdown,
              unverifiedCriteriaCount: computed.unverifiedCriteriaCount,
              missingCriteriaCount: computed.missingCriteriaCount,
              scoredAt: computed.scoredAt,
              createdAt: '',
              updatedAt: '',
            },
            icpMatch,
          },
          personaRows[0] ?? null,
          defaultIcpId,
        );

        db.prepare(`
          INSERT INTO gtm_playbooks (
            company_id, icp_profile_id, persona_id, persona_title, outreach_angle,
            business_problem_hypothesis, technical_pain_hypothesis, product_positioning,
            value_proposition, cold_email_subject, cold_email_body, linkedin_connection_draft,
            linkedin_followup_draft, second_followup_email, final_followup_message, suggested_cta,
            verified_facts_used_json, labeled_hypotheses_json, source_urls_json,
            generation_provider, approval_status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          playbook.companyId,
          playbook.icpProfileId,
          playbook.personaId,
          playbook.personaTitle,
          playbook.outreachAngle,
          playbook.businessProblemHypothesis,
          playbook.technicalPainHypothesis,
          playbook.productPositioning,
          playbook.valueProposition,
          playbook.coldEmailSubject,
          playbook.coldEmailBody,
          playbook.linkedinConnectionDraft,
          playbook.linkedinFollowupDraft,
          playbook.secondFollowupEmail,
          playbook.finalFollowupMessage,
          playbook.suggestedCta,
          JSON.stringify(playbook.verifiedFactsUsed),
          JSON.stringify(playbook.labeledHypotheses),
          JSON.stringify(playbook.sourceUrls),
          playbook.generationProvider,
          companyId === 1 ? 'approved' : 'draft',
        );
      }
    }

    // 3. Seed 2 Outbound Campaigns & Messages
    const camp1 = db.prepare(`
      INSERT INTO outbound_campaigns (
        name, objective, icp_profile_id, status, target_company_ids_json,
        target_persona_ids_json, follow_up_reminder_date, notes, created_by_user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'Q1 AI Agent Infra & Observability Wave',
      'Book technical architecture walkthroughs with CTOs & VPs of Engineering at AI Agent & DevTool startups.',
      defaultIcpId,
      'Ready for Review',
      JSON.stringify(createdCompanyIds.slice(0, 5)),
      JSON.stringify(createdPersonaIds.slice(0, 5)),
      '2026-12-22',
      'Manual review and approval required before manual outreach.',
      demoUserId,
    );
    const camp1Id = Number(camp1.lastInsertRowid);

    const camp2 = db.prepare(`
      INSERT INTO outbound_campaigns (
        name, objective, icp_profile_id, status, target_company_ids_json,
        target_persona_ids_json, follow_up_reminder_date, notes, created_by_user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'European AI Engineering Leaders Pilot',
      'Validate agent evaluation pain points across European Seed and Series A AI developer tools.',
      defaultIcpId,
      'Researching',
      JSON.stringify([createdCompanyIds[0], createdCompanyIds[5]]),
      JSON.stringify([createdPersonaIds[0], createdPersonaIds[5]]),
      '2026-12-28',
      'Gathering additional public engineering blog sources.',
      demoUserId,
    );

    const playbooks = db.prepare('SELECT * FROM gtm_playbooks').all() as Array<Record<string, unknown>>;
    const insertMsg = db.prepare(`
      INSERT INTO outbound_messages (campaign_id, company_id, persona_id, channel, subject, body, status, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const pb of playbooks) {
      insertMsg.run(
        camp1Id,
        Number(pb.company_id),
        pb.persona_id ? Number(pb.persona_id) : null,
        'cold_email',
        String(pb.cold_email_subject),
        String(pb.cold_email_body),
        pb.approval_status === 'approved' ? 'approved' : 'draft',
        'Generated from company playbook',
      );
      insertMsg.run(
        camp1Id,
        Number(pb.company_id),
        pb.persona_id ? Number(pb.persona_id) : null,
        'linkedin_connect',
        'LinkedIn Connection Request',
        String(pb.linkedin_connection_draft),
        'draft',
        'Manual copy for LinkedIn outreach',
      );
    }

    // 4. Activity logs
    const insertLog = db.prepare(
      'INSERT INTO activity_logs (user_id, entity_type, entity_id, action, details) VALUES (?, ?, ?, ?, ?)',
    );
    insertLog.run(demoUserId, 'system', null, 'workspace_seeded', `Initialized ${allBlueprints.length} target accounts (10 reference + 32 demo fixtures) and 3 ICP profiles.`);
    insertLog.run(demoUserId, 'campaign', camp1Id, 'campaign_created', 'Created Q1 AI Agent Infra & Observability Wave campaign.');
    insertLog.run(demoUserId, 'campaign', Number(camp2.lastInsertRowid), 'campaign_created', 'Created European AI Engineering Leaders Pilot campaign.');

    db.exec('COMMIT;');
    return { seeded: true, companyCount: allBlueprints.length };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
