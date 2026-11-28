import type { Server as HttpServer } from 'http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { env } from '../config/env.ts';
import { dbStore } from '../models/store.ts';
import { buildPublicUser } from '../services/AuthService.ts';
import { CallService } from '../services/CallService.ts';
import { ChatService } from '../services/ChatService.ts';
import { MessageService } from '../services/MessageService.ts';
import { NotificationService } from '../services/NotificationService.ts';
import { UserService } from '../services/UserService.ts';
import { verifyAccessToken } from '../utils/jwt.ts';

interface AuthedSocket extends Socket {
  data: {
    userId: string;
    chatId: string;
    sessionId: string;
  };
}

const activeConnectionsByUser = new Map<string, Set<string>>();
let ioInstance: SocketIOServer | null = null;

export function getIO(): SocketIOServer | null {
  return ioInstance;
}

export function attachSocketServer(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    path: '/socket.io',
    cors: {
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        // Allow same-host / AI Studio preview origins and configured CORS origins
        if (
          env.corsOrigins.includes(origin) ||
          origin.includes('localhost') ||
          origin.includes('127.0.0.1') ||
          origin.endsWith('.run.app')
        ) {
          return cb(null, true);
        }
        return cb(new Error('Origin not allowed by Socket.IO CORS'));
      },
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  ioInstance = io;

  // Wire real-time notifications directly into user rooms
  NotificationService.setRealtimeEmitter((userId, notification) => {
    io.to(`user:${userId}`).emit('notification:new', notification);
  });

  // Authenticate every socket handshake via Bearer JWT
  io.use(async (socket, next) => {
    try {
      await dbStore.ensureInitialized();
      const rawToken =
        (socket.handshake.auth?.token as string | undefined) ||
        (socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '') ?? '');

      if (!rawToken) {
        return next(new Error('Authentication token required'));
      }

      const payload = verifyAccessToken(rawToken);
      const session = dbStore.data.deviceSessions.find(
        (s) => s.id === payload.sessionId && s.userId === payload.sub && !s.revokedAt
      );
      if (!session) {
        return next(new Error('Session revoked'));
      }

      socket.data.userId = payload.sub;
      socket.data.chatId = payload.chatId;
      socket.data.sessionId = payload.sessionId;
      next();
    } catch {
      next(new Error('Invalid or expired socket token'));
    }
  });

  io.on('connection', async (rawSocket) => {
    const socket = rawSocket as AuthedSocket;
    const { userId } = socket.data;

    // Join personal room and all authorized conversation rooms
    socket.join(`user:${userId}`);
    const conversations = await ChatService.getConversationsForUser(userId);
    for (const conv of conversations) {
      socket.join(`conversation:${conv.id}`);
    }

    // Track multi-device presence
    const set = activeConnectionsByUser.get(userId) || new Set<string>();
    const wasOffline = set.size === 0;
    set.add(socket.id);
    activeConnectionsByUser.set(userId, set);

    if (wasOffline) {
      await UserService.setOnlineStatus(userId, true);
      io.emit('presence:update', {
        userId,
        isOnline: true,
        lastSeenAt: new Date().toISOString(),
      });
    }

    // Mark undelivered messages for this user as DELIVERED
    const delivered = await MessageService.markUserMessagesDelivered(userId);
    for (const item of delivered) {
      io.to(`conversation:${item.conversationId}`).emit('receipt:delivered', {
        conversationId: item.conversationId,
        messageId: item.messageId,
        userId,
      });
    }

    socket.on('conversation:join', (conversationId: string) => {
      if (typeof conversationId === 'string' && ChatService.isMember(conversationId, userId)) {
        socket.join(`conversation:${conversationId}`);
      }
    });

    socket.on('typing:start', ({ conversationId }: { conversationId: string }) => {
      if (!conversationId || !ChatService.isMember(conversationId, userId)) return;
      const settings = dbStore.data.userPrivateSettings.find((s) => s.userId === userId);
      if (settings && !settings.typingIndicatorsEnabled) return;
      const user = dbStore.data.users.find((u) => u.id === userId);
      socket.to(`conversation:${conversationId}`).emit('typing:update', {
        conversationId,
        userId,
        fullName: user?.fullName || 'Someone',
        isTyping: true,
      });
    });

    socket.on('typing:stop', ({ conversationId }: { conversationId: string }) => {
      if (!conversationId || !ChatService.isMember(conversationId, userId)) return;
      socket.to(`conversation:${conversationId}`).emit('typing:update', {
        conversationId,
        userId,
        isTyping: false,
      });
    });

    socket.on(
      'message:send',
      async (
        payload: {
          conversationId: string;
          type?: 'TEXT' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'VOICE' | 'PDF' | 'DOCUMENT';
          body: string;
          encryptedPayload?: string | null;
          mediaFileId?: string | null;
          replyToMessageId?: string | null;
        },
        ack?: (res: { ok: boolean; message?: unknown; error?: string }) => void
      ) => {
        try {
          const message = await MessageService.sendMessage(userId, payload);
          const participants = ChatService.getParticipantIds(payload.conversationId);
          for (const pid of participants) {
            io.to(`user:${pid}`).emit('message:new', message);
          }
          ack?.({ ok: true, message });
        } catch (err) {
          ack?.({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to send message',
          });
        }
      }
    );

    socket.on('receipt:read', async ({ conversationId }: { conversationId: string }) => {
      try {
        if (!conversationId || !ChatService.isMember(conversationId, userId)) return;
        const messageIds = await MessageService.markConversationRead(conversationId, userId);
        if (messageIds.length > 0) {
          io.to(`conversation:${conversationId}`).emit('receipt:read', {
            conversationId,
            messageIds,
            readerId: userId,
          });
        }
      } catch {
        // Ignore unauthorized read attempts
      }
    });

    // ---- WebRTC Call Signaling ----

    socket.on(
      'call:invite',
      async (
        payload: { calleeId: string; mediaType: 'AUDIO' | 'VIDEO' },
        ack?: (res: { ok: boolean; call?: unknown; error?: string }) => void
      ) => {
        try {
          const call = await CallService.createCall(
            userId,
            payload.calleeId,
            payload.mediaType || 'AUDIO'
          );
          const caller = dbStore.data.users.find((u) => u.id === userId);
          io.to(`user:${payload.calleeId}`).emit('call:incoming', {
            call,
            caller: caller ? buildPublicUser(caller, { isFriend: true }) : null,
          });
          ack?.({ ok: true, call });
        } catch (err) {
          ack?.({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to start call',
          });
        }
      }
    );

    socket.on('call:accept', async ({ callId }: { callId: string }) => {
      try {
        const call = await CallService.updateCallStatus(callId, userId, 'ONGOING');
        io.to(`user:${call.callerId}`).emit('call:accepted', { call });
      } catch {
        // Ignore invalid call transitions
      }
    });

    socket.on('call:reject', async ({ callId }: { callId: string }) => {
      try {
        const call = await CallService.updateCallStatus(callId, userId, 'REJECTED');
        io.to(`user:${call.callerId}`).emit('call:rejected', { call });
      } catch {
        // Ignore
      }
    });

    socket.on(
      'call:end',
      async ({ callId, durationSeconds }: { callId: string; durationSeconds?: number }) => {
        try {
          const existing = dbStore.data.calls.find((c) => c.id === callId);
          if (!existing) return;
          const nextStatus = existing.answeredAt ? 'COMPLETED' : 'MISSED';
          const call = await CallService.updateCallStatus(
            callId,
            userId,
            nextStatus,
            durationSeconds
          );
          const peerId = call.callerId === userId ? call.calleeId : call.callerId;
          io.to(`user:${peerId}`).emit('call:ended', { call });
        } catch {
          // Ignore
        }
      }
    );

    socket.on(
      'webrtc:offer',
      ({ callId, targetUserId, sdp }: { callId: string; targetUserId: string; sdp: unknown }) => {
        const call = dbStore.data.calls.find((c) => c.id === callId);
        if (!call || (call.callerId !== userId && call.calleeId !== userId)) return;
        io.to(`user:${targetUserId}`).emit('webrtc:offer', {
          callId,
          fromUserId: userId,
          sdp,
        });
      }
    );

    socket.on(
      'webrtc:answer',
      ({ callId, targetUserId, sdp }: { callId: string; targetUserId: string; sdp: unknown }) => {
        const call = dbStore.data.calls.find((c) => c.id === callId);
        if (!call || (call.callerId !== userId && call.calleeId !== userId)) return;
        io.to(`user:${targetUserId}`).emit('webrtc:answer', {
          callId,
          fromUserId: userId,
          sdp,
        });
      }
    );

    socket.on(
      'webrtc:ice-candidate',
      ({
        callId,
        targetUserId,
        candidate,
      }: {
        callId: string;
        targetUserId: string;
        candidate: unknown;
      }) => {
        const call = dbStore.data.calls.find((c) => c.id === callId);
        if (!call || (call.callerId !== userId && call.calleeId !== userId)) return;
        io.to(`user:${targetUserId}`).emit('webrtc:ice-candidate', {
          callId,
          fromUserId: userId,
          candidate,
        });
      }
    );

    socket.on('disconnect', async () => {
      const userSockets = activeConnectionsByUser.get(userId);
      if (userSockets) {
        userSockets.delete(socket.id);
        if (userSockets.size === 0) {
          activeConnectionsByUser.delete(userId);
          await UserService.setOnlineStatus(userId, false);
          io.emit('presence:update', {
            userId,
            isOnline: false,
            lastSeenAt: new Date().toISOString(),
          });
        }
      }
    });
  });

  return io;
}
