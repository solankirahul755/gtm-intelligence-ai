import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

let dbInstance: DatabaseSync | null = null;

export function getDbPath(): string {
  const configured = process.env.DB_PATH?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(process.cwd(), 'data', 'gtm_intelligence.db');
}

export function initDatabase(customPath?: string): DatabaseSync {
  const targetPath = customPath ?? getDbPath();
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }
  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  createSchema(db);
  return db;
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    dbInstance = initDatabase();
  }
  return dbInstance;
}

export function resetDbForTests(customPath = ':memory:'): DatabaseSync {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors during test teardown
    }
  }
  dbInstance = initDatabase(customPath);
  return dbInstance;
}

export function createSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'analyst' CHECK (role IN ('admin', 'analyst', 'demo')),
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS companies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      normalized_domain TEXT NOT NULL UNIQUE,
      website TEXT NOT NULL,
      headquarters TEXT NOT NULL DEFAULT 'Unavailable',
      geography TEXT NOT NULL DEFAULT 'North America',
      industry TEXT NOT NULL,
      ai_category TEXT NOT NULL,
      description TEXT NOT NULL,
      company_stage TEXT NOT NULL DEFAULT 'Unknown',
      employee_range TEXT NOT NULL DEFAULT 'Unknown',
      engineering_team_size TEXT NOT NULL DEFAULT 'Unknown',
      business_model TEXT NOT NULL DEFAULT 'B2B SaaS',
      ai_involvement TEXT NOT NULL DEFAULT '',
      hiring_summary TEXT NOT NULL DEFAULT '',
      infrastructure_needs TEXT NOT NULL DEFAULT '',
      technical_pain_points TEXT NOT NULL DEFAULT '',
      research_status TEXT NOT NULL DEFAULT 'not_started' CHECK (research_status IN ('not_started', 'in_progress', 'researched', 'needs_review')),
      data_origin TEXT NOT NULL DEFAULT 'manual_entry' CHECK (data_origin IN ('verified_research', 'demo_fixture', 'manual_entry', 'csv_import')),
      is_demo_data INTEGER NOT NULL DEFAULT 0,
      last_verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE INDEX IF NOT EXISTS idx_companies_industry ON companies(industry);
    CREATE INDEX IF NOT EXISTS idx_companies_stage ON companies(company_stage);
    CREATE INDEX IF NOT EXISTS idx_companies_ai_category ON companies(ai_category);
    CREATE INDEX IF NOT EXISTS idx_companies_research_status ON companies(research_status);

    CREATE TABLE IF NOT EXISTS company_websites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL UNIQUE REFERENCES companies(id) ON DELETE CASCADE,
      url TEXT NOT NULL,
      page_title TEXT NOT NULL DEFAULT '',
      meta_description TEXT NOT NULL DEFAULT '',
      product_summary TEXT NOT NULL DEFAULT '',
      fetch_status TEXT NOT NULL DEFAULT 'manual' CHECK (fetch_status IN ('fetched', 'manual', 'unavailable')),
      fetched_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS company_technologies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      technology_name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Infrastructure',
      verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('verified', 'ai_inferred', 'unverified', 'unavailable')),
      source_url TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      UNIQUE(company_id, technology_name)
    );
    CREATE INDEX IF NOT EXISTS idx_tech_company ON company_technologies(company_id);

    CREATE TABLE IF NOT EXISTS company_signals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      signal_type TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      source_url TEXT NOT NULL DEFAULT '',
      published_at TEXT,
      detected_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('verified', 'ai_inferred', 'unverified', 'unavailable')),
      relevance_score INTEGER NOT NULL DEFAULT 50 CHECK (relevance_score >= 0 AND relevance_score <= 100),
      is_current INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      UNIQUE(company_id, signal_type, title)
    );
    CREATE INDEX IF NOT EXISTS idx_signals_company ON company_signals(company_id);
    CREATE INDEX IF NOT EXISTS idx_signals_status ON company_signals(verification_status);

    CREATE TABLE IF NOT EXISTS buyer_personas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      job_title TEXT NOT NULL,
      department TEXT NOT NULL,
      decision_authority TEXT NOT NULL CHECK (decision_authority IN ('Primary Decision Maker', 'Technical Champion', 'Economic Buyer', 'Influencer')),
      technical_responsibilities TEXT NOT NULL,
      business_priorities TEXT NOT NULL,
      pain_points TEXT NOT NULL,
      product_relevance TEXT NOT NULL,
      relevance_score INTEGER NOT NULL DEFAULT 75 CHECK (relevance_score >= 0 AND relevance_score <= 100),
      verification_status TEXT NOT NULL DEFAULT 'ai_inferred' CHECK (verification_status IN ('verified', 'ai_inferred', 'unverified', 'unavailable')),
      source_url TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      UNIQUE(company_id, job_title)
    );
    CREATE INDEX IF NOT EXISTS idx_personas_company ON buyer_personas(company_id);

    CREATE TABLE IF NOT EXISTS contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      persona_id INTEGER REFERENCES buyer_personas(id) ON DELETE SET NULL,
      full_name TEXT NOT NULL,
      role_title TEXT NOT NULL,
      is_role_based_placeholder INTEGER NOT NULL DEFAULT 1,
      profile_url TEXT NOT NULL DEFAULT '',
      verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('verified', 'ai_inferred', 'unverified', 'unavailable')),
      source_url TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      UNIQUE(company_id, full_name, role_title)
    );
    CREATE INDEX IF NOT EXISTS idx_contacts_company ON contacts(company_id);

    CREATE TABLE IF NOT EXISTS icp_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      target_industries_json TEXT NOT NULL DEFAULT '[]',
      target_stages_json TEXT NOT NULL DEFAULT '[]',
      employee_ranges_json TEXT NOT NULL DEFAULT '[]',
      geographies_json TEXT NOT NULL DEFAULT '[]',
      required_tech_stack_json TEXT NOT NULL DEFAULT '[]',
      ai_categories_json TEXT NOT NULL DEFAULT '[]',
      hiring_signals_required_json TEXT NOT NULL DEFAULT '[]',
      engineering_team_sizes_json TEXT NOT NULL DEFAULT '[]',
      infrastructure_requirements_json TEXT NOT NULL DEFAULT '[]',
      pain_points_json TEXT NOT NULL DEFAULT '[]',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS lead_scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      icp_profile_id INTEGER REFERENCES icp_profiles(id) ON DELETE SET NULL,
      total_score INTEGER NOT NULL CHECK (total_score >= 0 AND total_score <= 100),
      confidence_score INTEGER NOT NULL CHECK (confidence_score >= 0 AND confidence_score <= 100),
      priority_category TEXT NOT NULL CHECK (priority_category IN ('High Priority', 'Medium Priority', 'Low Priority', 'Poor Fit')),
      weights_json TEXT NOT NULL,
      breakdown_json TEXT NOT NULL,
      unverified_criteria_count INTEGER NOT NULL DEFAULT 0,
      missing_criteria_count INTEGER NOT NULL DEFAULT 0,
      scored_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
    CREATE INDEX IF NOT EXISTS idx_lead_scores_company ON lead_scores(company_id, scored_at DESC);
    CREATE INDEX IF NOT EXISTS idx_lead_scores_priority ON lead_scores(priority_category);

    CREATE TABLE IF NOT EXISTS research_sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      url TEXT NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'company_website',
      title TEXT NOT NULL DEFAULT '',
      claim_summary TEXT NOT NULL DEFAULT '',
      verification_status TEXT NOT NULL DEFAULT 'verified' CHECK (verification_status IN ('verified', 'ai_inferred', 'unverified', 'unavailable')),
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      UNIQUE(company_id, url, claim_summary)
    );
    CREATE INDEX IF NOT EXISTS idx_sources_company ON research_sources(company_id);

    CREATE TABLE IF NOT EXISTS gtm_playbooks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      icp_profile_id INTEGER REFERENCES icp_profiles(id) ON DELETE SET NULL,
      persona_id INTEGER REFERENCES buyer_personas(id) ON DELETE SET NULL,
      persona_title TEXT NOT NULL,
      outreach_angle TEXT NOT NULL,
      business_problem_hypothesis TEXT NOT NULL,
      technical_pain_hypothesis TEXT NOT NULL,
      product_positioning TEXT NOT NULL,
      value_proposition TEXT NOT NULL,
      cold_email_subject TEXT NOT NULL,
      cold_email_body TEXT NOT NULL,
      linkedin_connection_draft TEXT NOT NULL,
      linkedin_followup_draft TEXT NOT NULL,
      second_followup_email TEXT NOT NULL,
      final_followup_message TEXT NOT NULL,
      suggested_cta TEXT NOT NULL,
      verified_facts_used_json TEXT NOT NULL DEFAULT '[]',
      labeled_hypotheses_json TEXT NOT NULL DEFAULT '[]',
      source_urls_json TEXT NOT NULL DEFAULT '[]',
      generation_provider TEXT NOT NULL DEFAULT 'deterministic_fallback',
      approval_status TEXT NOT NULL DEFAULT 'draft' CHECK (approval_status IN ('draft', 'approved')),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
    CREATE INDEX IF NOT EXISTS idx_playbooks_company ON gtm_playbooks(company_id);

    CREATE TABLE IF NOT EXISTS outbound_campaigns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      objective TEXT NOT NULL,
      icp_profile_id INTEGER REFERENCES icp_profiles(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Researching', 'Ready for Review', 'Approved', 'Contacted', 'Replied', 'Meeting Scheduled', 'Qualified', 'Disqualified')),
      target_company_ids_json TEXT NOT NULL DEFAULT '[]',
      target_persona_ids_json TEXT NOT NULL DEFAULT '[]',
      follow_up_reminder_date TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS outbound_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER NOT NULL REFERENCES outbound_campaigns(id) ON DELETE CASCADE,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      persona_id INTEGER REFERENCES buyer_personas(id) ON DELETE SET NULL,
      channel TEXT NOT NULL CHECK (channel IN ('cold_email', 'linkedin_connect', 'linkedin_followup', 'followup_email_2', 'final_followup')),
      subject TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'copied_for_manual_send', 'sent_manually')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
    CREATE INDEX IF NOT EXISTS idx_messages_campaign ON outbound_messages(campaign_id);

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      action TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
    CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_logs(created_at DESC);
  `);
}
