import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.ts';
import { dbStore } from '../models/store.ts';
import type {
  DeviceSessionRecord,
  PublicUserDTO,
  RefreshTokenRecord,
  UserPrivateSettingsRecord,
  UserRecord,
} from '../types/index.ts';
import { recordAuditLog } from '../utils/audit.ts';
import { Errors } from '../utils/errors.ts';
import { signAccessToken } from '../utils/jwt.ts';
import { normalizeChatId, normalizeMobile } from '../utils/normalize.ts';
import {
  generateOpaqueToken,
  generateRecoveryCode,
  hashPassword,
  hashToken,
  verifyPassword,
} from '../utils/password.ts';

export function buildPublicUser(
  user: UserRecord,
  options?: { includePrivate?: boolean; isFriend?: boolean }
): PublicUserDTO {
  const settings = dbStore.data.userPrivateSettings.find((s) => s.userId === user.id);
  const isSelf = options?.includePrivate === true;
  const isFriend = options?.isFriend === true;

  const canSee = (scope?: 'EVERYONE' | 'FRIENDS' | 'NOBODY') => {
    if (isSelf) return true;
    if (!scope || scope === 'EVERYONE') return true;
    if (scope === 'FRIENDS') return isFriend;
    return false;
  };

  return {
    id: user.id,
    fullName: user.fullName,
    mobileNumber:
      isSelf || isFriend || (settings?.mobileDiscoverable ?? true)
        ? user.mobileNumber
        : undefined,
    chatId: user.chatId,
    avatarUrl: canSee(settings?.profilePhotoVisibility) ? user.avatarUrl : null,
    about: canSee(settings?.aboutVisibility) ? user.about : '',
    isOnline: canSee(settings?.lastSeenVisibility) ? user.isOnline : false,
    lastSeenAt: canSee(settings?.lastSeenVisibility) ? user.lastSeenAt : null,
    identityPublicKey: user.identityPublicKey,
    ...(isSelf && settings ? { privacy: settings } : {}),
  };
}

interface SessionMeta {
  deviceName?: string;
  platform?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

class AuthServiceImpl {
  private issueTokensForSession(
    user: UserRecord,
    session: DeviceSessionRecord,
    familyId?: string
  ): { accessToken: string; refreshToken: string; refreshRecord: RefreshTokenRecord } {
    const rawRefresh = generateOpaqueToken(48);
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + env.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000
    ).toISOString();

    const refreshRecord: RefreshTokenRecord = {
      id: uuidv4(),
      userId: user.id,
      sessionId: session.id,
      tokenHash: hashToken(rawRefresh),
      familyId: familyId || uuidv4(),
      replacedByTokenId: null,
      expiresAt,
      revokedAt: null,
      createdAt: now.toISOString(),
    };

    dbStore.data.refreshTokens.push(refreshRecord);
    dbStore.save();

    const accessToken = signAccessToken({
      sub: user.id,
      chatId: user.chatId,
      sessionId: session.id,
    });

    return { accessToken, refreshToken: rawRefresh, refreshRecord };
  }

  private createDeviceSession(userId: string, meta: SessionMeta): DeviceSessionRecord {
    const now = new Date().toISOString();
    const session: DeviceSessionRecord = {
      id: uuidv4(),
      userId,
      deviceName: meta.deviceName || 'Web Browser',
      platform: meta.platform || 'web',
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent?.slice(0, 280) ?? null,
      pushToken: null,
      pushProvider: null,
      revokedAt: null,
      lastActiveAt: now,
      createdAt: now,
    };
    dbStore.data.deviceSessions.push(session);
    return session;
  }

  async register(
    input: {
      fullName: string;
      mobileNumber: string;
      chatId: string;
      password: string;
      identityPublicKey?: string;
    },
    meta: SessionMeta
  ) {
    await dbStore.ensureInitialized();

    const normalizedMob = normalizeMobile(input.mobileNumber);
    const digits = normalizedMob.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      throw Errors.badRequest('Mobile number must contain 7 to 15 digits.');
    }

    const cleanChatId = input.chatId.trim().replace(/^@+/, '');
    const chatIdLower = normalizeChatId(cleanChatId);

    if (dbStore.data.users.some((u) => u.chatIdLower === chatIdLower)) {
      throw Errors.conflict(`Chat ID "@${chatIdLower}" is already in use.`);
    }

    if (dbStore.data.users.some((u) => u.normalizedMobile === normalizedMob)) {
      throw Errors.conflict('This mobile number is already registered.');
    }

    const now = new Date().toISOString();
    const recoveryCode = generateRecoveryCode();
    const [passwordHash, recoveryCodeHash] = await Promise.all([
      hashPassword(input.password),
      hashPassword(recoveryCode),
    ]);

    const user: UserRecord = {
      id: uuidv4(),
      fullName: input.fullName.trim(),
      mobileNumber: input.mobileNumber.trim(),
      normalizedMobile: normalizedMob,
      chatId: cleanChatId,
      chatIdLower,
      passwordHash,
      recoveryCodeHash,
      identityPublicKey: input.identityPublicKey ?? null,
      avatarUrl: null,
      about: 'Hey there! I am using VerveChat.',
      isOnline: true,
      lastSeenAt: now,
      createdAt: now,
      updatedAt: now,
    };

    const settings: UserPrivateSettingsRecord = {
      id: uuidv4(),
      userId: user.id,
      lastSeenVisibility: 'EVERYONE',
      profilePhotoVisibility: 'EVERYONE',
      aboutVisibility: 'EVERYONE',
      statusVisibility: 'FRIENDS',
      mobileDiscoverable: true,
      readReceiptsEnabled: true,
      typingIndicatorsEnabled: true,
      pushNotificationsEnabled: true,
      updatedAt: now,
    };

    dbStore.data.users.push(user);
    dbStore.data.userPrivateSettings.push(settings);

    const session = this.createDeviceSession(user.id, meta);
    const { accessToken, refreshToken } = this.issueTokensForSession(user, session);

    recordAuditLog({
      userId: user.id,
      action: 'AUTH_REGISTER',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      details: { chatId: user.chatIdLower, platform: session.platform },
    });

    return {
      user: buildPublicUser(user, { includePrivate: true }),
      accessToken,
      refreshToken,
      sessionId: session.id,
      recoveryCode,
    };
  }

  async login(
    input: { mobileNumber: string; chatId: string; password: string },
    meta: SessionMeta
  ) {
    await dbStore.ensureInitialized();

    const normalizedMob = normalizeMobile(input.mobileNumber);
    const chatIdLower = normalizeChatId(input.chatId);

    const user = dbStore.data.users.find(
      (u) => u.chatIdLower === chatIdLower && u.normalizedMobile === normalizedMob
    );

    if (!user) {
      recordAuditLog({
        action: 'AUTH_LOGIN_FAILED',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        details: { chatIdLower, reason: 'credentials_mismatch' },
      });
      throw Errors.unauthorized('Invalid mobile number, Chat ID, or password.');
    }

    const valid = await verifyPassword(user.passwordHash, input.password);
    if (!valid) {
      recordAuditLog({
        userId: user.id,
        action: 'AUTH_LOGIN_FAILED',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        details: { reason: 'wrong_password' },
      });
      throw Errors.unauthorized('Invalid mobile number, Chat ID, or password.');
    }

    user.isOnline = true;
    user.lastSeenAt = new Date().toISOString();
    user.updatedAt = user.lastSeenAt;

    const session = this.createDeviceSession(user.id, meta);
    const { accessToken, refreshToken } = this.issueTokensForSession(user, session);

    recordAuditLog({
      userId: user.id,
      action: 'AUTH_LOGIN_SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      details: { sessionId: session.id, platform: session.platform },
    });

    return {
      user: buildPublicUser(user, { includePrivate: true }),
      accessToken,
      refreshToken,
      sessionId: session.id,
    };
  }

  async refresh(rawRefreshToken: string, meta: SessionMeta) {
    await dbStore.ensureInitialized();
    if (!rawRefreshToken) {
      throw Errors.unauthorized('Missing refresh token');
    }

    const tokenHash = hashToken(rawRefreshToken);
    const existing = dbStore.data.refreshTokens.find((t) => t.tokenHash === tokenHash);
    if (!existing) {
      throw Errors.unauthorized('Invalid refresh token');
    }

    // Reuse detection: revoke entire token family if an already-rotated token is replayed
    if (existing.revokedAt || existing.replacedByTokenId) {
      const nowIso = new Date().toISOString();
      for (const t of dbStore.data.refreshTokens) {
        if (t.familyId === existing.familyId && !t.revokedAt) {
          t.revokedAt = nowIso;
        }
      }
      const sess = dbStore.data.deviceSessions.find((s) => s.id === existing.sessionId);
      if (sess) sess.revokedAt = nowIso;
      dbStore.save();
      recordAuditLog({
        userId: existing.userId,
        action: 'AUTH_REFRESH_REUSE_DETECTED',
        ipAddress: meta.ipAddress,
        details: { familyId: existing.familyId },
      });
      throw Errors.unauthorized('Refresh token reuse detected. Please sign in again.');
    }

    if (new Date(existing.expiresAt).getTime() <= Date.now()) {
      existing.revokedAt = new Date().toISOString();
      dbStore.save();
      throw Errors.unauthorized('Refresh token expired');
    }

    const session = dbStore.data.deviceSessions.find(
      (s) => s.id === existing.sessionId && !s.revokedAt
    );
    const user = dbStore.data.users.find((u) => u.id === existing.userId);
    if (!session || !user) {
      throw Errors.unauthorized('Session is no longer active');
    }

    session.lastActiveAt = new Date().toISOString();
    const { accessToken, refreshToken, refreshRecord } = this.issueTokensForSession(
      user,
      session,
      existing.familyId
    );
    existing.replacedByTokenId = refreshRecord.id;
    existing.revokedAt = new Date().toISOString();
    dbStore.save();

    return {
      user: buildPublicUser(user, { includePrivate: true }),
      accessToken,
      refreshToken,
      sessionId: session.id,
    };
  }

  async logout(sessionId: string | undefined, rawRefreshToken?: string): Promise<void> {
    await dbStore.ensureInitialized();
    const nowIso = new Date().toISOString();

    if (sessionId) {
      const session = dbStore.data.deviceSessions.find((s) => s.id === sessionId);
      if (session) session.revokedAt = nowIso;
      for (const t of dbStore.data.refreshTokens) {
        if (t.sessionId === sessionId && !t.revokedAt) t.revokedAt = nowIso;
      }
    }

    if (rawRefreshToken) {
      const h = hashToken(rawRefreshToken);
      const token = dbStore.data.refreshTokens.find((t) => t.tokenHash === h);
      if (token) {
        token.revokedAt = nowIso;
        const sess = dbStore.data.deviceSessions.find((s) => s.id === token.sessionId);
        if (sess) sess.revokedAt = nowIso;
      }
    }

    dbStore.save();
  }

  async getDeviceSessions(userId: string) {
    await dbStore.ensureInitialized();
    return dbStore.data.deviceSessions
      .filter((s) => s.userId === userId && !s.revokedAt)
      .sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt));
  }

  async revokeDeviceSession(userId: string, targetSessionId: string): Promise<void> {
    await dbStore.ensureInitialized();
    const session = dbStore.data.deviceSessions.find(
      (s) => s.id === targetSessionId && s.userId === userId
    );
    if (!session) throw Errors.notFound('Device session not found');
    const nowIso = new Date().toISOString();
    session.revokedAt = nowIso;
    for (const t of dbStore.data.refreshTokens) {
      if (t.sessionId === targetSessionId && !t.revokedAt) {
        t.revokedAt = nowIso;
      }
    }
    dbStore.save();
    recordAuditLog({
      userId,
      action: 'AUTH_SESSION_REVOKED',
      details: { targetSessionId },
    });
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    currentSessionId: string
  ): Promise<void> {
    await dbStore.ensureInitialized();
    const user = dbStore.data.users.find((u) => u.id === userId);
    if (!user) throw Errors.notFound('User not found');

    const matches = await verifyPassword(user.passwordHash, currentPassword);
    if (!matches) throw Errors.unauthorized('Current password is incorrect');

    user.passwordHash = await hashPassword(newPassword);
    user.updatedAt = new Date().toISOString();

    // Revoke all other device sessions on password change
    const nowIso = new Date().toISOString();
    for (const s of dbStore.data.deviceSessions) {
      if (s.userId === userId && s.id !== currentSessionId && !s.revokedAt) {
        s.revokedAt = nowIso;
      }
    }
    for (const t of dbStore.data.refreshTokens) {
      if (t.userId === userId && t.sessionId !== currentSessionId && !t.revokedAt) {
        t.revokedAt = nowIso;
      }
    }
    dbStore.save();
    recordAuditLog({ userId, action: 'AUTH_PASSWORD_CHANGED' });
  }

  async recoverAccount(input: {
    mobileNumber: string;
    chatId: string;
    recoveryCode: string;
    newPassword: string;
  }): Promise<{ newRecoveryCode: string }> {
    await dbStore.ensureInitialized();
    const normalizedMob = normalizeMobile(input.mobileNumber);
    const chatIdLower = normalizeChatId(input.chatId);

    const user = dbStore.data.users.find(
      (u) => u.chatIdLower === chatIdLower && u.normalizedMobile === normalizedMob
    );
    if (!user || !user.recoveryCodeHash) {
      throw Errors.unauthorized('Account recovery details are invalid.');
    }

    const validCode = await verifyPassword(user.recoveryCodeHash, input.recoveryCode.trim());
    if (!validCode) {
      throw Errors.unauthorized('Account recovery details are invalid.');
    }

    const newRecoveryCode = generateRecoveryCode();
    user.passwordHash = await hashPassword(input.newPassword);
    user.recoveryCodeHash = await hashPassword(newRecoveryCode);
    user.updatedAt = new Date().toISOString();

    const nowIso = new Date().toISOString();
    for (const s of dbStore.data.deviceSessions) {
      if (s.userId === user.id && !s.revokedAt) s.revokedAt = nowIso;
    }
    for (const t of dbStore.data.refreshTokens) {
      if (t.userId === user.id && !t.revokedAt) t.revokedAt = nowIso;
    }
    dbStore.save();
    recordAuditLog({ userId: user.id, action: 'AUTH_ACCOUNT_RECOVERED' });
    return { newRecoveryCode };
  }

  async checkAvailability(params: { chatId?: string; mobileNumber?: string }) {
    await dbStore.ensureInitialized();
    const result: { chatIdAvailable?: boolean; mobileAvailable?: boolean } = {};
    if (params.chatId) {
      const lower = normalizeChatId(params.chatId);
      result.chatIdAvailable = !dbStore.data.users.some((u) => u.chatIdLower === lower);
    }
    if (params.mobileNumber) {
      const norm = normalizeMobile(params.mobileNumber);
      result.mobileAvailable = !dbStore.data.users.some((u) => u.normalizedMobile === norm);
    }
    return result;
  }
}

export const AuthService = new AuthServiceImpl();
