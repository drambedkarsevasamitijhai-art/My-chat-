import { v4 as uuidv4 } from 'uuid';
import { dbStore } from '../models/store.ts';

export function recordAuditLog(params: {
  userId?: string | null;
  action: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  details?: Record<string, unknown> | null;
}): void {
  dbStore.data.auditLogs.push({
    id: uuidv4(),
    userId: params.userId ?? null,
    action: params.action,
    ipAddress: params.ipAddress ?? null,
    userAgent: params.userAgent ?? null,
    details: params.details ?? null,
    createdAt: new Date().toISOString(),
  });
  // Keep audit log bounded to latest 5000 entries in embedded mode
  if (dbStore.data.auditLogs.length > 5000) {
    dbStore.data.auditLogs = dbStore.data.auditLogs.slice(-5000);
  }
  dbStore.save();
}
