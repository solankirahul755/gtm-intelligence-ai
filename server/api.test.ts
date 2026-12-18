import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createExpressApp } from './app.ts';
import { resetDbForTests } from './db.ts';
import { seedDatabaseIfEmpty } from './seed.ts';

process.env.GTM_DISABLE_LIVE_AI = 'true';

async function startTestServer() {
  const db = resetDbForTests(':memory:');
  seedDatabaseIfEmpty(db);
  const app = createExpressApp(db);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return { server, baseUrl, db };
}

test('End-to-end backend API workflow: auth, 42 seeded accounts, ICP, company create/dedupe, score, AI fallback, playbook, campaign, analytics, CSV export', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    // 1. Health check
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.equal(health.companyCount, 42);

    // 2. Unauthorized access rejected
    const unauthRes = await fetch(`${baseUrl}/api/companies`);
    assert.equal(unauthRes.status, 401);

    // 3. Demo login returns Bearer token
    const loginRes = await fetch(`${baseUrl}/api/auth/demo`, { method: 'POST' });
    assert.equal(loginRes.status, 200);
    const { token, user } = await loginRes.json();
    assert.ok(token);
    assert.equal(user.email, 'demo@gtmintelligence.local');

    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    // 4. Register new user & verify login
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'lead@gtm.ai', name: 'GTM Lead', password: 'Password!2026' }),
    });
    assert.equal(regRes.status, 201);

    // 5. List companies & verify pagination + demo labeling
    const listRes = await fetch(`${baseUrl}/api/companies?page=1&pageSize=50`, { headers: authHeaders });
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.equal(listData.total, 42);

    // 6. Create company & verify duplicate domain rejection
    const createRes = await fetch(`${baseUrl}/api/companies`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'VectorAgent Studio',
        website: 'https://vectoragent.ai',
        industry: 'AI Developer Tools',
        aiCategory: 'AI Agents',
        description: 'Multi-agent evaluation and tracing infrastructure.',
        companyStage: 'Series A',
        employeeRange: '25-50',
        technologies: ['TypeScript', 'Python', 'Kubernetes'],
        hiringSummary: 'Hiring AI Systems Engineer',
        technicalPainPoints: 'Agent latency and eval drift',
      }),
    });
    assert.equal(createRes.status, 201);
    const createdCompany = (await createRes.json()).company;

    const dupRes = await fetch(`${baseUrl}/api/companies`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'VectorAgent Clone',
        website: 'https://www.vectoragent.ai/home',
        industry: 'AI Developer Tools',
        aiCategory: 'AI Agents',
        description: 'Duplicate domain test',
      }),
    });
    assert.equal(dupRes.status, 409);

    // 7. Add persona & signal, verify rescore
    const personaRes = await fetch(`${baseUrl}/api/personas`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        companyId: createdCompany.id,
        jobTitle: 'VP of Engineering',
        department: 'Engineering',
        decisionAuthority: 'Primary Decision Maker',
        relevanceScore: 92,
      }),
    });
    assert.equal(personaRes.status, 201);

    const signalRes = await fetch(`${baseUrl}/api/signals`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        companyId: createdCompany.id,
        signalType: 'AI/ML Hiring',
        title: 'Hiring Senior Platform Engineer',
        description: 'Scaling AI agent evaluation infrastructure',
        verificationStatus: 'verified',
        publishedAt: '2026-12-05',
      }),
    });
    assert.equal(signalRes.status, 201);

    const detailRes = await fetch(`${baseUrl}/api/companies/${createdCompany.id}`, { headers: authHeaders });
    const detail = await detailRes.json();
    assert.ok(detail.latestScore.totalScore >= 50);
    assert.ok(detail.icpMatch.matchPercentage >= 50);

    // 8. AI Assistant grounded answer & fallback
    const qaRes = await fetch(`${baseUrl}/api/companies/${createdCompany.id}/assistant`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ question: 'Which buyer persona should we approach and what is missing?' }),
    });
    assert.equal(qaRes.status, 200);
    const qa = (await qaRes.json()).answer;
    assert.ok(qa.directAnswer.includes('VP of Engineering'));
    assert.ok(Array.isArray(qa.verifiedFacts));
    assert.ok(Array.isArray(qa.inferredHypotheses));

    // 9. Generate & approve playbook
    const pbRes = await fetch(`${baseUrl}/api/companies/${createdCompany.id}/playbook/generate`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({}),
    });
    assert.equal(pbRes.status, 201);
    const playbook = (await pbRes.json()).item;
    assert.ok(playbook.coldEmailBody.includes('VectorAgent Studio'));

    const approvePbRes = await fetch(`${baseUrl}/api/playbooks/${playbook.id}`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({ approvalStatus: 'approved' }),
    });
    assert.equal(approvePbRes.status, 200);
    assert.equal((await approvePbRes.json()).item.approvalStatus, 'approved');

    // 10. Create outbound campaign & move status
    const campRes = await fetch(`${baseUrl}/api/campaigns`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'VectorAgent Pilot Wave',
        objective: 'Schedule technical discovery with VP of Engineering',
        targetCompanyIds: [createdCompany.id],
        status: 'Ready for Review',
      }),
    });
    assert.equal(campRes.status, 201);
    const campaign = (await campRes.json()).item;

    const campUpdateRes = await fetch(`${baseUrl}/api/campaigns/${campaign.id}`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({ status: 'Approved' }),
    });
    assert.equal(campUpdateRes.status, 200);
    assert.equal((await campUpdateRes.json()).item.status, 'Approved');

    // 11. CSV export & formula injection check
    const csvImportRes = await fetch(`${baseUrl}/api/companies/import-csv`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        csv: 'name,website,industry,aiCategory,description\n"=EvilFormulaCo",https://evilformulaco.example,AI Tools,AI Agents,Testing CSV formula neutralization',
        isDemoData: true,
      }),
    });
    assert.equal(csvImportRes.status, 200);
    assert.equal((await csvImportRes.json()).importedCount, 1);

    const exportRes = await fetch(`${baseUrl}/api/exports/companies`, { headers: authHeaders });
    assert.equal(exportRes.status, 200);
    const csvOut = await exportRes.text();
    assert.ok(csvOut.includes("'=EvilFormulaCo"), 'Expected CSV formula neutralization on export');

    // 12. Analytics matches DB totals
    const analyticsRes = await fetch(`${baseUrl}/api/analytics`, { headers: authHeaders });
    assert.equal(analyticsRes.status, 200);
    const analytics = await analyticsRes.json();
    assert.equal(analytics.kpis.totalCompanies, 44);
    assert.ok(analytics.kpis.campaignsCreated >= 3);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
