import { dbStore } from '../models/store.ts';
import { StatusService } from '../services/StatusService.ts';

let cleanupInterval: ReturnType<typeof setInterval> | null = null;

export function startBackgroundJobs(): void {
  if (cleanupInterval) return;

  // Periodically prune expired 24-hour statuses and expired refresh tokens every 5 minutes
  cleanupInterval = setInterval(async () => {
    try {
      await StatusService.pruneExpiredStatuses();
      const now = Date.now();
      const beforeTokens = dbStore.data.refreshTokens.length;
      dbStore.data.refreshTokens = dbStore.data.refreshTokens.filter(
        (t) => new Date(t.expiresAt).getTime() > now && !t.revokedAt
      );
      if (dbStore.data.refreshTokens.length !== beforeTokens) {
        dbStore.save();
      }
    } catch (err) {
      console.error('Background cleanup job error:', err);
    }
  }, 5 * 60 * 1000);

  cleanupInterval.unref?.();
}

export function stopBackgroundJobs(): void {
  if (cleanupInterval) {
    clearInterval(cleanupInterval);
    cleanupInterval = null;
  }
}
