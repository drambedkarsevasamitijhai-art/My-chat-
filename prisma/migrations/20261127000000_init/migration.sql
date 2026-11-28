-- VerveChat Initial PostgreSQL Migration (Prisma compatible)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TYPE "VisibilityScope" AS ENUM ('EVERYONE', 'FRIENDS', 'NOBODY');
CREATE TYPE "FriendRequestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED');
CREATE TYPE "ConversationType" AS ENUM ('DIRECT', 'GROUP');
CREATE TYPE "GroupMemberRole" AS ENUM ('OWNER', 'ADMIN', 'MEMBER');
CREATE TYPE "MessageType" AS ENUM ('TEXT', 'IMAGE', 'VIDEO', 'AUDIO', 'VOICE', 'PDF', 'DOCUMENT', 'SYSTEM');
CREATE TYPE "ReceiptState" AS ENUM ('SENT', 'DELIVERED', 'READ');
CREATE TYPE "StatusType" AS ENUM ('TEXT', 'IMAGE', 'VIDEO');
CREATE TYPE "CallMediaType" AS ENUM ('AUDIO', 'VIDEO');
CREATE TYPE "CallStatus" AS ENUM ('RINGING', 'ONGOING', 'COMPLETED', 'MISSED', 'REJECTED', 'FAILED');
CREATE TYPE "NotificationType" AS ENUM ('NEW_MESSAGE', 'FRIEND_REQUEST', 'FRIEND_REQUEST_ACCEPTED', 'GROUP_MESSAGE', 'INCOMING_CALL', 'STATUS_UPDATE', 'SYSTEM');

CREATE TABLE "User" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "fullName" VARCHAR(120) NOT NULL,
  "mobileNumber" VARCHAR(32) NOT NULL UNIQUE,
  "normalizedMobile" VARCHAR(24) NOT NULL UNIQUE,
  "chatId" VARCHAR(32) NOT NULL,
  "chatIdLower" VARCHAR(32) NOT NULL UNIQUE,
  "passwordHash" TEXT NOT NULL,
  "recoveryCodeHash" TEXT,
  "identityPublicKey" TEXT,
  "avatarUrl" TEXT,
  "about" VARCHAR(240) NOT NULL DEFAULT 'Hey there! I am using VerveChat.',
  "isOnline" BOOLEAN NOT NULL DEFAULT FALSE,
  "lastSeenAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX "User_chatIdLower_idx" ON "User"("chatIdLower");
CREATE INDEX "User_normalizedMobile_idx" ON "User"("normalizedMobile");
CREATE INDEX "User_isOnline_lastSeenAt_idx" ON "User"("isOnline", "lastSeenAt");

CREATE TABLE "UserPrivateSettings" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL UNIQUE REFERENCES "User"("id") ON DELETE CASCADE,
  "lastSeenVisibility" "VisibilityScope" NOT NULL DEFAULT 'EVERYONE',
  "profilePhotoVisibility" "VisibilityScope" NOT NULL DEFAULT 'EVERYONE',
  "aboutVisibility" "VisibilityScope" NOT NULL DEFAULT 'EVERYONE',
  "statusVisibility" "VisibilityScope" NOT NULL DEFAULT 'FRIENDS',
  "mobileDiscoverable" BOOLEAN NOT NULL DEFAULT TRUE,
  "readReceiptsEnabled" BOOLEAN NOT NULL DEFAULT TRUE,
  "typingIndicatorsEnabled" BOOLEAN NOT NULL DEFAULT TRUE,
  "pushNotificationsEnabled" BOOLEAN NOT NULL DEFAULT TRUE,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE "DeviceSession" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "deviceName" VARCHAR(120) NOT NULL,
  "platform" VARCHAR(40) NOT NULL,
  "ipAddress" VARCHAR(64),
  "userAgent" VARCHAR(300),
  "pushToken" TEXT,
  "pushProvider" VARCHAR(32),
  "revokedAt" TIMESTAMPTZ,
  "lastActiveAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX "DeviceSession_userId_revokedAt_idx" ON "DeviceSession"("userId", "revokedAt");

CREATE TABLE "RefreshToken" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "sessionId" UUID NOT NULL REFERENCES "DeviceSession"("id") ON DELETE CASCADE,
  "tokenHash" VARCHAR(128) NOT NULL UNIQUE,
  "familyId" UUID NOT NULL,
  "replacedByTokenId" UUID,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "revokedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX "RefreshToken_userId_revokedAt_idx" ON "RefreshToken"("userId", "revokedAt");
CREATE INDEX "RefreshToken_familyId_idx" ON "RefreshToken"("familyId");
CREATE INDEX "RefreshToken_expiresAt_idx" ON "RefreshToken"("expiresAt");

CREATE TABLE "FriendRequest" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "senderId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "receiverId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "status" "FriendRequestStatus" NOT NULL DEFAULT 'PENDING',
  "note" VARCHAR(240),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE ("senderId", "receiverId")
);
CREATE INDEX "FriendRequest_receiverId_status_idx" ON "FriendRequest"("receiverId", "status");
CREATE INDEX "FriendRequest_senderId_status_idx" ON "FriendRequest"("senderId", "status");

CREATE TABLE "Friendship" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "userAId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "userBId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE ("userAId", "userBId")
);
CREATE INDEX "Friendship_userAId_idx" ON "Friendship"("userAId");
CREATE INDEX "Friendship_userBId_idx" ON "Friendship"("userBId");

CREATE TABLE "BlockedUser" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "blockerId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "blockedId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE ("blockerId", "blockedId")
);

CREATE TABLE "Group" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "name" VARCHAR(120) NOT NULL,
  "description" VARCHAR(500) NOT NULL DEFAULT '',
  "avatarUrl" TEXT,
  "accentColor" VARCHAR(16) NOT NULL DEFAULT '#0A7E5A',
  "createdById" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,
  "onlyAdminsCanPost" BOOLEAN NOT NULL DEFAULT FALSE,
  "onlyAdminsCanEdit" BOOLEAN NOT NULL DEFAULT TRUE,
  "onlyAdminsCanInvite" BOOLEAN NOT NULL DEFAULT FALSE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE "GroupMember" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "groupId" UUID NOT NULL REFERENCES "Group"("id") ON DELETE CASCADE,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "role" "GroupMemberRole" NOT NULL DEFAULT 'MEMBER',
  "joinedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE ("groupId", "userId")
);

CREATE TABLE "Conversation" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "type" "ConversationType" NOT NULL DEFAULT 'DIRECT',
  "directKey" VARCHAR(96) UNIQUE,
  "groupId" UUID UNIQUE REFERENCES "Group"("id") ON DELETE CASCADE,
  "lastMessageAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX "Conversation_lastMessageAt_idx" ON "Conversation"("lastMessageAt");

CREATE TABLE "ConversationMember" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "conversationId" UUID NOT NULL REFERENCES "Conversation"("id") ON DELETE CASCADE,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "mutedUntil" TIMESTAMPTZ,
  "lastReadAt" TIMESTAMPTZ,
  "joinedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE ("conversationId", "userId")
);

CREATE TABLE "MediaFile" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "ownerId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "objectKey" VARCHAR(255) NOT NULL UNIQUE,
  "bucket" VARCHAR(100) NOT NULL,
  "originalName" VARCHAR(255) NOT NULL,
  "mimeType" VARCHAR(120) NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "category" VARCHAR(32) NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE "Message" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "conversationId" UUID NOT NULL REFERENCES "Conversation"("id") ON DELETE CASCADE,
  "senderId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "type" "MessageType" NOT NULL DEFAULT 'TEXT',
  "body" TEXT NOT NULL DEFAULT '',
  "encryptedPayload" TEXT,
  "mediaFileId" UUID REFERENCES "MediaFile"("id") ON DELETE SET NULL,
  "replyToMessageId" UUID REFERENCES "Message"("id") ON DELETE SET NULL,
  "forwardedFromId" UUID,
  "isEdited" BOOLEAN NOT NULL DEFAULT FALSE,
  "editedAt" TIMESTAMPTZ,
  "deletedForEveryone" BOOLEAN NOT NULL DEFAULT FALSE,
  "deletedForUserIds" TEXT[] NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");

CREATE TABLE "MessageReaction" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "messageId" UUID NOT NULL REFERENCES "Message"("id") ON DELETE CASCADE,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "emoji" VARCHAR(16) NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE ("messageId", "userId", "emoji")
);

CREATE TABLE "MessageReceipt" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "messageId" UUID NOT NULL REFERENCES "Message"("id") ON DELETE CASCADE,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "state" "ReceiptState" NOT NULL DEFAULT 'SENT',
  "deliveredAt" TIMESTAMPTZ,
  "readAt" TIMESTAMPTZ,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE ("messageId", "userId")
);

CREATE TABLE "Status" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "type" "StatusType" NOT NULL DEFAULT 'TEXT',
  "text" TEXT,
  "caption" VARCHAR(300),
  "backgroundColor" VARCHAR(24),
  "fontStyle" VARCHAR(24),
  "mediaFileId" UUID REFERENCES "MediaFile"("id") ON DELETE SET NULL,
  "privacy" "VisibilityScope" NOT NULL DEFAULT 'FRIENDS',
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX "Status_expiresAt_idx" ON "Status"("expiresAt");

CREATE TABLE "StatusView" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "statusId" UUID NOT NULL REFERENCES "Status"("id") ON DELETE CASCADE,
  "viewerId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "viewedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE ("statusId", "viewerId")
);

CREATE TABLE "Call" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "callerId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "calleeId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "mediaType" "CallMediaType" NOT NULL DEFAULT 'AUDIO',
  "status" "CallStatus" NOT NULL DEFAULT 'RINGING',
  "startedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "answeredAt" TIMESTAMPTZ,
  "endedAt" TIMESTAMPTZ,
  "durationSeconds" INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE "Notification" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "type" "NotificationType" NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "body" VARCHAR(400) NOT NULL,
  "metadata" JSONB,
  "isRead" BOOLEAN NOT NULL DEFAULT FALSE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE "AuditLog" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" UUID REFERENCES "User"("id") ON DELETE SET NULL,
  "action" VARCHAR(80) NOT NULL,
  "ipAddress" VARCHAR(64),
  "userAgent" VARCHAR(300),
  "details" JSONB,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
