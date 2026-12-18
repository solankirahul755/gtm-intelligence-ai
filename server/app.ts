import express from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { parseCsv, serializeToCsv } from './domain/csvUtils.ts';
import { evaluateCompanyAgainstIcp } from './domain/icpEngine.ts';
import { DEFAULT_SCORING_WEIGHTS, validateScoringWeights } from './domain/scoringEngine.ts';
import {
  hashPassword,
  signSessionToken,
  SlidingWindowRateLimiter,
  validatePublicHttpUrl,
  verifyPassword,
  verifySessionToken,
  type SessionTokenPayload,
} from './domain/security.ts';
import {
  createCompanyRecord,
  getActivityLogs,
  getAnalyticsSummary,
  getCompanyRelations,
  getDefaultIcpProfile,
  getScoringWeights,
  listCompaniesWithScores,
  logActivity,
  mapCampaign,
  mapIcpProfile,
  mapOutboundMessage,
  mapPersona,
  mapPlaybook,
  mapSignal,
  mapUser,
  rescoreCompanyAndPersist,
} from './repositories/gtmRepository.ts';
import { seedDatabaseIfEmpty } from './seed.ts';
import { answerCompanyResearchQuestion, generateOutboundPlaybook } from './services/aiProvider.ts';
import { fetchPublicWebsiteMetadata, getProviderStatuses } from './services/discoveryProvider.ts';
import type { ScoringWeights } from '../src/types/gtm.ts';

declare module 'express-serve-static-core' {
  interface Request {
    authUser?: SessionTokenPayload;
  }
}

export function createExpressApp(db: DatabaseSync) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  const aiRateLimiter = new SlidingWindowRateLimiter(25, 60_000);

  // Security headers & scoped CORS
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      const configured = (process.env.GTM_ALLOWED_ORIGINS || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const appUrlOrigin = (() => {
        try {
          return process.env.APP_URL ? new URL(process.env.APP_URL).origin : '';
        } catch {
          return '';
        }
      })();
      const hostOrigin = req.headers.host ? `${req.protocol}://${req.headers.host}` : '';
      const forwardedHost = req.headers['x-forwarded-host']
        ? `https://${String(req.headers['x-forwarded-host']).split(',')[0].trim()}`
        : '';

      if (
        origin === hostOrigin ||
        origin === forwardedHost ||
        (appUrlOrigin && origin === appUrlOrigin) ||
        configured.includes(origin) ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
      ) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      }
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Health check (public)
  app.get('/api/health', (_req, res) => {
    try {
      const countRow = db.prepare('SELECT COUNT(*) as count FROM companies').get() as { count: number };
      const providers = getProviderStatuses();
      res.json({
        status: 'ok',
        database: 'connected',
        companyCount: countRow.count,
        providers,
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(500).json({ status: 'error', database: 'disconnected' });
    }
  });

  // Auth routes
  app.post('/api/auth/demo', (_req, res) => {
    const row = db
      .prepare("SELECT * FROM users WHERE email = 'demo@gtmintelligence.local' LIMIT 1")
      .get() as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Demo account is not initialized' });
      return;
    }
    const user = mapUser(row);
    const token = signSessionToken({ userId: user.id, email: user.email, role: user.role });
    logActivity(db, user.id, 'auth', user.id, 'demo_login', 'Signed into Demo Workspace');
    res.json({ token, user });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as
      | Record<string, unknown>
      | undefined;
    if (!row || !verifyPassword(password, String(row.password_hash))) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }
    const user = mapUser(row);
    const token = signSessionToken({ userId: user.id, email: user.email, role: user.role });
    logActivity(db, user.id, 'auth', user.id, 'login', `Signed in as ${user.email}`);
    res.json({ token, user });
  });

  app.post('/api/auth/register', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !email.includes('@') || !name || password.length < 8) {
      res.status(400).json({ error: 'Valid email, name, and password (8+ chars) are required' });
      return;
    }
    const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (exists) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }
    const adminCount = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get() as { c: number }).c;
    const role = adminCount === 0 ? 'admin' : 'analyst';
    const pwHash = hashPassword(password);
    const result = db
      .prepare('INSERT INTO users (email, name, role, password_hash) VALUES (?, ?, ?, ?)')
      .run(email, name, role, pwHash);
    const userRow = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(Number(result.lastInsertRowid)) as Record<string, unknown>;
    const user = mapUser(userRow);
    const token = signSessionToken({ userId: user.id, email: user.email, role: user.role });
    logActivity(db, user.id, 'auth', user.id, 'register', `Created ${role} account ${user.email}`);
    res.status(201).json({ token, user });
  });

  // Auth middleware for all remaining /api/* routes
  const requireAuth: express.RequestHandler = (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const payload = token ? verifySessionToken(token) : null;
    if (!payload) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    req.authUser = payload;
    next();
  };

  app.get('/api/auth/me', requireAuth, (req, res) => {
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUser!.userId) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(401).json({ error: 'User no longer exists' });
      return;
    }
    res.json({ user: mapUser(row) });
  });

  // Discovery providers & analytics
  app.get('/api/providers', requireAuth, (_req, res) => {
    res.json(getProviderStatuses());
  });

  app.get('/api/analytics', requireAuth, (req, res) => {
    const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined;
    const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined;
    const summary = getAnalyticsSummary(db, dateFrom, dateTo);
    const activity = getActivityLogs(db, 20);
    res.json({ ...summary, recentActivity: activity });
  });

  // ICP Profiles
  app.get('/api/icps', requireAuth, (_req, res) => {
    const rows = db.prepare('SELECT * FROM icp_profiles ORDER BY is_default DESC, id ASC').all() as Array<
      Record<string, unknown>
    >;
    res.json({ items: rows.map(mapIcpProfile) });
  });

  app.post('/api/icps', requireAuth, (req, res) => {
    const b = req.body || {};
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    if (!name) {
      res.status(400).json({ error: 'ICP profile name is required' });
      return;
    }
    const existing = db.prepare('SELECT id FROM icp_profiles WHERE lower(name) = lower(?)').get(name);
    if (existing) {
      res.status(409).json({ error: 'An ICP profile with this name already exists' });
      return;
    }
    if (b.isDefault) {
      db.prepare('UPDATE icp_profiles SET is_default = 0').run();
    }
    const result = db
      .prepare(`
        INSERT INTO icp_profiles (
          name, description, target_industries_json, target_stages_json,
          employee_ranges_json, geographies_json, required_tech_stack_json,
          ai_categories_json, hiring_signals_required_json, engineering_team_sizes_json,
          infrastructure_requirements_json, pain_points_json, is_default
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        name,
        String(b.description ?? ''),
        JSON.stringify(Array.isArray(b.targetIndustries) ? b.targetIndustries : []),
        JSON.stringify(Array.isArray(b.targetStages) ? b.targetStages : []),
        JSON.stringify(Array.isArray(b.employeeRanges) ? b.employeeRanges : []),
        JSON.stringify(Array.isArray(b.geographies) ? b.geographies : []),
        JSON.stringify(Array.isArray(b.requiredTechStack) ? b.requiredTechStack : []),
        JSON.stringify(Array.isArray(b.aiCategories) ? b.aiCategories : []),
        JSON.stringify(Array.isArray(b.hiringSignalsRequired) ? b.hiringSignalsRequired : []),
        JSON.stringify(Array.isArray(b.engineeringTeamSizes) ? b.engineeringTeamSizes : []),
        JSON.stringify(Array.isArray(b.infrastructureRequirements) ? b.infrastructureRequirements : []),
        JSON.stringify(Array.isArray(b.painPoints) ? b.painPoints : []),
        b.isDefault ? 1 : 0,
      );
    const created = mapIcpProfile(
      db.prepare('SELECT * FROM icp_profiles WHERE id = ?').get(Number(result.lastInsertRowid)) as Record<
        string,
        unknown
      >,
    );
    logActivity(db, req.authUser!.userId, 'icp_profile', created.id, 'icp_created', `Created ICP "${created.name}"`);
    res.status(201).json({ item: created });
  });

  app.put('/api/icps/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM icp_profiles WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'ICP profile not found' });
      return;
    }
    const b = req.body || {};
    if (b.isDefault) {
      db.prepare('UPDATE icp_profiles SET is_default = 0').run();
    }
    db.prepare(`
      UPDATE icp_profiles SET
        name = ?, description = ?, target_industries_json = ?, target_stages_json = ?,
        employee_ranges_json = ?, geographies_json = ?, required_tech_stack_json = ?,
        ai_categories_json = ?, hiring_signals_required_json = ?, engineering_team_sizes_json = ?,
        infrastructure_requirements_json = ?, pain_points_json = ?, is_default = ?,
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ?
    `).run(
      typeof b.name === 'string' && b.name.trim() ? b.name.trim() : String(existing.name),
      typeof b.description === 'string' ? b.description : String(existing.description),
      JSON.stringify(Array.isArray(b.targetIndustries) ? b.targetIndustries : JSON.parse(String(existing.target_industries_json))),
      JSON.stringify(Array.isArray(b.targetStages) ? b.targetStages : JSON.parse(String(existing.target_stages_json))),
      JSON.stringify(Array.isArray(b.employeeRanges) ? b.employeeRanges : JSON.parse(String(existing.employee_ranges_json))),
      JSON.stringify(Array.isArray(b.geographies) ? b.geographies : JSON.parse(String(existing.geographies_json))),
      JSON.stringify(Array.isArray(b.requiredTechStack) ? b.requiredTechStack : JSON.parse(String(existing.required_tech_stack_json))),
      JSON.stringify(Array.isArray(b.aiCategories) ? b.aiCategories : JSON.parse(String(existing.ai_categories_json))),
      JSON.stringify(Array.isArray(b.hiringSignalsRequired) ? b.hiringSignalsRequired : JSON.parse(String(existing.hiring_signals_required_json))),
      JSON.stringify(Array.isArray(b.engineeringTeamSizes) ? b.engineeringTeamSizes : JSON.parse(String(existing.engineering_team_sizes_json))),
      JSON.stringify(Array.isArray(b.infrastructureRequirements) ? b.infrastructureRequirements : JSON.parse(String(existing.infrastructure_requirements_json))),
      JSON.stringify(Array.isArray(b.painPoints) ? b.painPoints : JSON.parse(String(existing.pain_points_json))),
      b.isDefault !== undefined ? (b.isDefault ? 1 : 0) : Number(existing.is_default),
      id,
    );
    const updated = mapIcpProfile(
      db.prepare('SELECT * FROM icp_profiles WHERE id = ?').get(id) as Record<string, unknown>,
    );
    logActivity(db, req.authUser!.userId, 'icp_profile', id, 'icp_updated', `Updated ICP "${updated.name}"`);
    res.json({ item: updated });
  });

  app.delete('/api/icps/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const count = (db.prepare('SELECT COUNT(*) as c FROM icp_profiles').get() as { c: number }).c;
    if (count <= 1) {
      res.status(400).json({ error: 'Cannot delete the last remaining ICP profile' });
      return;
    }
    const existing = db.prepare('SELECT * FROM icp_profiles WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'ICP profile not found' });
      return;
    }
    db.prepare('DELETE FROM icp_profiles WHERE id = ?').run(id);
    if (existing.is_default) {
      db.prepare('UPDATE icp_profiles SET is_default = 1 WHERE id = (SELECT id FROM icp_profiles ORDER BY id ASC LIMIT 1)').run();
    }
    logActivity(db, req.authUser!.userId, 'icp_profile', id, 'icp_deleted', `Deleted ICP "${String(existing.name)}"`);
    res.json({ deleted: true });
  });

  app.get('/api/icps/:id/matches', requireAuth, (req, res) => {
    const icpId = Number(req.params.id);
    const row = db.prepare('SELECT * FROM icp_profiles WHERE id = ?').get(icpId) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'ICP profile not found' });
      return;
    }
    const icp = mapIcpProfile(row);
    const companies = listCompaniesWithScores(db, { icpProfileId: icpId, page: 1, pageSize: 200 }).items;
    const matches = companies.map((company) => {
      const rel = getCompanyRelations(db, company.id);
      return {
        companyId: company.id,
        companyName: company.name,
        website: company.website,
        industry: company.industry,
        companyStage: company.companyStage,
        isDemoData: company.isDemoData,
        match: evaluateCompanyAgainstIcp(company, icp, rel?.technologies ?? [], rel?.signals ?? []),
      };
    });
    res.json({ icp, matches });
  });

  // Companies CRUD, Discovery, CSV Import, Website Metadata
  app.get('/api/companies', requireAuth, (req, res) => {
    const result = listCompaniesWithScores(db, {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      industry: typeof req.query.industry === 'string' ? req.query.industry : undefined,
      stage: typeof req.query.stage === 'string' ? req.query.stage : undefined,
      aiCategory: typeof req.query.aiCategory === 'string' ? req.query.aiCategory : undefined,
      priority: typeof req.query.priority === 'string' ? req.query.priority : undefined,
      researchStatus: typeof req.query.researchStatus === 'string' ? req.query.researchStatus : undefined,
      origin: typeof req.query.origin === 'string' ? req.query.origin : undefined,
      icpProfileId: req.query.icpProfileId ? Number(req.query.icpProfileId) : undefined,
      page: req.query.page ? Number(req.query.page) : 1,
      pageSize: req.query.pageSize ? Number(req.query.pageSize) : 50,
    });
    res.json(result);
  });

  app.post('/api/companies', requireAuth, (req, res) => {
    const b = req.body || {};
    if (!b.name || !b.website || !b.industry || !b.aiCategory || !b.description) {
      res.status(400).json({ error: 'name, website, industry, aiCategory, and description are required' });
      return;
    }
    const urlCheck = validatePublicHttpUrl(String(b.website));
    if (!urlCheck.valid) {
      res.status(400).json({ error: urlCheck.error });
      return;
    }
    const created = createCompanyRecord(db, {
      name: String(b.name),
      website: urlCheck.normalizedUrl!,
      headquarters: b.headquarters ? String(b.headquarters) : undefined,
      geography: b.geography ? String(b.geography) : undefined,
      industry: String(b.industry),
      aiCategory: String(b.aiCategory),
      description: String(b.description),
      companyStage: b.companyStage ? String(b.companyStage) : undefined,
      employeeRange: b.employeeRange ? String(b.employeeRange) : undefined,
      engineeringTeamSize: b.engineeringTeamSize ? String(b.engineeringTeamSize) : undefined,
      businessModel: b.businessModel ? String(b.businessModel) : undefined,
      aiInvolvement: b.aiInvolvement ? String(b.aiInvolvement) : undefined,
      hiringSummary: b.hiringSummary ? String(b.hiringSummary) : undefined,
      infrastructureNeeds: b.infrastructureNeeds ? String(b.infrastructureNeeds) : undefined,
      technicalPainPoints: b.technicalPainPoints ? String(b.technicalPainPoints) : undefined,
      researchStatus: b.researchStatus ?? 'not_started',
      dataOrigin: b.dataOrigin ?? 'manual_entry',
      isDemoData: Boolean(b.isDemoData),
      technologies: Array.isArray(b.technologies) ? b.technologies.map(String) : undefined,
      sourceUrl: b.sourceUrl ? String(b.sourceUrl) : urlCheck.normalizedUrl!,
    });

    if (created.duplicate) {
      res.status(409).json({ error: created.error });
      return;
    }
    if (created.error || !created.company) {
      res.status(400).json({ error: created.error || 'Failed to create company' });
      return;
    }
    logActivity(
      db,
      req.authUser!.userId,
      'company',
      created.company.id,
      'company_created',
      `Added target account "${created.company.name}"`,
    );
    res.status(201).json({ company: created.company });
  });

  app.post('/api/companies/import-csv', requireAuth, (req, res) => {
    const csvContent = typeof req.body?.csv === 'string' ? req.body.csv : '';
    const markAsDemo = Boolean(req.body?.isDemoData);
    if (!csvContent.trim() || csvContent.length > 500_000) {
      res.status(400).json({ error: 'Valid CSV content (<= 500KB) is required' });
      return;
    }
    const { headers, rows } = parseCsv(csvContent);
    if (headers.length === 0 || rows.length === 0) {
      res.status(400).json({ error: 'CSV contains no data rows' });
      return;
    }
    if (rows.length > 200) {
      res.status(400).json({ error: 'Maximum 200 companies per CSV import batch' });
      return;
    }

    let importedCount = 0;
    let duplicateCount = 0;
    const errors: string[] = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const name = r.name || r.company_name || r.Company || '';
      const website = r.website || r.url || r.Website || '';
      const industry = r.industry || r.Industry || 'AI Developer Tools';
      const aiCategory = r.aiCategory || r.ai_category || r.category || 'AI Agents';
      const description = r.description || r.Description || `${name} imported via CSV.`;

      const urlCheck = validatePublicHttpUrl(website);
      if (!name || !urlCheck.valid) {
        errors.push(`Row ${i + 2}: missing name or invalid public URL (${website})`);
        continue;
      }

      const result = createCompanyRecord(db, {
        name,
        website: urlCheck.normalizedUrl!,
        headquarters: r.headquarters || r.hq || 'Unavailable',
        geography: r.geography || 'North America',
        industry,
        aiCategory,
        description,
        companyStage: r.companyStage || r.stage || 'Unknown',
        employeeRange: r.employeeRange || r.employees || 'Unknown',
        engineeringTeamSize: r.engineeringTeamSize || 'Unknown',
        hiringSummary: r.hiringSummary || '',
        infrastructureNeeds: r.infrastructureNeeds || '',
        technicalPainPoints: r.technicalPainPoints || '',
        technologies: r.technologies ? r.technologies.split(/[;|]/).map((s) => s.trim()) : [],
        dataOrigin: 'csv_import',
        isDemoData: markAsDemo,
        researchStatus: 'not_started',
        sourceUrl: urlCheck.normalizedUrl!,
      });

      if (result.duplicate) {
        duplicateCount++;
      } else if (result.error) {
        errors.push(`Row ${i + 2}: ${result.error}`);
      } else {
        importedCount++;
      }
    }

    logActivity(
      db,
      req.authUser!.userId,
      'company',
      null,
      'csv_imported',
      `CSV import completed: ${importedCount} imported, ${duplicateCount} duplicates skipped`,
    );

    res.json({ importedCount, duplicateCount, errors });
  });

  app.get('/api/companies/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const rel = getCompanyRelations(db, id);
    if (!rel) {
      res.status(404).json({ error: 'Company not found' });
      return;
    }
    const icpId = req.query.icpProfileId ? Number(req.query.icpProfileId) : undefined;
    const icpRow = icpId
      ? (db.prepare('SELECT * FROM icp_profiles WHERE id = ?').get(icpId) as Record<string, unknown> | undefined)
      : undefined;
    const icp = icpRow ? mapIcpProfile(icpRow) : getDefaultIcpProfile(db);
    const icpMatch = icp
      ? evaluateCompanyAgainstIcp(rel.company, icp, rel.technologies, rel.signals)
      : null;

    res.json({ ...rel, icpMatch });
  });

  app.put('/api/companies/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM companies WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Company not found' });
      return;
    }
    const b = req.body || {};
    const researchStatus = b.researchStatus ?? existing.research_status;
    const lastVerifiedAt =
      researchStatus === 'researched'
        ? String(existing.last_verified_at || new Date().toISOString())
        : existing.last_verified_at;

    db.prepare(`
      UPDATE companies SET
        name = ?, headquarters = ?, geography = ?, industry = ?, ai_category = ?,
        description = ?, company_stage = ?, employee_range = ?, engineering_team_size = ?,
        business_model = ?, ai_involvement = ?, hiring_summary = ?,
        infrastructure_needs = ?, technical_pain_points = ?, research_status = ?,
        last_verified_at = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ?
    `).run(
      typeof b.name === 'string' && b.name.trim() ? b.name.trim() : String(existing.name),
      typeof b.headquarters === 'string' ? b.headquarters : String(existing.headquarters),
      typeof b.geography === 'string' ? b.geography : String(existing.geography),
      typeof b.industry === 'string' ? b.industry : String(existing.industry),
      typeof b.aiCategory === 'string' ? b.aiCategory : String(existing.ai_category),
      typeof b.description === 'string' ? b.description : String(existing.description),
      typeof b.companyStage === 'string' ? b.companyStage : String(existing.company_stage),
      typeof b.employeeRange === 'string' ? b.employeeRange : String(existing.employee_range),
      typeof b.engineeringTeamSize === 'string' ? b.engineeringTeamSize : String(existing.engineering_team_size),
      typeof b.businessModel === 'string' ? b.businessModel : String(existing.business_model),
      typeof b.aiInvolvement === 'string' ? b.aiInvolvement : String(existing.ai_involvement),
      typeof b.hiringSummary === 'string' ? b.hiringSummary : String(existing.hiring_summary),
      typeof b.infrastructureNeeds === 'string' ? b.infrastructureNeeds : String(existing.infrastructure_needs),
      typeof b.technicalPainPoints === 'string' ? b.technicalPainPoints : String(existing.technical_pain_points),
      String(researchStatus),
      lastVerifiedAt ? String(lastVerifiedAt) : null,
      id,
    );

    const updatedScore = rescoreCompanyAndPersist(db, id);
    logActivity(db, req.authUser!.userId, 'company', id, 'company_updated', `Updated account and re-scored (${updatedScore?.totalScore ?? 0}/100)`);
    res.json({ ...getCompanyRelations(db, id) });
  });

  app.delete('/api/companies/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT name FROM companies WHERE id = ?').get(id) as
      | { name?: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Company not found' });
      return;
    }
    db.prepare('DELETE FROM companies WHERE id = ?').run(id);
    logActivity(db, req.authUser!.userId, 'company', id, 'company_deleted', `Deleted company "${existing.name}"`);
    res.json({ deleted: true });
  });

  app.post('/api/companies/:id/fetch-website', requireAuth, async (req, res) => {
    const id = Number(req.params.id);
    const rel = getCompanyRelations(db, id);
    if (!rel) {
      res.status(404).json({ error: 'Company not found' });
      return;
    }
    const meta = await fetchPublicWebsiteMetadata(rel.company.website);
    db.prepare(`
      INSERT INTO company_websites (company_id, url, page_title, meta_description, product_summary, fetch_status, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      ON CONFLICT(company_id) DO UPDATE SET
        page_title = excluded.page_title,
        meta_description = excluded.meta_description,
        fetch_status = excluded.fetch_status,
        fetched_at = excluded.fetched_at,
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    `).run(id, meta.url, meta.pageTitle, meta.metaDescription, rel.company.description, meta.fetchStatus);

    if (meta.success) {
      db.prepare(`
        INSERT OR IGNORE INTO research_sources (company_id, url, source_type, title, claim_summary, verification_status, verified_at)
        VALUES (?, ?, 'company_website', ?, ?, 'verified', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      `).run(id, meta.url, meta.pageTitle || `${rel.company.name} Homepage`, meta.metaDescription || 'Verified public homepage metadata.');
    }

    logActivity(db, req.authUser!.userId, 'company', id, 'website_checked', `Website metadata check (${meta.fetchStatus}): ${meta.message}`);
    res.json({ metadata: meta });
  });

  // Technologies & Sources
  app.post('/api/companies/:id/technologies', requireAuth, (req, res) => {
    const companyId = Number(req.params.id);
    const rel = getCompanyRelations(db, companyId);
    if (!rel) {
      res.status(404).json({ error: 'Company not found' });
      return;
    }
    const name = typeof req.body?.technologyName === 'string' ? req.body.technologyName.trim() : '';
    const category = typeof req.body?.category === 'string' ? req.body.category.trim() : 'Stack';
    const verificationStatus = req.body?.verificationStatus ?? 'unverified';
    const sourceUrl = typeof req.body?.sourceUrl === 'string' ? req.body.sourceUrl.trim() : rel.company.website;
    if (!name) {
      res.status(400).json({ error: 'technologyName is required' });
      return;
    }
    try {
      db.prepare(
        'INSERT INTO company_technologies (company_id, technology_name, category, verification_status, source_url) VALUES (?, ?, ?, ?, ?)',
      ).run(companyId, name, category, verificationStatus, sourceUrl);
      rescoreCompanyAndPersist(db, companyId);
      res.status(201).json({ ...getCompanyRelations(db, companyId) });
    } catch {
      res.status(409).json({ error: 'Technology already recorded for this company' });
    }
  });

  app.post('/api/companies/:id/sources', requireAuth, (req, res) => {
    const companyId = Number(req.params.id);
    if (!db.prepare('SELECT id FROM companies WHERE id = ?').get(companyId)) {
      res.status(404).json({ error: 'Company not found' });
      return;
    }
    const urlCheck = validatePublicHttpUrl(String(req.body?.url || ''));
    if (!urlCheck.valid) {
      res.status(400).json({ error: urlCheck.error });
      return;
    }
    const status = req.body?.verificationStatus ?? 'verified';
    const verifiedAt = status === 'verified' ? new Date().toISOString() : null;
    db.prepare(`
      INSERT OR IGNORE INTO research_sources (company_id, url, source_type, title, claim_summary, verification_status, verified_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      companyId,
      urlCheck.normalizedUrl!,
      String(req.body?.sourceType || 'company_website'),
      String(req.body?.title || 'Research Source'),
      String(req.body?.claimSummary || ''),
      status,
      verifiedAt,
    );
    if (status === 'verified') {
      db.prepare(
        "UPDATE companies SET research_status = 'researched', last_verified_at = COALESCE(last_verified_at, ?) WHERE id = ?",
      ).run(verifiedAt, companyId);
    }
    rescoreCompanyAndPersist(db, companyId);
    res.status(201).json({ ...getCompanyRelations(db, companyId) });
  });

  // Buyer Personas & Contacts
  app.get('/api/personas', requireAuth, (req, res) => {
    const companyId = req.query.companyId ? Number(req.query.companyId) : null;
    const rows = (companyId
      ? db
          .prepare(
            `SELECT bp.*, c.name as company_name FROM buyer_personas bp
             JOIN companies c ON c.id = bp.company_id
             WHERE bp.company_id = ?
             ORDER BY bp.relevance_score DESC`,
          )
          .all(companyId)
      : db
          .prepare(
            `SELECT bp.*, c.name as company_name FROM buyer_personas bp
             JOIN companies c ON c.id = bp.company_id
             ORDER BY bp.relevance_score DESC, bp.id ASC`,
          )
          .all()) as Array<Record<string, unknown>>;
    res.json({ items: rows.map(mapPersona) });
  });

  app.post('/api/personas', requireAuth, (req, res) => {
    const b = req.body || {};
    const companyId = Number(b.companyId);
    const jobTitle = typeof b.jobTitle === 'string' ? b.jobTitle.trim() : '';
    if (!companyId || !jobTitle) {
      res.status(400).json({ error: 'companyId and jobTitle are required' });
      return;
    }
    const company = db.prepare('SELECT website FROM companies WHERE id = ?').get(companyId) as
      | { website?: string }
      | undefined;
    if (!company) {
      res.status(404).json({ error: 'Company not found' });
      return;
    }
    const duplicate = db
      .prepare('SELECT id FROM buyer_personas WHERE company_id = ? AND lower(job_title) = lower(?)')
      .get(companyId, jobTitle);
    if (duplicate) {
      res.status(409).json({ error: `Persona "${jobTitle}" is already mapped for this company` });
      return;
    }

    const result = db
      .prepare(`
        INSERT INTO buyer_personas (
          company_id, job_title, department, decision_authority, technical_responsibilities,
          business_priorities, pain_points, product_relevance, relevance_score, verification_status, source_url
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        companyId,
        jobTitle,
        String(b.department || 'Engineering'),
        String(b.decisionAuthority || 'Primary Decision Maker'),
        String(b.technicalResponsibilities || 'Architecture and engineering delivery'),
        String(b.businessPriorities || 'Reliability and engineering velocity'),
        String(b.painPoints || 'Production observability and scaling'),
        String(b.productRelevance || 'High strategic alignment'),
        Math.max(0, Math.min(100, Number(b.relevanceScore ?? 85))),
        String(b.verificationStatus || 'ai_inferred'),
        String(b.sourceUrl || company.website || ''),
      );
    const personaId = Number(result.lastInsertRowid);

    // Create role-based contact placeholder unless verified public profile provided
    const contactName =
      typeof b.contactFullName === 'string' && b.contactFullName.trim()
        ? b.contactFullName.trim()
        : `${jobTitle} (Role-Based Persona)`;
    const isRoleBased = !(typeof b.contactFullName === 'string' && b.contactFullName.trim());

    db.prepare(`
      INSERT OR IGNORE INTO contacts (company_id, persona_id, full_name, role_title, is_role_based_placeholder, profile_url, verification_status, source_url, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      companyId,
      personaId,
      contactName,
      jobTitle,
      isRoleBased ? 1 : 0,
      typeof b.profileUrl === 'string' ? b.profileUrl.trim() : '',
      isRoleBased ? 'unverified' : String(b.verificationStatus || 'unverified'),
      String(b.sourceUrl || company.website || ''),
      isRoleBased ? 'Role-based persona placeholder (no personal email fabricated).' : 'Publicly sourced professional contact.',
    );

    rescoreCompanyAndPersist(db, companyId);
    const row = db
      .prepare('SELECT bp.*, c.name as company_name FROM buyer_personas bp JOIN companies c ON c.id = bp.company_id WHERE bp.id = ?')
      .get(personaId) as Record<string, unknown>;
    logActivity(db, req.authUser!.userId, 'persona', personaId, 'persona_created', `Mapped "${jobTitle}" for company #${companyId}`);
    res.status(201).json({ item: mapPersona(row) });
  });

  // Buying Signals
  app.get('/api/signals', requireAuth, (req, res) => {
    const companyId = req.query.companyId ? Number(req.query.companyId) : null;
    const status = typeof req.query.verificationStatus === 'string' ? req.query.verificationStatus : null;
    const signalType = typeof req.query.signalType === 'string' ? req.query.signalType : null;

    let sql = `
      SELECT s.*, c.name as company_name
      FROM company_signals s
      JOIN companies c ON c.id = s.company_id
      WHERE 1=1
    `;
    const params: Array<string | number> = [];
    if (companyId) {
      sql += ' AND s.company_id = ?';
      params.push(companyId);
    }
    if (status && status !== 'all') {
      sql += ' AND s.verification_status = ?';
      params.push(status);
    }
    if (signalType && signalType !== 'all') {
      sql += ' AND s.signal_type = ?';
      params.push(signalType);
    }
    sql += ' ORDER BY s.is_current DESC, COALESCE(s.published_at, s.detected_at) DESC, s.id DESC';
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    res.json({ items: rows.map(mapSignal) });
  });

  app.post('/api/signals', requireAuth, (req, res) => {
    const b = req.body || {};
    const companyId = Number(b.companyId);
    const signalType = typeof b.signalType === 'string' ? b.signalType.trim() : '';
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    const description = typeof b.description === 'string' ? b.description.trim() : '';
    if (!companyId || !signalType || !title || !description) {
      res.status(400).json({ error: 'companyId, signalType, title, and description are required' });
      return;
    }
    if (!db.prepare('SELECT id FROM companies WHERE id = ?').get(companyId)) {
      res.status(404).json({ error: 'Company not found' });
      return;
    }
    const dup = db
      .prepare('SELECT id FROM company_signals WHERE company_id = ? AND signal_type = ? AND lower(title) = lower(?)')
      .get(companyId, signalType, title);
    if (dup) {
      res.status(409).json({ error: 'Duplicate signal already recorded for this company' });
      return;
    }

    // Treat signals older than 365 days as non-current
    const publishedAt = typeof b.publishedAt === 'string' && b.publishedAt.trim() ? b.publishedAt.trim() : null;
    let isCurrent = b.isCurrent !== undefined ? Boolean(b.isCurrent) : true;
    if (publishedAt) {
      const pubTime = Date.parse(publishedAt);
      if (Number.isFinite(pubTime) && Date.now() - pubTime > 365 * 24 * 60 * 60 * 1000) {
        isCurrent = false;
      }
    }

    const result = db
      .prepare(`
        INSERT INTO company_signals (
          company_id, signal_type, title, description, source_url, published_at,
          verification_status, relevance_score, is_current
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        companyId,
        signalType,
        title,
        description,
        typeof b.sourceUrl === 'string' ? b.sourceUrl.trim() : '',
        publishedAt,
        String(b.verificationStatus || 'unverified'),
        Math.max(0, Math.min(100, Number(b.relevanceScore ?? 75))),
        isCurrent ? 1 : 0,
      );

    rescoreCompanyAndPersist(db, companyId);
    const row = db
      .prepare('SELECT s.*, c.name as company_name FROM company_signals s JOIN companies c ON c.id = s.company_id WHERE s.id = ?')
      .get(Number(result.lastInsertRowid)) as Record<string, unknown>;
    logActivity(db, req.authUser!.userId, 'signal', Number(result.lastInsertRowid), 'signal_created', `Logged signal "${title}"`);
    res.status(201).json({ item: mapSignal(row) });
  });

  // Lead Scoring configuration & re-scoring
  app.get('/api/scoring/weights', requireAuth, (_req, res) => {
    res.json({ weights: getScoringWeights(db), defaultWeights: DEFAULT_SCORING_WEIGHTS });
  });

  app.put('/api/scoring/weights', requireAuth, (req, res) => {
    const weights = req.body?.weights as ScoringWeights;
    const validation = validateScoringWeights(weights);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }
    db.prepare(
      "INSERT INTO app_settings (key, value_json, updated_at) VALUES ('scoring_weights', ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
    ).run(JSON.stringify(weights));

    // Re-score all companies under new weights
    const companyIds = db.prepare('SELECT id FROM companies').all() as Array<{ id: number }>;
    for (const row of companyIds) {
      rescoreCompanyAndPersist(db, row.id, undefined, weights);
    }
    logActivity(db, req.authUser!.userId, 'scoring', null, 'weights_updated', `Updated scoring weights and re-scored ${companyIds.length} accounts`);
    res.json({ weights, rescoredCount: companyIds.length });
  });

  app.post('/api/companies/:id/rescore', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const icpId = req.body?.icpProfileId ? Number(req.body.icpProfileId) : undefined;
    const score = rescoreCompanyAndPersist(db, id, icpId);
    if (!score) {
      res.status(404).json({ error: 'Company not found' });
      return;
    }
    logActivity(db, req.authUser!.userId, 'lead_score', score.id, 'company_rescored', `Re-scored company #${id}: ${score.totalScore}/100 (${score.priorityCategory})`);
    res.json({ score });
  });

  // AI Company Research Assistant (rate-limited)
  app.post('/api/companies/:id/assistant', requireAuth, async (req, res) => {
    const limit = aiRateLimiter.check(`user:${req.authUser!.userId}`);
    if (!limit.allowed) {
      res.status(429).json({ error: `Rate limit exceeded. Retry in ${limit.retryAfterSeconds}s.` });
      return;
    }
    const id = Number(req.params.id);
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question || question.length > 1000) {
      res.status(400).json({ error: 'Question (1-1000 characters) is required' });
      return;
    }
    const rel = getCompanyRelations(db, id);
    if (!rel) {
      res.status(404).json({ error: 'Company not found' });
      return;
    }
    const icp = getDefaultIcpProfile(db);
    const icpMatch = icp
      ? evaluateCompanyAgainstIcp(rel.company, icp, rel.technologies, rel.signals)
      : null;

    const answer = await answerCompanyResearchQuestion(question, {
      company: rel.company,
      technologies: rel.technologies,
      signals: rel.signals,
      personas: rel.personas,
      sources: rel.sources,
      latestScore: rel.latestScore,
      icpMatch,
    });

    logActivity(db, req.authUser!.userId, 'ai_assistant', id, 'research_question', `Asked research question on ${rel.company.name}`);
    res.json({ answer });
  });

  // Outbound Playbooks
  app.get('/api/playbooks', requireAuth, (req, res) => {
    const companyId = req.query.companyId ? Number(req.query.companyId) : null;
    const rows = (companyId
      ? db
          .prepare(
            `SELECT p.*, c.name as company_name FROM gtm_playbooks p
             JOIN companies c ON c.id = p.company_id
             WHERE p.company_id = ?
             ORDER BY p.updated_at DESC`,
          )
          .all(companyId)
      : db
          .prepare(
            `SELECT p.*, c.name as company_name FROM gtm_playbooks p
             JOIN companies c ON c.id = p.company_id
             ORDER BY p.updated_at DESC`,
          )
          .all()) as Array<Record<string, unknown>>;
    res.json({ items: rows.map(mapPlaybook) });
  });

  app.post('/api/companies/:id/playbook/generate', requireAuth, async (req, res) => {
    const limit = aiRateLimiter.check(`user:${req.authUser!.userId}`);
    if (!limit.allowed) {
      res.status(429).json({ error: `Rate limit exceeded. Retry in ${limit.retryAfterSeconds}s.` });
      return;
    }
    const companyId = Number(req.params.id);
    const rel = getCompanyRelations(db, companyId);
    if (!rel) {
      res.status(404).json({ error: 'Company not found' });
      return;
    }
    const personaId = req.body?.personaId ? Number(req.body.personaId) : null;
    const persona = personaId ? rel.personas.find((p) => p.id === personaId) ?? null : rel.personas[0] ?? null;
    const icp = getDefaultIcpProfile(db);
    const icpMatch = icp
      ? evaluateCompanyAgainstIcp(rel.company, icp, rel.technologies, rel.signals)
      : null;

    const draft = await generateOutboundPlaybook(
      {
        company: rel.company,
        technologies: rel.technologies,
        signals: rel.signals,
        personas: rel.personas,
        sources: rel.sources,
        latestScore: rel.latestScore,
        icpMatch,
      },
      persona,
      icp?.id ?? null,
      typeof req.body?.productContext === 'string' ? req.body.productContext.trim() : undefined,
    );

    const inserted = db
      .prepare(`
        INSERT INTO gtm_playbooks (
          company_id, icp_profile_id, persona_id, persona_title, outreach_angle,
          business_problem_hypothesis, technical_pain_hypothesis, product_positioning,
          value_proposition, cold_email_subject, cold_email_body, linkedin_connection_draft,
          linkedin_followup_draft, second_followup_email, final_followup_message, suggested_cta,
          verified_facts_used_json, labeled_hypotheses_json, source_urls_json,
          generation_provider, approval_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        draft.companyId,
        draft.icpProfileId,
        draft.personaId,
        draft.personaTitle,
        draft.outreachAngle,
        draft.businessProblemHypothesis,
        draft.technicalPainHypothesis,
        draft.productPositioning,
        draft.valueProposition,
        draft.coldEmailSubject,
        draft.coldEmailBody,
        draft.linkedinConnectionDraft,
        draft.linkedinFollowupDraft,
        draft.secondFollowupEmail,
        draft.finalFollowupMessage,
        draft.suggestedCta,
        JSON.stringify(draft.verifiedFactsUsed),
        JSON.stringify(draft.labeledHypotheses),
        JSON.stringify(draft.sourceUrls),
        draft.generationProvider,
        'draft',
      );

    const row = db
      .prepare('SELECT p.*, c.name as company_name FROM gtm_playbooks p JOIN companies c ON c.id = p.company_id WHERE p.id = ?')
      .get(Number(inserted.lastInsertRowid)) as Record<string, unknown>;
    logActivity(db, req.authUser!.userId, 'playbook', Number(inserted.lastInsertRowid), 'playbook_generated', `Generated outbound playbook for ${rel.company.name}`);
    res.status(201).json({ item: mapPlaybook(row) });
  });

  app.put('/api/playbooks/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM gtm_playbooks WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Playbook not found' });
      return;
    }
    const b = req.body || {};
    db.prepare(`
      UPDATE gtm_playbooks SET
        outreach_angle = ?, business_problem_hypothesis = ?, technical_pain_hypothesis = ?,
        product_positioning = ?, value_proposition = ?, cold_email_subject = ?,
        cold_email_body = ?, linkedin_connection_draft = ?, linkedin_followup_draft = ?,
        second_followup_email = ?, final_followup_message = ?, suggested_cta = ?,
        approval_status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ?
    `).run(
      String(b.outreachAngle ?? existing.outreach_angle),
      String(b.businessProblemHypothesis ?? existing.business_problem_hypothesis),
      String(b.technicalPainHypothesis ?? existing.technical_pain_hypothesis),
      String(b.productPositioning ?? existing.product_positioning),
      String(b.valueProposition ?? existing.value_proposition),
      String(b.coldEmailSubject ?? existing.cold_email_subject),
      String(b.coldEmailBody ?? existing.cold_email_body),
      String(b.linkedinConnectionDraft ?? existing.linkedin_connection_draft),
      String(b.linkedinFollowupDraft ?? existing.linkedin_followup_draft),
      String(b.secondFollowupEmail ?? existing.second_followup_email),
      String(b.finalFollowupMessage ?? existing.final_followup_message),
      String(b.suggestedCta ?? existing.suggested_cta),
      b.approvalStatus === 'approved' ? 'approved' : b.approvalStatus === 'draft' ? 'draft' : String(existing.approval_status),
      id,
    );
    const row = db
      .prepare('SELECT p.*, c.name as company_name FROM gtm_playbooks p JOIN companies c ON c.id = p.company_id WHERE p.id = ?')
      .get(id) as Record<string, unknown>;
    logActivity(db, req.authUser!.userId, 'playbook', id, 'playbook_updated', `Updated playbook #${id} (${String(row.approval_status)})`);
    res.json({ item: mapPlaybook(row) });
  });

  // Outbound Campaigns & Messages
  app.get('/api/campaigns', requireAuth, (_req, res) => {
    const rows = db
      .prepare(`
        SELECT oc.*, icp.name as icp_profile_name,
          (SELECT COUNT(*) FROM outbound_messages m WHERE m.campaign_id = oc.id) as message_count,
          (SELECT COUNT(*) FROM outbound_messages m WHERE m.campaign_id = oc.id AND m.status = 'approved') as approved_count
        FROM outbound_campaigns oc
        LEFT JOIN icp_profiles icp ON icp.id = oc.icp_profile_id
        ORDER BY oc.updated_at DESC, oc.id DESC
      `)
      .all() as Array<Record<string, unknown>>;
    res.json({ items: rows.map(mapCampaign) });
  });

  app.get('/api/campaigns/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const row = db
      .prepare(`
        SELECT oc.*, icp.name as icp_profile_name
        FROM outbound_campaigns oc
        LEFT JOIN icp_profiles icp ON icp.id = oc.icp_profile_id
        WHERE oc.id = ?
      `)
      .get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Campaign not found' });
      return;
    }
    const messages = db
      .prepare(`
        SELECT m.*, c.name as company_name, bp.job_title as persona_title
        FROM outbound_messages m
        JOIN companies c ON c.id = m.company_id
        LEFT JOIN buyer_personas bp ON bp.id = m.persona_id
        WHERE m.campaign_id = ?
        ORDER BY m.company_id ASC, m.id ASC
      `)
      .all(id) as Array<Record<string, unknown>>;
    res.json({ campaign: mapCampaign(row), messages: messages.map(mapOutboundMessage) });
  });

  app.post('/api/campaigns', requireAuth, async (req, res) => {
    const b = req.body || {};
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    const objective = typeof b.objective === 'string' ? b.objective.trim() : '';
    const targetCompanyIds: number[] = Array.isArray(b.targetCompanyIds)
      ? b.targetCompanyIds.map(Number).filter(Number.isFinite)
      : [];
    const targetPersonaIds: number[] = Array.isArray(b.targetPersonaIds)
      ? b.targetPersonaIds.map(Number).filter(Number.isFinite)
      : [];

    if (!name || !objective || targetCompanyIds.length === 0) {
      res.status(400).json({ error: 'Campaign name, objective, and at least 1 target company are required' });
      return;
    }

    const result = db
      .prepare(`
        INSERT INTO outbound_campaigns (
          name, objective, icp_profile_id, status, target_company_ids_json,
          target_persona_ids_json, follow_up_reminder_date, notes, created_by_user_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        name,
        objective,
        b.icpProfileId ? Number(b.icpProfileId) : null,
        String(b.status || 'Draft'),
        JSON.stringify(targetCompanyIds),
        JSON.stringify(targetPersonaIds),
        b.followUpReminderDate ? String(b.followUpReminderDate) : null,
        String(b.notes ?? ''),
        req.authUser!.userId,
      );
    const campaignId = Number(result.lastInsertRowid);

    // Auto-populate outbound message drafts for each target company from latest playbook or deterministic generator
    const insertMsg = db.prepare(`
      INSERT INTO outbound_messages (campaign_id, company_id, persona_id, channel, subject, body, status, notes)
      VALUES (?, ?, ?, ?, ?, ?, 'draft', ?)
    `);

    for (const cid of targetCompanyIds) {
      const existingPb = db
        .prepare('SELECT * FROM gtm_playbooks WHERE company_id = ? ORDER BY updated_at DESC LIMIT 1')
        .get(cid) as Record<string, unknown> | undefined;

      if (existingPb) {
        insertMsg.run(
          campaignId,
          cid,
          existingPb.persona_id ? Number(existingPb.persona_id) : null,
          'cold_email',
          String(existingPb.cold_email_subject),
          String(existingPb.cold_email_body),
          'Linked from saved company playbook',
        );
        insertMsg.run(
          campaignId,
          cid,
          existingPb.persona_id ? Number(existingPb.persona_id) : null,
          'linkedin_connect',
          'LinkedIn Connection Request',
          String(existingPb.linkedin_connection_draft),
          'Linked from saved company playbook',
        );
      } else {
        const rel = getCompanyRelations(db, cid);
        if (rel) {
          const draft = await generateOutboundPlaybook(
            {
              company: rel.company,
              technologies: rel.technologies,
              signals: rel.signals,
              personas: rel.personas,
              sources: rel.sources,
              latestScore: rel.latestScore,
              icpMatch: null,
            },
            rel.personas[0] ?? null,
            b.icpProfileId ? Number(b.icpProfileId) : null,
          );
          insertMsg.run(
            campaignId,
            cid,
            draft.personaId,
            'cold_email',
            draft.coldEmailSubject,
            draft.coldEmailBody,
            'Auto-generated campaign draft',
          );
          insertMsg.run(
            campaignId,
            cid,
            draft.personaId,
            'linkedin_connect',
            'LinkedIn Connection Request',
            draft.linkedinConnectionDraft,
            'Auto-generated campaign draft',
          );
        }
      }
    }

    const row = db.prepare('SELECT * FROM outbound_campaigns WHERE id = ?').get(campaignId) as Record<string, unknown>;
    logActivity(db, req.authUser!.userId, 'campaign', campaignId, 'campaign_created', `Created campaign "${name}" with ${targetCompanyIds.length} account(s)`);
    res.status(201).json({ item: mapCampaign(row) });
  });

  app.put('/api/campaigns/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM outbound_campaigns WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Campaign not found' });
      return;
    }
    const b = req.body || {};
    db.prepare(`
      UPDATE outbound_campaigns SET
        name = ?, objective = ?, status = ?, follow_up_reminder_date = ?, notes = ?,
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ?
    `).run(
      b.name ?? existing.name,
      b.objective ?? existing.objective,
      b.status ?? existing.status,
      b.followUpReminderDate !== undefined ? b.followUpReminderDate : existing.follow_up_reminder_date,
      b.notes !== undefined ? b.notes : existing.notes,
      id,
    );
    const row = db.prepare('SELECT * FROM outbound_campaigns WHERE id = ?').get(id) as Record<string, unknown>;
    logActivity(db, req.authUser!.userId, 'campaign', id, 'campaign_updated', `Campaign "${String(row.name)}" moved to ${String(row.status)}`);
    res.json({ item: mapCampaign(row) });
  });

  app.put('/api/messages/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM outbound_messages WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Message not found' });
      return;
    }
    const b = req.body || {};
    db.prepare(`
      UPDATE outbound_messages SET
        subject = ?, body = ?, status = ?, notes = ?,
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ?
    `).run(
      b.subject !== undefined ? String(b.subject) : String(existing.subject),
      b.body !== undefined ? String(b.body) : String(existing.body),
      b.status ?? existing.status,
      b.notes !== undefined ? String(b.notes) : String(existing.notes),
      id,
    );
    const row = db
      .prepare('SELECT m.*, c.name as company_name, bp.job_title as persona_title FROM outbound_messages m JOIN companies c ON c.id = m.company_id LEFT JOIN buyer_personas bp ON bp.id = m.persona_id WHERE m.id = ?')
      .get(id) as Record<string, unknown>;
    logActivity(db, req.authUser!.userId, 'outbound_message', id, 'message_updated', `Updated ${String(row.channel)} draft status to ${String(row.status)}`);
    res.json({ item: mapOutboundMessage(row) });
  });

  // CSV Exports & Playbook Report
  app.get('/api/exports/:kind', requireAuth, (req, res) => {
    const kind = req.params.kind;
    let filename = `${kind}.csv`;
    let csv = '';

    if (kind === 'companies') {
      const companies = listCompaniesWithScores(db, { page: 1, pageSize: 500 }).items;
      csv = serializeToCsv(
        ['id', 'name', 'website', 'industry', 'aiCategory', 'companyStage', 'employeeRange', 'geography', 'icpMatchPercentage', 'latestScore', 'priorityCategory', 'researchStatus', 'dataOrigin', 'isDemoData', 'lastVerifiedAt'],
        companies.map((c) => ({ ...c })),
      );
    } else if (kind === 'scores') {
      const rows = db
        .prepare(`
          SELECT ls.company_id, c.name as company_name, ls.total_score, ls.confidence_score, ls.priority_category,
            ls.unverified_criteria_count, ls.missing_criteria_count, ls.scored_at, c.is_demo_data
          FROM lead_scores ls
          JOIN companies c ON c.id = ls.company_id
          WHERE ls.id IN (SELECT MAX(id) FROM lead_scores GROUP BY company_id)
          ORDER BY ls.total_score DESC
        `)
        .all() as Array<Record<string, unknown>>;
      csv = serializeToCsv(
        ['company_id', 'company_name', 'total_score', 'confidence_score', 'priority_category', 'unverified_criteria_count', 'missing_criteria_count', 'is_demo_data', 'scored_at'],
        rows,
      );
    } else if (kind === 'personas') {
      const rows = db
        .prepare(`
          SELECT bp.id, c.name as company_name, bp.job_title, bp.department, bp.decision_authority,
            bp.relevance_score, bp.verification_status, bp.pain_points, bp.source_url
          FROM buyer_personas bp
          JOIN companies c ON c.id = bp.company_id
          ORDER BY bp.relevance_score DESC
        `)
        .all() as Array<Record<string, unknown>>;
      csv = serializeToCsv(
        ['id', 'company_name', 'job_title', 'department', 'decision_authority', 'relevance_score', 'verification_status', 'pain_points', 'source_url'],
        rows,
      );
    } else if (kind === 'signals') {
      const rows = db
        .prepare(`
          SELECT s.id, c.name as company_name, s.signal_type, s.title, s.description,
            s.verification_status, s.relevance_score, s.published_at, s.detected_at, s.source_url
          FROM company_signals s
          JOIN companies c ON c.id = s.company_id
          ORDER BY s.detected_at DESC
        `)
        .all() as Array<Record<string, unknown>>;
      csv = serializeToCsv(
        ['id', 'company_name', 'signal_type', 'title', 'description', 'verification_status', 'relevance_score', 'published_at', 'detected_at', 'source_url'],
        rows,
      );
    } else if (kind === 'campaigns') {
      const rows = db
        .prepare(`
          SELECT oc.id as campaign_id, oc.name as campaign_name, oc.status as campaign_status,
            c.name as company_name, m.channel, m.subject, m.body, m.status as message_status
          FROM outbound_campaigns oc
          LEFT JOIN outbound_messages m ON m.campaign_id = oc.id
          LEFT JOIN companies c ON c.id = m.company_id
          ORDER BY oc.id DESC, m.id ASC
        `)
        .all() as Array<Record<string, unknown>>;
      csv = serializeToCsv(
        ['campaign_id', 'campaign_name', 'campaign_status', 'company_name', 'channel', 'subject', 'body', 'message_status'],
        rows,
      );
    } else if (kind === 'playbook-report') {
      const companyId = req.query.companyId ? Number(req.query.companyId) : null;
      const companies = companyId
        ? [getCompanyRelations(db, companyId)].filter(Boolean)
        : listCompaniesWithScores(db, { page: 1, pageSize: 20 }).items.map((c) => getCompanyRelations(db, c.id)).filter(Boolean);
      const icp = getDefaultIcpProfile(db);
      const report = companies.map((rel) => ({
        company: rel!.company,
        icpMatch: icp ? evaluateCompanyAgainstIcp(rel!.company, icp, rel!.technologies, rel!.signals) : null,
        latestScore: rel!.latestScore,
        personas: rel!.personas,
        signals: rel!.signals,
        sources: rel!.sources,
        playbooks: rel!.playbooks,
      }));
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="gtm_playbook_report.json"');
      res.send(JSON.stringify({ generatedAt: new Date().toISOString(), accounts: report }, null, 2));
      return;
    } else {
      res.status(400).json({ error: `Unsupported export type "${kind}"` });
      return;
    }

    logActivity(db, req.authUser!.userId, 'export', null, 'csv_exported', `Exported ${filename}`);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(`\uFEFF${csv}`);
  });

  // Settings / Demo re-seed
  app.post('/api/settings/reseed', requireAuth, (req, res) => {
    const existingCount = (db.prepare('SELECT COUNT(*) as c FROM companies').get() as { c: number }).c;
    if (existingCount > 0 && req.body?.force !== true) {
      res.json({ seeded: false, companyCount: existingCount, message: 'Database already populated' });
      return;
    }
    if (req.body?.force === true) {
      db.exec('DELETE FROM outbound_messages; DELETE FROM outbound_campaigns; DELETE FROM gtm_playbooks; DELETE FROM lead_scores; DELETE FROM research_sources; DELETE FROM contacts; DELETE FROM buyer_personas; DELETE FROM company_signals; DELETE FROM company_technologies; DELETE FROM company_websites; DELETE FROM companies; DELETE FROM icp_profiles;');
      // Keep existing user accounts intact when resetting workspace accounts
      const existingUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
      if (existingUsers === 0) {
        seedDatabaseIfEmpty(db);
      } else {
        db.exec('DELETE FROM users;');
        seedDatabaseIfEmpty(db);
      }
    } else {
      seedDatabaseIfEmpty(db);
    }
    const newCount = (db.prepare('SELECT COUNT(*) as c FROM companies').get() as { c: number }).c;
    res.json({ seeded: true, companyCount: newCount });
  });

  return app;
}
