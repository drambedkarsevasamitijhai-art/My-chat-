import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.ts';
import { AuthService } from '../services/AuthService.ts';
import { UserService } from '../services/UserService.ts';
import type { AuthenticatedRequest } from '../types/index.ts';
import {
  buildClearRefreshCookieHeader,
  buildRefreshCookieHeader,
} from '../utils/jwt.ts';
import {
  changePasswordSchema,
  loginSchema,
  recoverAccountSchema,
  registerPushTokenSchema,
  registerSchema,
  updatePrivacySchema,
  updateProfileSchema,
} from '../validators/schemas.ts';

const REFRESH_MAX_AGE_SECONDS = env.jwtRefreshExpiresDays * 24 * 60 * 60;

function extractMeta(req: Request) {
  return {
    ipAddress: req.ip || req.socket.remoteAddress || null,
    userAgent: req.headers['user-agent'] || null,
  };
}

export const AuthController = {
  async register(req: Request, res: Response, next: NextFunction) {
    try {
      const input = registerSchema.parse(req.body);
      const result = await AuthService.register(input, {
        ...extractMeta(req),
        deviceName: input.deviceName,
        platform: input.platform,
      });

      res.setHeader(
        'Set-Cookie',
        buildRefreshCookieHeader(result.refreshToken, REFRESH_MAX_AGE_SECONDS)
      );
      res.status(201).json({
        user: result.user,
        accessToken: result.accessToken,
        sessionId: result.sessionId,
        recoveryCode: result.recoveryCode,
      });
    } catch (err) {
      next(err);
    }
  },

  async login(req: Request, res: Response, next: NextFunction) {
    try {
      const input = loginSchema.parse(req.body);
      const result = await AuthService.login(input, {
        ...extractMeta(req),
        deviceName: input.deviceName,
        platform: input.platform,
      });

      res.setHeader(
        'Set-Cookie',
        buildRefreshCookieHeader(result.refreshToken, REFRESH_MAX_AGE_SECONDS)
      );
      res.json({
        user: result.user,
        accessToken: result.accessToken,
        sessionId: result.sessionId,
      });
    } catch (err) {
      next(err);
    }
  },

  async refresh(req: Request, res: Response, next: NextFunction) {
    try {
      const cookieToken = req.cookies?.vc_refresh as string | undefined;
      const result = await AuthService.refresh(cookieToken || '', extractMeta(req));

      res.setHeader(
        'Set-Cookie',
        buildRefreshCookieHeader(result.refreshToken, REFRESH_MAX_AGE_SECONDS)
      );
      res.json({
        user: result.user,
        accessToken: result.accessToken,
        sessionId: result.sessionId,
      });
    } catch (err) {
      res.setHeader('Set-Cookie', buildClearRefreshCookieHeader());
      next(err);
    }
  },

  async logout(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const cookieToken = req.cookies?.vc_refresh as string | undefined;
      await AuthService.logout(req.auth?.sessionId, cookieToken);
      res.setHeader('Set-Cookie', buildClearRefreshCookieHeader());
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },

  async availability(req: Request, res: Response, next: NextFunction) {
    try {
      const chatId = typeof req.query.chatId === 'string' ? req.query.chatId : undefined;
      const mobileNumber =
        typeof req.query.mobileNumber === 'string' ? req.query.mobileNumber : undefined;
      const data = await AuthService.checkAvailability({ chatId, mobileNumber });
      res.json(data);
    } catch (err) {
      next(err);
    }
  },

  async sessions(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const sessions = await AuthService.getDeviceSessions(req.auth!.userId);
      res.json({ sessions, currentSessionId: req.auth!.sessionId });
    } catch (err) {
      next(err);
    }
  },

  async revokeSession(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      await AuthService.revokeDeviceSession(req.auth!.userId, String(req.params.sessionId));
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },

  async changePassword(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = changePasswordSchema.parse(req.body);
      await AuthService.changePassword(
        req.auth!.userId,
        input.currentPassword,
        input.newPassword,
        req.auth!.sessionId
      );
      res.json({ ok: true, message: 'Password updated and other sessions revoked.' });
    } catch (err) {
      next(err);
    }
  },

  async recover(req: Request, res: Response, next: NextFunction) {
    try {
      const input = recoverAccountSchema.parse(req.body);
      const result = await AuthService.recoverAccount(input);
      res.json({
        ok: true,
        message: 'Password reset successfully. Store your new recovery code safely.',
        newRecoveryCode: result.newRecoveryCode,
      });
    } catch (err) {
      next(err);
    }
  },

  async getMe(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const user = await UserService.getMe(req.auth!.userId);
      res.json({ user });
    } catch (err) {
      next(err);
    }
  },

  async updateProfile(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = updateProfileSchema.parse(req.body);
      const user = await UserService.updateProfile(req.auth!.userId, input);
      res.json({ user });
    } catch (err) {
      next(err);
    }
  },

  async updatePrivacy(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = updatePrivacySchema.parse(req.body);
      const privacy = await UserService.updatePrivacy(req.auth!.userId, input);
      res.json({ privacy });
    } catch (err) {
      next(err);
    }
  },

  async registerPushToken(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = registerPushTokenSchema.parse(req.body);
      await UserService.registerPushToken(
        req.auth!.userId,
        req.auth!.sessionId,
        input.pushToken,
        input.pushProvider
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
};
