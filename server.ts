import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createExpressApp } from './backend/src/app.ts';
import { env } from './backend/src/config/env.ts';
import { startBackgroundJobs } from './backend/src/jobs/cleanupJobs.ts';
import { attachSocketServer } from './backend/src/sockets/index.ts';

async function bootstrap() {
  const app = createExpressApp();
  const httpServer = http.createServer(app);

  // Attach authenticated Socket.IO real-time server on the same HTTP port
  attachSocketServer(httpServer);
  startBackgroundJobs();

  const distDir = path.resolve(process.cwd(), 'dist');

  if (!env.isProduction) {
    // Development mode: mount Vite dev middleware so Preview loads immediately on 0.0.0.0:3000
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(env.port, '0.0.0.0', () => {
    console.log(`VerveChat server listening on http://0.0.0.0:${env.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
