import { dbStore } from '../models/store.ts';
import type { PublicUserDTO, UserPrivateSettingsRecord } from '../types/index.ts';
import { Errors } from '../utils/errors.ts';
import { orderUserPair } from '../utils/normalize.ts';
import { buildPublicUser } from './AuthService.ts';

class UserServiceImpl {
  isFriend(userAId: string, userBId: string): boolean {
    const [a, b] = orderUserPair(userAId, userBId);
    return dbStore.data.friendships.some((f) => f.userAId === a && f.userBId === b);
  }

  isBlockedEitherWay(userAId: string, userBId: string): boolean {
    return dbStore.data.blockedUsers.some(
      (b) =>
        (b.blockerId === userAId && b.blockedId === userBId) ||
        (b.blockerId === userBId && b.blockedId === userAId)
    );
  }

  async getMe(userId: string): Promise<PublicUserDTO> {
    await dbStore.ensureInitialized();
    const user = dbStore.data.users.find((u) => u.id === userId);
    if (!user) throw Errors.notFound('User not found');
    return buildPublicUser(user, { includePrivate: true });
  }

  async getPublicProfile(viewerId: string, targetUserId: string): Promise<PublicUserDTO> {
    await dbStore.ensureInitialized();
    const user = dbStore.data.users.find((u) => u.id === targetUserId);
    if (!user) throw Errors.notFound('User not found');
    return buildPublicUser(user, {
      includePrivate: viewerId === targetUserId,
      isFriend: this.isFriend(viewerId, targetUserId),
    });
  }

  async updateProfile(
    userId: string,
    updates: {
      fullName?: string;
      about?: string;
      avatarUrl?: string | null;
      identityPublicKey?: string | null;
    }
  ): Promise<PublicUserDTO> {
    await dbStore.ensureInitialized();
    const user = dbStore.data.users.find((u) => u.id === userId);
    if (!user) throw Errors.notFound('User not found');

    if (updates.fullName !== undefined) user.fullName = updates.fullName.trim();
    if (updates.about !== undefined) user.about = updates.about.trim();
    if (updates.avatarUrl !== undefined) user.avatarUrl = updates.avatarUrl;
    if (updates.identityPublicKey !== undefined) {
      user.identityPublicKey = updates.identityPublicKey;
    }
    user.updatedAt = new Date().toISOString();
    dbStore.save();

    return buildPublicUser(user, { includePrivate: true });
  }

  async updatePrivacy(
    userId: string,
    updates: Partial<Omit<UserPrivateSettingsRecord, 'id' | 'userId' | 'updatedAt'>>
  ): Promise<UserPrivateSettingsRecord> {
    await dbStore.ensureInitialized();
    const settings = dbStore.data.userPrivateSettings.find((s) => s.userId === userId);
    if (!settings) throw Errors.notFound('Settings record not found');

    Object.assign(settings, updates, { updatedAt: new Date().toISOString() });
    dbStore.save();
    return settings;
  }

  async setOnlineStatus(userId: string, isOnline: boolean): Promise<void> {
    await dbStore.ensureInitialized();
    const user = dbStore.data.users.find((u) => u.id === userId);
    if (!user) return;
    user.isOnline = isOnline;
    user.lastSeenAt = new Date().toISOString();
    dbStore.save();
  }

  async registerPushToken(
    userId: string,
    sessionId: string,
    pushToken: string,
    pushProvider: string
  ): Promise<void> {
    await dbStore.ensureInitialized();
    const session = dbStore.data.deviceSessions.find(
      (s) => s.id === sessionId && s.userId === userId && !s.revokedAt
    );
    if (!session) throw Errors.notFound('Active session not found');
    session.pushToken = pushToken;
    session.pushProvider = pushProvider;
    dbStore.save();
  }
}

export const UserService = new UserServiceImpl();
