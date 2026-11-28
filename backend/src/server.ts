import http from 'http';
import { createExpressApp } from './app.ts';
import { env } from './config/env.ts';
import { startBackgroundJobs } from './jobs/cleanupJobs.ts';
import { attachSocketServer } from './sockets/index.ts';

export function startStandaloneBackend() {
  const app = createExpressApp();
  const httpServer = http.createServer(app);
  attachSocketServer(httpServer);
  startBackgroundJobs();

  httpServer.listen(env.port, '0.0.0.0', () => {
    console.log(`VerveChat backend listening on http://0.0.0.0:${env.port}`);
  });

  return { app, httpServer };
}
