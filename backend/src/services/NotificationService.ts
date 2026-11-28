import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.ts';
import { dbStore } from '../models/store.ts';
import type { NotificationRecord, NotificationType } from '../types/index.ts';

type RealtimeNotificationEmitter = (userId: string, notification: NotificationRecord) => void;

export interface PushProviderAdapter {
  readonly name: string;
  sendPush(params: {
    tokens: string[];
    title: string;
    body: string;
    metadata?: Record<string, unknown> | null;
  }): Promise<void>;
}

class NoopPushAdapter implements PushProviderAdapter {
  public readonly name = 'none';
  async sendPush(): Promise<void> {
    // Provider-independent no-op until PUSH_PROVIDER is configured
  }
}

class WebhookPushAdapter implements PushProviderAdapter {
  public readonly name = 'webhook';
  async sendPush(params: {
    tokens: string[];
    title: string;
    body: string;
    metadata?: Record<string, unknown> | null;
  }): Promise<void> {
    if (!env.push.webhookUrl || params.tokens.length === 0) return;
    try {
      const parsed = new URL(env.push.webhookUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return;
      await fetch(env.push.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(env.push.webhookSecret
            ? { 'X-Push-Secret': env.push.webhookSecret }
            : {}),
        },
        body: JSON.stringify(params),
      });
    } catch (err) {
      console.error('Push webhook dispatch failed:', err);
    }
  }
}

class NotificationServiceImpl {
  private realtimeEmitter: RealtimeNotificationEmitter | null = null;
  private pushAdapter: PushProviderAdapter;

  constructor() {
    this.pushAdapter =
      env.push.provider === 'webhook' ? new WebhookPushAdapter() : new NoopPushAdapter();
  }

  setRealtimeEmitter(emitter: RealtimeNotificationEmitter): void {
    this.realtimeEmitter = emitter;
  }

  getPushAdapterName(): string {
    return this.pushAdapter.name;
  }

  async createAndDispatch(params: {
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    metadata?: Record<string, unknown> | null;
  }): Promise<NotificationRecord> {
    const record: NotificationRecord = {
      id: uuidv4(),
      userId: params.userId,
      type: params.type,
      title: params.title,
      body: params.body,
      metadata: params.metadata ?? null,
      isRead: false,
      createdAt: new Date().toISOString(),
    };

    dbStore.data.notifications.push(record);
    if (dbStore.data.notifications.length > 10000) {
      dbStore.data.notifications = dbStore.data.notifications.slice(-10000);
    }
    dbStore.save();

    // Real-time Socket.IO delivery to connected devices
    this.realtimeEmitter?.(params.userId, record);

    // Optional external push notification adapter (FCM / APNs / Webhook)
    const settings = dbStore.data.userPrivateSettings.find((s) => s.userId === params.userId);
    if (settings?.pushNotificationsEnabled !== false) {
      const tokens = dbStore.data.deviceSessions
        .filter((s) => s.userId === params.userId && !s.revokedAt && s.pushToken)
        .map((s) => s.pushToken as string);

      if (tokens.length > 0) {
        void this.pushAdapter.sendPush({
          tokens,
          title: record.title,
          body: record.body,
          metadata: record.metadata,
        });
      }
    }

    return record;
  }

  async listForUser(userId: string, limit = 50) {
    await dbStore.ensureInitialized();
    const list = dbStore.data.notifications
      .filter((n) => n.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
    const unreadCount = dbStore.data.notifications.filter(
      (n) => n.userId === userId && !n.isRead
    ).length;
    return { notifications: list, unreadCount };
  }

  async markRead(userId: string, notificationId?: string): Promise<void> {
    await dbStore.ensureInitialized();
    for (const n of dbStore.data.notifications) {
      if (n.userId === userId && (!notificationId || n.id === notificationId)) {
        n.isRead = true;
      }
    }
    dbStore.save();
  }
}

export const NotificationService = new NotificationServiceImpl();
