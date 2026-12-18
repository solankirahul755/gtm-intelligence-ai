import dotenv from 'dotenv';
import express from 'express';
import path from 'node:path';
import { createExpressApp } from './server/app.ts';
import { getDb } from './server/db.ts';
import { seedDatabaseIfEmpty } from './server/seed.ts';

dotenv.config();

async function startServer() {
  const db = getDb();
  const seedInfo = seedDatabaseIfEmpty(db);
  if (seedInfo.seeded) {
    console.log(`[GTM Intelligence AI] Seeded ${seedInfo.companyCount} target accounts into SQLite.`);
  }

  const app = createExpressApp(db);
  const port = Number(process.env.PORT || 3000);

  const distDir = path.resolve(process.cwd(), 'dist');
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });

  app.listen(port, '0.0.0.0', () => {
    console.log(`[GTM Intelligence AI] Running on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
