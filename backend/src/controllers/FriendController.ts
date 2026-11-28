import type { NextFunction, Response } from 'express';
import { FriendService } from '../services/FriendService.ts';
import { getIO } from '../sockets/index.ts';
import type { AuthenticatedRequest } from '../types/index.ts';
import {
  blockUserSchema,
  friendActionSchema,
  friendRequestSchema,
  friendSearchSchema,
} from '../validators/schemas.ts';

export const FriendController = {
  async search(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = friendSearchSchema.parse(req.body);
      const results = await FriendService.searchUsers(
        req.auth!.userId,
        input.query,
        input.mode
      );
      res.json({ results });
    } catch (err) {
      next(err);
    }
  },

  async sendRequest(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = friendRequestSchema.parse(req.body);
      const request = await FriendService.sendFriendRequest(
        req.auth!.userId,
        input.targetUserId,
        input.note
      );
      getIO()?.to(`user:${input.targetUserId}`).emit('friends:updated', {
        type: 'request_received',
      });
      res.status(201).json({ request });
    } catch (err) {
      next(err);
    }
  },

  async acceptRequest(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = friendActionSchema.parse(req.body);
      const request = await FriendService.acceptFriendRequest(
        input.requestId,
        req.auth!.userId
      );
      getIO()?.to(`user:${request.senderId}`).emit('friends:updated', {
        type: 'request_accepted',
      });
      res.json({ request });
    } catch (err) {
      next(err);
    }
  },

  async rejectRequest(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = friendActionSchema.parse(req.body);
      const request = await FriendService.rejectFriendRequest(
        input.requestId,
        req.auth!.userId
      );
      res.json({ request });
    } catch (err) {
      next(err);
    }
  },

  async getRequests(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const data = await FriendService.getRequests(req.auth!.userId);
      res.json(data);
    } catch (err) {
      next(err);
    }
  },

  async getList(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const friends = await FriendService.getFriendsList(req.auth!.userId);
      res.json({ friends });
    } catch (err) {
      next(err);
    }
  },

  async removeFriend(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      await FriendService.removeFriend(req.auth!.userId, String(req.params.friendId));
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },

  async blockUser(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = blockUserSchema.parse(req.body);
      await FriendService.blockUser(req.auth!.userId, input.userId);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },

  async unblockUser(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      await FriendService.unblockUser(req.auth!.userId, String(req.params.userId));
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },

  async getBlocked(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const blocked = await FriendService.getBlockedUsers(req.auth!.userId);
      res.json({ blocked });
    } catch (err) {
      next(err);
    }
  },
};
