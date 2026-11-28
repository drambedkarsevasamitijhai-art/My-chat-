import type { Request } from 'express';

export type VisibilityScope = 'EVERYONE' | 'FRIENDS' | 'NOBODY';
export type FriendRequestStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED';
export type ConversationType = 'DIRECT' | 'GROUP';
export type GroupMemberRole = 'OWNER' | 'ADMIN' | 'MEMBER';
export type MessageType =
  | 'TEXT'
  | 'IMAGE'
  | 'VIDEO'
  | 'AUDIO'
  | 'VOICE'
  | 'PDF'
  | 'DOCUMENT'
  | 'SYSTEM';
export type ReceiptState = 'SENT' | 'DELIVERED' | 'READ';
export type StatusType = 'TEXT' | 'IMAGE' | 'VIDEO';
export type CallMediaType = 'AUDIO' | 'VIDEO';
export type CallStatus =
  | 'RINGING'
  | 'ONGOING'
  | 'COMPLETED'
  | 'MISSED'
  | 'REJECTED'
  | 'FAILED';
export type NotificationType =
  | 'NEW_MESSAGE'
  | 'FRIEND_REQUEST'
  | 'FRIEND_REQUEST_ACCEPTED'
  | 'GROUP_MESSAGE'
  | 'INCOMING_CALL'
  | 'STATUS_UPDATE'
  | 'SYSTEM';

export interface UserPrivateSettingsRecord {
  id: string;
  userId: string;
  lastSeenVisibility: VisibilityScope;
  profilePhotoVisibility: VisibilityScope;
  aboutVisibility: VisibilityScope;
  statusVisibility: VisibilityScope;
  mobileDiscoverable: boolean;
  readReceiptsEnabled: boolean;
  typingIndicatorsEnabled: boolean;
  pushNotificationsEnabled: boolean;
  updatedAt: string;
}

export interface UserRecord {
  id: string;
  fullName: string;
  mobileNumber: string;
  normalizedMobile: string;
  chatId: string;
  chatIdLower: string;
  passwordHash: string;
  recoveryCodeHash: string | null;
  identityPublicKey: string | null;
  avatarUrl: string | null;
  about: string;
  isOnline: boolean;
  lastSeenAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicUserDTO {
  id: string;
  fullName: string;
  mobileNumber?: string;
  chatId: string;
  avatarUrl: string | null;
  about: string;
  isOnline: boolean;
  lastSeenAt: string | null;
  identityPublicKey: string | null;
  privacy?: UserPrivateSettingsRecord;
}

export interface DeviceSessionRecord {
  id: string;
  userId: string;
  deviceName: string;
  platform: string;
  ipAddress: string | null;
  userAgent: string | null;
  pushToken: string | null;
  pushProvider: string | null;
  revokedAt: string | null;
  lastActiveAt: string;
  createdAt: string;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  sessionId: string;
  tokenHash: string;
  familyId: string;
  replacedByTokenId: string | null;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface FriendRequestRecord {
  id: string;
  senderId: string;
  receiverId: string;
  status: FriendRequestStatus;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FriendshipRecord {
  id: string;
  userAId: string;
  userBId: string;
  createdAt: string;
}

export interface BlockedUserRecord {
  id: string;
  blockerId: string;
  blockedId: string;
  createdAt: string;
}

export interface GroupRecord {
  id: string;
  name: string;
  description: string;
  avatarUrl: string | null;
  accentColor: string;
  createdById: string;
  onlyAdminsCanPost: boolean;
  onlyAdminsCanEdit: boolean;
  onlyAdminsCanInvite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GroupMemberRecord {
  id: string;
  groupId: string;
  userId: string;
  role: GroupMemberRole;
  joinedAt: string;
}

export interface ConversationRecord {
  id: string;
  type: ConversationType;
  directKey: string | null;
  groupId: string | null;
  lastMessageAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMemberRecord {
  id: string;
  conversationId: string;
  userId: string;
  mutedUntil: string | null;
  lastReadAt: string | null;
  joinedAt: string;
}

export interface MediaFileRecord {
  id: string;
  ownerId: string;
  objectKey: string;
  bucket: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  createdAt: string;
}

export interface MessageRecord {
  id: string;
  conversationId: string;
  senderId: string;
  type: MessageType;
  body: string;
  encryptedPayload: string | null;
  mediaFileId: string | null;
  replyToMessageId: string | null;
  forwardedFromId: string | null;
  isEdited: boolean;
  editedAt: string | null;
  deletedForEveryone: boolean;
  deletedForUserIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface MessageReactionRecord {
  id: string;
  messageId: string;
  userId: string;
  emoji: string;
  createdAt: string;
}

export interface MessageReceiptRecord {
  id: string;
  messageId: string;
  userId: string;
  state: ReceiptState;
  deliveredAt: string | null;
  readAt: string | null;
  updatedAt: string;
}

export interface StatusRecord {
  id: string;
  userId: string;
  type: StatusType;
  text: string | null;
  caption: string | null;
  backgroundColor: string | null;
  fontStyle: string | null;
  mediaFileId: string | null;
  privacy: VisibilityScope;
  expiresAt: string;
  createdAt: string;
}

export interface StatusViewRecord {
  id: string;
  statusId: string;
  viewerId: string;
  viewedAt: string;
}

export interface CallRecord {
  id: string;
  callerId: string;
  calleeId: string;
  mediaType: CallMediaType;
  status: CallStatus;
  startedAt: string;
  answeredAt: string | null;
  endedAt: string | null;
  durationSeconds: number;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  metadata: Record<string, unknown> | null;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  userId: string | null;
  action: string;
  ipAddress: string | null;
  userAgent: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface AccessTokenPayload {
  sub: string;
  chatId: string;
  sessionId: string;
  type: 'access';
}

export interface AuthenticatedRequest extends Request {
  auth?: {
    userId: string;
    chatId: string;
    sessionId: string;
  };
}
