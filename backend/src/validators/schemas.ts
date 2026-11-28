import { z } from 'zod';

const mobileRegex = /^\+?[\d\s()-]{7,20}$/;
const chatIdRegex = /^@?[a-zA-Z0-9._]{3,24}$/;

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
    mobileNumber: z
      .string()
      .trim()
      .regex(mobileRegex, 'Enter a valid mobile number (7 to 15 digits)'),
    chatId: z
      .string()
      .trim()
      .regex(
        chatIdRegex,
        'Chat ID must be 3–24 characters using letters, numbers, dots, or underscores'
      ),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    confirmPassword: z.string().min(1, 'Confirm your password'),
    deviceName: z.string().trim().max(120).optional(),
    platform: z.string().trim().max(40).optional(),
    identityPublicKey: z.string().max(2048).optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Password and Confirm Password do not match',
    path: ['confirmPassword'],
  });

export const loginSchema = z.object({
  mobileNumber: z.string().trim().regex(mobileRegex, 'Enter a valid mobile number'),
  chatId: z.string().trim().regex(chatIdRegex, 'Enter a valid Unique Chat ID'),
  password: z.string().min(1, 'Password is required').max(128),
  deviceName: z.string().trim().max(120).optional(),
  platform: z.string().trim().max(40).optional(),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
    confirmNewPassword: z.string().min(1),
  })
  .refine((d) => d.newPassword === d.confirmNewPassword, {
    message: 'New password and confirmation do not match',
    path: ['confirmNewPassword'],
  });

export const recoverAccountSchema = z
  .object({
    mobileNumber: z.string().trim().regex(mobileRegex, 'Enter a valid mobile number'),
    chatId: z.string().trim().regex(chatIdRegex, 'Enter a valid Unique Chat ID'),
    recoveryCode: z.string().trim().min(8, 'Recovery code is required'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
    confirmNewPassword: z.string().min(1),
  })
  .refine((d) => d.newPassword === d.confirmNewPassword, {
    message: 'Passwords do not match',
    path: ['confirmNewPassword'],
  });

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  about: z.string().trim().max(240).optional(),
  avatarUrl: z.string().max(500000).nullable().optional(),
  identityPublicKey: z.string().max(2048).nullable().optional(),
});

const visibilityEnum = z.enum(['EVERYONE', 'FRIENDS', 'NOBODY']);

export const updatePrivacySchema = z.object({
  lastSeenVisibility: visibilityEnum.optional(),
  profilePhotoVisibility: visibilityEnum.optional(),
  aboutVisibility: visibilityEnum.optional(),
  statusVisibility: visibilityEnum.optional(),
  mobileDiscoverable: z.boolean().optional(),
  readReceiptsEnabled: z.boolean().optional(),
  typingIndicatorsEnabled: z.boolean().optional(),
  pushNotificationsEnabled: z.boolean().optional(),
});

export const friendSearchSchema = z.object({
  query: z.string().trim().min(1, 'Enter a Chat ID or mobile number to search').max(64),
  mode: z.enum(['all', 'chatId', 'mobile']).default('all'),
});

export const friendRequestSchema = z.object({
  targetUserId: z.string().uuid('Invalid user ID'),
  note: z.string().trim().max(240).optional(),
});

export const friendActionSchema = z.object({
  requestId: z.string().uuid('Invalid request ID'),
});

export const blockUserSchema = z.object({
  userId: z.string().uuid('Invalid user ID'),
});

export const directConversationSchema = z.object({
  peerUserId: z.string().uuid('Invalid user ID'),
});

export const sendMessageSchema = z.object({
  conversationId: z.string().uuid('Invalid conversation ID'),
  type: z
    .enum(['TEXT', 'IMAGE', 'VIDEO', 'AUDIO', 'VOICE', 'PDF', 'DOCUMENT'])
    .default('TEXT'),
  body: z.string().max(8000).default(''),
  encryptedPayload: z.string().max(16000).nullable().optional(),
  mediaFileId: z.string().uuid().nullable().optional(),
  replyToMessageId: z.string().uuid().nullable().optional(),
});

export const editMessageSchema = z.object({
  body: z.string().trim().min(1, 'Message text cannot be empty').max(8000),
});

export const reactMessageSchema = z.object({
  emoji: z.string().trim().min(1).max(16),
});

export const forwardMessageSchema = z.object({
  targetConversationIds: z.array(z.string().uuid()).min(1).max(10),
});

export const createGroupSchema = z.object({
  name: z.string().trim().min(2, 'Group name must be at least 2 characters').max(120),
  description: z.string().trim().max(500).default(''),
  avatarUrl: z.string().max(500000).nullable().optional(),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  memberIds: z.array(z.string().uuid()).min(1, 'Add at least one member'),
  onlyAdminsCanPost: z.boolean().optional(),
  onlyAdminsCanEdit: z.boolean().optional(),
  onlyAdminsCanInvite: z.boolean().optional(),
});

export const updateGroupSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(500).optional(),
  avatarUrl: z.string().max(500000).nullable().optional(),
  onlyAdminsCanPost: z.boolean().optional(),
  onlyAdminsCanEdit: z.boolean().optional(),
  onlyAdminsCanInvite: z.boolean().optional(),
});

export const groupMembersSchema = z.object({
  memberIds: z.array(z.string().uuid()).min(1),
});

export const groupRoleSchema = z.object({
  role: z.enum(['ADMIN', 'MEMBER']),
});

export const createStatusSchema = z.object({
  type: z.enum(['TEXT', 'IMAGE', 'VIDEO']),
  text: z.string().trim().max(700).optional(),
  caption: z.string().trim().max(300).optional(),
  backgroundColor: z.string().max(24).optional(),
  fontStyle: z.enum(['sans', 'display', 'mono']).optional(),
  mediaFileId: z.string().uuid().nullable().optional(),
  privacy: visibilityEnum.default('FRIENDS'),
});

export const statusReplySchema = z.object({
  text: z.string().trim().min(1, 'Reply cannot be empty').max(2000),
});

export const createCallSchema = z.object({
  calleeId: z.string().uuid(),
  mediaType: z.enum(['AUDIO', 'VIDEO']).default('AUDIO'),
});

export const updateCallSchema = z.object({
  status: z.enum(['ONGOING', 'COMPLETED', 'MISSED', 'REJECTED', 'FAILED']),
  durationSeconds: z.number().int().min(0).max(86400).optional(),
});

export const registerPushTokenSchema = z.object({
  pushToken: z.string().min(8).max(1024),
  pushProvider: z.enum(['fcm', 'apns', 'webpush', 'webhook']),
});
