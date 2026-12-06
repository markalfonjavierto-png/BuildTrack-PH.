import express from 'express';
import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs';
import { initializeDatabase, createDatabaseBackup } from './src/server/db.ts';
import { seedSystemData } from './src/server/seed.ts';
import { authAdminRouter } from './src/server/routes-auth-admin.ts';
import { businessRouter } from './src/server/routes-business.ts';
import { reportsRouter } from './src/server/routes-reports.ts';

dotenv.config();

export function createApp() {
  initializeDatabase();
  seedSystemData();

  const app = express();
  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timezone: 'Asia/Manila', currency: 'PHP' });
  });

  app.use('/api', authAdminRouter);
  app.use('/api', businessRouter);
  app.use('/api', reportsRouter);

  // Error handler for Multer / API exceptions
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('API Error:', err);
    const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 400);
    res.status(status).json({ error: err.message || 'Request processing error' });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Schedule automated daily database backup (24h interval, unref so it doesn't block tests/shutdown)
  const backupTimer = setInterval(() => {
    try {
      createDatabaseBackup('auto');
    } catch (err) {
      console.error('Automated backup error:', err);
    }
  }, 24 * 60 * 60 * 1000);
  backupTimer.unref();

  app.listen(port, '0.0.0.0', () => {
    console.log(`BuildTrack PH running on http://0.0.0.0:${port}`);
  });
}

// Start HTTP server unless imported by test runner
const isTestEnv = process.env.NODE_ENV === 'test' || process.argv.some((a) => a.includes('test'));
if (!isTestEnv) {
  startServer();
}
