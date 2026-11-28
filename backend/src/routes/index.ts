import { Router } from 'express';
import multer from 'multer';
import { env } from '../config/env.ts';
import { AuthController } from '../controllers/AuthController.ts';
import { ChatController } from '../controllers/ChatController.ts';
import { FriendController } from '../controllers/FriendController.ts';
import {
  CallController,
  MediaController,
  NotificationController,
  StatusController,
} from '../controllers/MediaAndFeaturesController.ts';
import { requireAuth, verifyCookieCsrf } from '../middleware/auth.ts';
import {
  apiRateLimiter,
  friendRequestRateLimiter,
  loginRateLimiter,
  registerRateLimiter,
  uploadRateLimiter,
} from '../middleware/rateLimit.ts';
import { databaseMode } from '../models/prismaBridge.ts';
import { MediaService } from '../services/MediaService.ts';
import { NotificationService } from '../services/NotificationService.ts';
import type { AuthenticatedRequest } from '../types/index.ts';
import { verifyAccessToken } from '../utils/jwt.ts';
import { dbStore } from '../models/store.ts';
import { Errors } from '../utils/errors.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.s3.maxUploadSizeBytes,
    files: 1,
  },
});

// Allows Bearer header OR short-lived access token query param for <img>/<video>/<audio> streaming
async function requireMediaAuth(
  req: AuthenticatedRequest,
  res: import('express').Response,
  next: import('express').NextFunction
) {
  if (req.headers.authorization?.startsWith('Bearer ')) {
    return requireAuth(req, res, next);
  }
  const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
  if (!queryToken) {
    return next(Errors.unauthorized('Authentication required for media access'));
  }
  try {
    await dbStore.ensureInitialized();
    const payload = verifyAccessToken(queryToken);
    const session = dbStore.data.deviceSessions.find(
      (s) => s.id === payload.sessionId && s.userId === payload.sub && !s.revokedAt
    );
    if (!session) return next(Errors.unauthorized('Session revoked'));
    req.auth = { userId: payload.sub, chatId: payload.chatId, sessionId: session.id };
    return next();
  } catch {
    return next(Errors.unauthorized('Invalid media token'));
  }
}

export const apiRouter = Router();

apiRouter.use(apiRateLimiter);

// ---- Health Check ----
apiRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'vervechat-backend',
    timestamp: new Date().toISOString(),
    databaseMode,
    mediaStorage: MediaService.getStorageBackendName(),
    pushProvider: NotificationService.getPushAdapterName(),
  });
});

// ---- Auth Routes ----
apiRouter.get('/auth/availability', AuthController.availability);
apiRouter.post('/auth/register', registerRateLimiter, AuthController.register);
apiRouter.post('/auth/login', loginRateLimiter, AuthController.login);
apiRouter.post('/auth/refresh', verifyCookieCsrf, AuthController.refresh);
apiRouter.post('/auth/logout', verifyCookieCsrf, AuthController.logout);
apiRouter.post('/auth/recover', loginRateLimiter, AuthController.recover);

apiRouter.get('/auth/me', requireAuth, AuthController.getMe);
apiRouter.get('/auth/sessions', requireAuth, AuthController.sessions);
apiRouter.delete('/auth/sessions/:sessionId', requireAuth, AuthController.revokeSession);
apiRouter.post('/auth/change-password', requireAuth, AuthController.changePassword);

// ---- User Profile & Privacy Routes ----
apiRouter.patch('/users/me', requireAuth, AuthController.updateProfile);
apiRouter.patch('/users/me/privacy', requireAuth, AuthController.updatePrivacy);
apiRouter.post('/users/me/push-token', requireAuth, AuthController.registerPushToken);

// ---- Friend Management Routes ----
apiRouter.post('/friends/search', requireAuth, FriendController.search);
apiRouter.post(
  '/friends/request',
  requireAuth,
  friendRequestRateLimiter,
  FriendController.sendRequest
);
apiRouter.post('/friends/accept', requireAuth, FriendController.acceptRequest);
apiRouter.post('/friends/reject', requireAuth, FriendController.rejectRequest);
apiRouter.get('/friends/requests', requireAuth, FriendController.getRequests);
apiRouter.get('/friends/list', requireAuth, FriendController.getList);
apiRouter.delete('/friends/:friendId', requireAuth, FriendController.removeFriend);
apiRouter.post('/friends/block', requireAuth, FriendController.blockUser);
apiRouter.delete('/friends/block/:userId', requireAuth, FriendController.unblockUser);
apiRouter.get('/friends/blocked', requireAuth, FriendController.getBlocked);

// ---- Conversations & Messages Routes ----
apiRouter.get('/conversations', requireAuth, ChatController.listConversations);
apiRouter.post('/conversations/direct', requireAuth, ChatController.openDirect);
apiRouter.get(
  '/conversations/:conversationId/messages',
  requireAuth,
  ChatController.listMessages
);
apiRouter.post(
  '/conversations/:conversationId/read',
  requireAuth,
  ChatController.markRead
);

apiRouter.post('/messages', requireAuth, ChatController.sendMessage);
apiRouter.patch('/messages/:messageId', requireAuth, ChatController.editMessage);
apiRouter.delete('/messages/:messageId', requireAuth, ChatController.deleteMessage);
apiRouter.post('/messages/:messageId/react', requireAuth, ChatController.toggleReaction);
apiRouter.post('/messages/:messageId/forward', requireAuth, ChatController.forwardMessage);

// ---- Group Management Routes ----
apiRouter.post('/groups', requireAuth, ChatController.createGroup);
apiRouter.get('/groups/:groupId', requireAuth, ChatController.getGroup);
apiRouter.patch('/groups/:groupId', requireAuth, ChatController.updateGroup);
apiRouter.post('/groups/:groupId/members', requireAuth, ChatController.addGroupMembers);
apiRouter.delete(
  '/groups/:groupId/members/:userId',
  requireAuth,
  ChatController.removeGroupMember
);
apiRouter.patch(
  '/groups/:groupId/members/:userId/role',
  requireAuth,
  ChatController.updateGroupRole
);
apiRouter.post('/groups/:groupId/leave', requireAuth, ChatController.leaveGroup);

// ---- Media & File Upload Routes ----
apiRouter.post(
  '/media/upload',
  requireAuth,
  uploadRateLimiter,
  upload.single('file'),
  MediaController.upload
);
apiRouter.get('/media/:fileId', requireMediaAuth, MediaController.download);
apiRouter.delete('/media/:fileId', requireAuth, MediaController.remove);

// ---- Status Routes ----
apiRouter.get('/status', requireAuth, StatusController.list);
apiRouter.post('/status', requireAuth, StatusController.create);
apiRouter.post('/status/:statusId/view', requireAuth, StatusController.markViewed);
apiRouter.post('/status/:statusId/reply', requireAuth, StatusController.reply);
apiRouter.delete('/status/:statusId', requireAuth, StatusController.remove);

// ---- Calls & WebRTC ICE Config Routes ----
apiRouter.get('/calls/ice-config', requireAuth, CallController.iceConfig);
apiRouter.get('/calls/history', requireAuth, CallController.history);
apiRouter.post('/calls', requireAuth, CallController.create);
apiRouter.patch('/calls/:callId', requireAuth, CallController.update);
apiRouter.delete('/calls/:callId', requireAuth, CallController.remove);

// ---- Notifications Routes ----
apiRouter.get('/notifications', requireAuth, NotificationController.list);
apiRouter.post('/notifications/read', requireAuth, NotificationController.markRead);
apiRouter.post(
  '/notifications/:notificationId/read',
  requireAuth,
  NotificationController.markRead
);
