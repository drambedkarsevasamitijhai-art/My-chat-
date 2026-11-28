import { v4 as uuidv4 } from 'uuid';
import { dbStore } from '../models/store.ts';
import type { StatusType, VisibilityScope } from '../types/index.ts';
import { Errors } from '../utils/errors.ts';
import { buildPublicUser } from './AuthService.ts';
import { ChatService } from './ChatService.ts';
import { MessageService } from './MessageService.ts';
import { NotificationService } from './NotificationService.ts';
import { UserService } from './UserService.ts';

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

class StatusServiceImpl {
  async pruneExpiredStatuses(): Promise<number> {
    await dbStore.ensureInitialized();
    const now = Date.now();
    const beforeCount = dbStore.data.statuses.length;
    const expiredIds = new Set(
      dbStore.data.statuses
        .filter((s) => new Date(s.expiresAt).getTime() <= now)
        .map((s) => s.id)
    );
    if (expiredIds.size === 0) return 0;

    dbStore.data.statuses = dbStore.data.statuses.filter((s) => !expiredIds.has(s.id));
    dbStore.data.statusViews = dbStore.data.statusViews.filter(
      (v) => !expiredIds.has(v.statusId)
    );
    dbStore.save();
    return beforeCount - dbStore.data.statuses.length;
  }

  async getActiveStatuses(viewerId: string) {
    await this.pruneExpiredStatuses();
    const now = Date.now();

    return dbStore.data.statuses
      .filter((s) => {
        if (new Date(s.expiresAt).getTime() <= now) return false;
        if (s.userId === viewerId) return true;
        if (UserService.isBlockedEitherWay(viewerId, s.userId)) return false;
        if (s.privacy === 'NOBODY') return false;
        if (s.privacy === 'FRIENDS') return UserService.isFriend(viewerId, s.userId);
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((s) => {
        const owner = dbStore.data.users.find((u) => u.id === s.userId);
        const media = s.mediaFileId
          ? dbStore.data.mediaFiles.find((f) => f.id === s.mediaFileId)
          : null;
        const views = dbStore.data.statusViews.filter((v) => v.statusId === s.id);
        const viewers =
          s.userId === viewerId
            ? views
                .map((v) => {
                  const vu = dbStore.data.users.find((u) => u.id === v.viewerId);
                  return vu
                    ? {
                        viewedAt: v.viewedAt,
                        user: buildPublicUser(vu, {
                          isFriend: UserService.isFriend(viewerId, vu.id),
                        }),
                      }
                    : null;
                })
                .filter(Boolean)
            : [];

        return {
          id: s.id,
          userId: s.userId,
          user: owner
            ? buildPublicUser(owner, {
                includePrivate: owner.id === viewerId,
                isFriend: UserService.isFriend(viewerId, owner.id),
              })
            : null,
          type: s.type,
          text: s.text,
          caption: s.caption,
          backgroundColor: s.backgroundColor,
          fontStyle: s.fontStyle,
          mediaUrl: media ? `/api/media/${media.id}` : null,
          privacy: s.privacy,
          createdAt: s.createdAt,
          expiresAt: s.expiresAt,
          viewCount: views.length,
          hasViewed: views.some((v) => v.viewerId === viewerId),
          viewers,
        };
      });
  }

  async createStatus(
    userId: string,
    input: {
      type: StatusType;
      text?: string;
      caption?: string;
      backgroundColor?: string;
      fontStyle?: string;
      mediaFileId?: string | null;
      privacy?: VisibilityScope;
    }
  ) {
    await dbStore.ensureInitialized();
    if (input.type === 'TEXT' && !input.text?.trim()) {
      throw Errors.badRequest('Text content is required for a text status.');
    }
    if ((input.type === 'IMAGE' || input.type === 'VIDEO') && !input.mediaFileId) {
      throw Errors.badRequest('Uploaded media file is required for photo/video status.');
    }
    if (input.mediaFileId) {
      const media = dbStore.data.mediaFiles.find((f) => f.id === input.mediaFileId);
      if (!media || media.ownerId !== userId) {
        throw Errors.forbidden('Invalid or unauthorized media file.');
      }
    }

    const now = Date.now();
    const record = {
      id: uuidv4(),
      userId,
      type: input.type,
      text: input.text?.trim() || null,
      caption: input.caption?.trim() || null,
      backgroundColor: input.backgroundColor || '#0A7E5A',
      fontStyle: input.fontStyle || 'display',
      mediaFileId: input.mediaFileId ?? null,
      privacy: input.privacy || 'FRIENDS',
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + TWENTY_FOUR_HOURS_MS).toISOString(),
    };

    dbStore.data.statuses.push(record);
    dbStore.save();

    const owner = dbStore.data.users.find((u) => u.id === userId);
    const friendIds = dbStore.data.friendships
      .filter((f) => f.userAId === userId || f.userBId === userId)
      .map((f) => (f.userAId === userId ? f.userBId : f.userAId));

    if (owner && record.privacy !== 'NOBODY') {
      for (const friendId of friendIds) {
        await NotificationService.createAndDispatch({
          userId: friendId,
          type: 'STATUS_UPDATE',
          title: `${owner.fullName} posted a status`,
          body: record.text || record.caption || `Shared a new ${record.type.toLowerCase()} update`,
          metadata: { statusId: record.id, userId },
        });
      }
    }

    return record;
  }

  async markViewed(statusId: string, viewerId: string) {
    await dbStore.ensureInitialized();
    const status = dbStore.data.statuses.find((s) => s.id === statusId);
    if (!status) throw Errors.notFound('Status not found or expired.');
    if (status.userId === viewerId) return;

    const already = dbStore.data.statusViews.some(
      (v) => v.statusId === statusId && v.viewerId === viewerId
    );
    if (!already) {
      dbStore.data.statusViews.push({
        id: uuidv4(),
        statusId,
        viewerId,
        viewedAt: new Date().toISOString(),
      });
      dbStore.save();
    }
  }

  async replyToStatus(statusId: string, senderId: string, text: string) {
    await dbStore.ensureInitialized();
    const status = dbStore.data.statuses.find((s) => s.id === statusId);
    if (!status) throw Errors.notFound('Status not found or expired.');
    if (status.userId === senderId) {
      throw Errors.badRequest('You cannot reply to your own status.');
    }

    const conv = await ChatService.getOrCreateDirectConversation(senderId, status.userId);
    const snippet = status.text || status.caption || `[${status.type} status]`;
    const msg = await MessageService.sendMessage(senderId, {
      conversationId: conv.id,
      type: 'TEXT',
      body: `Replied to status ("${snippet.slice(0, 60)}"): ${text.trim()}`,
    });

    return { conversationId: conv.id, message: msg };
  }

  async deleteStatus(statusId: string, userId: string): Promise<void> {
    await dbStore.ensureInitialized();
    const status = dbStore.data.statuses.find((s) => s.id === statusId);
    if (!status) throw Errors.notFound('Status not found.');
    if (status.userId !== userId) {
      throw Errors.forbidden('You can only delete your own status updates.');
    }

    dbStore.data.statuses = dbStore.data.statuses.filter((s) => s.id !== statusId);
    dbStore.data.statusViews = dbStore.data.statusViews.filter(
      (v) => v.statusId !== statusId
    );
    dbStore.save();
  }
}

export const StatusService = new StatusServiceImpl();
