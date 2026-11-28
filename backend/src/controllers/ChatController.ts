import type { NextFunction, Response } from 'express';
import { ChatService } from '../services/ChatService.ts';
import { GroupService } from '../services/GroupService.ts';
import { MessageService } from '../services/MessageService.ts';
import { getIO } from '../sockets/index.ts';
import type { AuthenticatedRequest } from '../types/index.ts';
import {
  createGroupSchema,
  directConversationSchema,
  editMessageSchema,
  forwardMessageSchema,
  groupMembersSchema,
  groupRoleSchema,
  reactMessageSchema,
  sendMessageSchema,
  updateGroupSchema,
} from '../validators/schemas.ts';

export const ChatController = {
  async listConversations(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const conversations = await ChatService.getConversationsForUser(req.auth!.userId);
      res.json({ conversations });
    } catch (err) {
      next(err);
    }
  },

  async openDirect(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = directConversationSchema.parse(req.body);
      const conversation = await ChatService.getOrCreateDirectConversation(
        req.auth!.userId,
        input.peerUserId
      );
      res.json({ conversation });
    } catch (err) {
      next(err);
    }
  },

  async listMessages(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const conversationId = String(req.params.conversationId);
      const before = typeof req.query.before === 'string' ? req.query.before : undefined;
      const limit = req.query.limit ? Number(req.query.limit) : 40;
      const page = await MessageService.getMessages(conversationId, req.auth!.userId, {
        before,
        limit: Number.isFinite(limit) ? limit : 40,
      });
      res.json(page);
    } catch (err) {
      next(err);
    }
  },

  async sendMessage(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = sendMessageSchema.parse(req.body);
      const message = await MessageService.sendMessage(req.auth!.userId, input);
      const participants = ChatService.getParticipantIds(input.conversationId);
      const io = getIO();
      for (const pid of participants) {
        io?.to(`user:${pid}`).emit('message:new', message);
      }
      res.status(201).json({ message });
    } catch (err) {
      next(err);
    }
  },

  async editMessage(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = editMessageSchema.parse(req.body);
      const message = await MessageService.editMessage(
        String(req.params.messageId),
        req.auth!.userId,
        input.body
      );
      getIO()?.to(`conversation:${message.conversationId}`).emit('message:updated', message);
      res.json({ message });
    } catch (err) {
      next(err);
    }
  },

  async deleteMessage(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const scope = req.query.scope === 'everyone' ? 'everyone' : 'me';
      const message = await MessageService.deleteMessage(
        String(req.params.messageId),
        req.auth!.userId,
        scope
      );
      if (scope === 'everyone') {
        getIO()?.to(`conversation:${message.conversationId}`).emit('message:updated', message);
      }
      res.json({ ok: true, message });
    } catch (err) {
      next(err);
    }
  },

  async toggleReaction(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = reactMessageSchema.parse(req.body);
      const message = await MessageService.toggleReaction(
        String(req.params.messageId),
        req.auth!.userId,
        input.emoji
      );
      getIO()?.to(`conversation:${message.conversationId}`).emit('message:updated', message);
      res.json({ message });
    } catch (err) {
      next(err);
    }
  },

  async forwardMessage(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = forwardMessageSchema.parse(req.body);
      const messages = await MessageService.forwardMessage(
        String(req.params.messageId),
        req.auth!.userId,
        input.targetConversationIds
      );
      const io = getIO();
      for (const m of messages) {
        const participants = ChatService.getParticipantIds(m.conversationId);
        for (const pid of participants) {
          io?.to(`user:${pid}`).emit('message:new', m);
        }
      }
      res.status(201).json({ messages });
    } catch (err) {
      next(err);
    }
  },

  async markRead(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const conversationId = String(req.params.conversationId);
      const messageIds = await MessageService.markConversationRead(
        conversationId,
        req.auth!.userId
      );
      if (messageIds.length > 0) {
        getIO()?.to(`conversation:${conversationId}`).emit('receipt:read', {
          conversationId,
          messageIds,
          readerId: req.auth!.userId,
        });
      }
      res.json({ ok: true, messageIds });
    } catch (err) {
      next(err);
    }
  },

  // ---- Group routes ----

  async createGroup(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = createGroupSchema.parse(req.body);
      const result = await GroupService.createGroup(req.auth!.userId, input);
      const io = getIO();
      const participants = ChatService.getParticipantIds(result.conversation.id);
      for (const pid of participants) {
        io?.to(`user:${pid}`).emit('conversation:created', {
          conversationId: result.conversation.id,
        });
      }
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },

  async getGroup(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const details = await GroupService.getGroupDetails(
        String(req.params.groupId),
        req.auth!.userId
      );
      res.json(details);
    } catch (err) {
      next(err);
    }
  },

  async updateGroup(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = updateGroupSchema.parse(req.body);
      const details = await GroupService.updateGroup(
        String(req.params.groupId),
        req.auth!.userId,
        input
      );
      res.json(details);
    } catch (err) {
      next(err);
    }
  },

  async addGroupMembers(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = groupMembersSchema.parse(req.body);
      const details = await GroupService.addMembers(
        String(req.params.groupId),
        req.auth!.userId,
        input.memberIds
      );
      res.json(details);
    } catch (err) {
      next(err);
    }
  },

  async removeGroupMember(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      await GroupService.removeMember(
        String(req.params.groupId),
        req.auth!.userId,
        String(req.params.userId)
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },

  async updateGroupRole(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = groupRoleSchema.parse(req.body);
      const details = await GroupService.updateMemberRole(
        String(req.params.groupId),
        req.auth!.userId,
        String(req.params.userId),
        input.role
      );
      res.json(details);
    } catch (err) {
      next(err);
    }
  },

  async leaveGroup(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      await GroupService.removeMember(
        String(req.params.groupId),
        req.auth!.userId,
        req.auth!.userId
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
};
