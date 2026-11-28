import type { NextFunction, Response } from 'express';
import { CallService } from '../services/CallService.ts';
import { MediaService } from '../services/MediaService.ts';
import { NotificationService } from '../services/NotificationService.ts';
import { StatusService } from '../services/StatusService.ts';
import { getIO } from '../sockets/index.ts';
import type { AuthenticatedRequest } from '../types/index.ts';
import { Errors } from '../utils/errors.ts';
import {
  createCallSchema,
  createStatusSchema,
  statusReplySchema,
  updateCallSchema,
} from '../validators/schemas.ts';

export const StatusController = {
  async list(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const statuses = await StatusService.getActiveStatuses(req.auth!.userId);
      res.json({ statuses });
    } catch (err) {
      next(err);
    }
  },

  async create(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = createStatusSchema.parse(req.body);
      const status = await StatusService.createStatus(req.auth!.userId, input);
      res.status(201).json({ status });
    } catch (err) {
      next(err);
    }
  },

  async markViewed(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      await StatusService.markViewed(String(req.params.statusId), req.auth!.userId);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },

  async reply(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = statusReplySchema.parse(req.body);
      const result = await StatusService.replyToStatus(
        String(req.params.statusId),
        req.auth!.userId,
        input.text
      );
      getIO()?.to(`conversation:${result.conversationId}`).emit('message:new', result.message);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },

  async remove(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      await StatusService.deleteStatus(String(req.params.statusId), req.auth!.userId);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
};

export const MediaController = {
  async upload(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!req.file) {
        throw Errors.badRequest('No file provided in multipart field "file".');
      }
      const media = await MediaService.uploadFile(req.auth!.userId, req.file);
      res.status(201).json({ media });
    } catch (err) {
      next(err);
    }
  },

  async download(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await MediaService.getSignedOrLocalMedia(
        String(req.params.fileId),
        req.auth!.userId
      );
      if (result.mode === 'redirect') {
        res.redirect(302, result.signedUrl);
        return;
      }
      res.setHeader('Content-Type', result.record.mimeType);
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${result.record.originalName.replace(/"/g, '')}"`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.sendFile(result.filePath);
    } catch (err) {
      next(err);
    }
  },

  async remove(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      await MediaService.deleteMedia(String(req.params.fileId), req.auth!.userId);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
};

export const CallController = {
  async iceConfig(_req: AuthenticatedRequest, res: Response) {
    res.json(CallService.getIceServerConfig());
  },

  async history(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const calls = await CallService.getCallHistory(req.auth!.userId);
      res.json({ calls });
    } catch (err) {
      next(err);
    }
  },

  async create(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = createCallSchema.parse(req.body);
      const call = await CallService.createCall(
        req.auth!.userId,
        input.calleeId,
        input.mediaType
      );
      res.status(201).json({ call });
    } catch (err) {
      next(err);
    }
  },

  async update(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = updateCallSchema.parse(req.body);
      const call = await CallService.updateCallStatus(
        String(req.params.callId),
        req.auth!.userId,
        input.status,
        input.durationSeconds
      );
      res.json({ call });
    } catch (err) {
      next(err);
    }
  },

  async remove(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      await CallService.deleteCall(String(req.params.callId), req.auth!.userId);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
};

export const NotificationController = {
  async list(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const data = await NotificationService.listForUser(req.auth!.userId);
      res.json(data);
    } catch (err) {
      next(err);
    }
  },

  async markRead(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const id = req.params.notificationId ? String(req.params.notificationId) : undefined;
      await NotificationService.markRead(req.auth!.userId, id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
};
