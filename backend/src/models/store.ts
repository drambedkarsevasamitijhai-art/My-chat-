import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import type {
  AuditLogRecord,
  BlockedUserRecord,
  CallRecord,
  ConversationMemberRecord,
  ConversationRecord,
  DeviceSessionRecord,
  FriendRequestRecord,
  FriendshipRecord,
  GroupMemberRecord,
  GroupRecord,
  MediaFileRecord,
  MessageReactionRecord,
  MessageReceiptRecord,
  MessageRecord,
  NotificationRecord,
  RefreshTokenRecord,
  StatusRecord,
  StatusViewRecord,
  UserPrivateSettingsRecord,
  UserRecord,
} from '../types/index.ts';
import { hashPassword } from '../utils/password.ts';

export interface DatabaseState {
  users: UserRecord[];
  userPrivateSettings: UserPrivateSettingsRecord[];
  deviceSessions: DeviceSessionRecord[];
  refreshTokens: RefreshTokenRecord[];
  friendRequests: FriendRequestRecord[];
  friendships: FriendshipRecord[];
  blockedUsers: BlockedUserRecord[];
  groups: GroupRecord[];
  groupMembers: GroupMemberRecord[];
  conversations: ConversationRecord[];
  conversationMembers: ConversationMemberRecord[];
  mediaFiles: MediaFileRecord[];
  messages: MessageRecord[];
  messageReactions: MessageReactionRecord[];
  messageReceipts: MessageReceiptRecord[];
  statuses: StatusRecord[];
  statusViews: StatusViewRecord[];
  calls: CallRecord[];
  notifications: NotificationRecord[];
  auditLogs: AuditLogRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'vervechat-db.json');

function emptyState(): DatabaseState {
  return {
    users: [],
    userPrivateSettings: [],
    deviceSessions: [],
    refreshTokens: [],
    friendRequests: [],
    friendships: [],
    blockedUsers: [],
    groups: [],
    groupMembers: [],
    conversations: [],
    conversationMembers: [],
    mediaFiles: [],
    messages: [],
    messageReactions: [],
    messageReceipts: [],
    statuses: [],
    statusViews: [],
    calls: [],
    notifications: [],
    auditLogs: [],
  };
}

class ServerStore {
  public data: DatabaseState;
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.data = emptyState();
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<DatabaseState>;
        this.data = { ...emptyState(), ...parsed };
        this.initialized = this.data.users.length > 0;
      }
    } catch {
      this.data = emptyState();
    }
  }

  public save(): void {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.flushSync();
    }, 80);
  }

  public flushSync(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${DATA_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf-8');
      fs.renameSync(tmp, DATA_FILE);
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }

  public async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.seedDirectoryAccounts();
    await this.initPromise;
  }

  /**
   * Seeds realistic starter directory accounts on an empty database so fresh
   * deployments can test search by Chat ID, mobile lookup, friend requests,
   * real-time Socket.IO messaging, groups, and statuses immediately.
   */
  private async seedDirectoryAccounts(): Promise<void> {
    if (this.data.users.length > 0) {
      this.initialized = true;
      return;
    }

    const now = Date.now();
    const iso = (offsetMs = 0) => new Date(now + offsetMs).toISOString();
    const starterPasswordHash = await hashPassword('VerveDemo@2026');
    const starterRecoveryHash = await hashPassword('VC-DEMO-2026-REC1');

    const ananyaId = '11111111-1111-4111-8111-111111111101';
    const kabirId = '11111111-1111-4111-8111-111111111102';
    const meeraId = '11111111-1111-4111-8111-111111111103';
    const devId = '11111111-1111-4111-8111-111111111104';

    const starterUsers: UserRecord[] = [
      {
        id: ananyaId,
        fullName: 'Ananya Mehta',
        mobileNumber: '+91 98201 44120',
        normalizedMobile: '+919820144120',
        chatId: 'ananya_m',
        chatIdLower: 'ananya_m',
        passwordHash: starterPasswordHash,
        recoveryCodeHash: starterRecoveryHash,
        identityPublicKey: null,
        avatarUrl: '/src/assets/images/avatar_ananya_1795852303571.jpg',
        about: 'Product designer · Coffee & quiet sketches',
        isOnline: false,
        lastSeenAt: iso(-5 * 60 * 1000),
        createdAt: iso(-14 * 86400000),
        updatedAt: iso(-5 * 60 * 1000),
      },
      {
        id: kabirId,
        fullName: 'Kabir Sharma',
        mobileNumber: '+91 98202 55231',
        normalizedMobile: '+919820255231',
        chatId: 'kabir_s',
        chatIdLower: 'kabir_s',
        passwordHash: starterPasswordHash,
        recoveryCodeHash: starterRecoveryHash,
        identityPublicKey: null,
        avatarUrl: '/src/assets/images/avatar_kabir_1795852304049.jpg',
        about: 'Systems engineer · Weekend cyclist',
        isOnline: false,
        lastSeenAt: iso(-12 * 60 * 1000),
        createdAt: iso(-12 * 86400000),
        updatedAt: iso(-12 * 60 * 1000),
      },
      {
        id: meeraId,
        fullName: 'Meera Kapoor',
        mobileNumber: '+91 98203 66342',
        normalizedMobile: '+919820366342',
        chatId: 'meera_k',
        chatIdLower: 'meera_k',
        passwordHash: starterPasswordHash,
        recoveryCodeHash: starterRecoveryHash,
        identityPublicKey: null,
        avatarUrl: '/src/assets/images/avatar_meera_1795852304904.jpg',
        about: 'Spatial architect · Chasing good daylight',
        isOnline: false,
        lastSeenAt: iso(-28 * 60 * 1000),
        createdAt: iso(-10 * 86400000),
        updatedAt: iso(-28 * 60 * 1000),
      },
      {
        id: devId,
        fullName: 'Dev Rathore',
        mobileNumber: '+91 98204 77453',
        normalizedMobile: '+919820477453',
        chatId: 'dev_r',
        chatIdLower: 'dev_r',
        passwordHash: starterPasswordHash,
        recoveryCodeHash: starterRecoveryHash,
        identityPublicKey: null,
        avatarUrl: '/src/assets/images/avatar_dev_1795852305810.jpg',
        about: 'Documentary photographer & travel notes',
        isOnline: false,
        lastSeenAt: iso(-45 * 60 * 1000),
        createdAt: iso(-8 * 86400000),
        updatedAt: iso(-45 * 60 * 1000),
      },
    ];

    this.data.users.push(...starterUsers);
    for (const u of starterUsers) {
      this.data.userPrivateSettings.push({
        id: uuidv4(),
        userId: u.id,
        lastSeenVisibility: 'EVERYONE',
        profilePhotoVisibility: 'EVERYONE',
        aboutVisibility: 'EVERYONE',
        statusVisibility: 'FRIENDS',
        mobileDiscoverable: true,
        readReceiptsEnabled: true,
        typingIndicatorsEnabled: true,
        pushNotificationsEnabled: true,
        updatedAt: iso(),
      });
    }

    // Starter friendships: Ananya <-> Kabir, Ananya <-> Meera, Kabir <-> Meera
    this.data.friendships.push(
      { id: uuidv4(), userAId: ananyaId, userBId: kabirId, createdAt: iso(-7 * 86400000) },
      { id: uuidv4(), userAId: ananyaId, userBId: meeraId, createdAt: iso(-6 * 86400000) },
      { id: uuidv4(), userAId: kabirId, userBId: meeraId, createdAt: iso(-5 * 86400000) }
    );

    // Pending friend request: Dev -> Ananya
    this.data.friendRequests.push({
      id: uuidv4(),
      senderId: devId,
      receiverId: ananyaId,
      status: 'PENDING',
      note: 'Hey Ananya! Great catching up at the design showcase.',
      createdAt: iso(-50 * 60 * 1000),
      updatedAt: iso(-50 * 60 * 1000),
    });

    // Starter direct conversation: Ananya <-> Kabir
    const convDirectId = uuidv4();
    this.data.conversations.push({
      id: convDirectId,
      type: 'DIRECT',
      directKey: `${ananyaId}:${kabirId}`,
      groupId: null,
      lastMessageAt: iso(-18 * 60 * 1000),
      createdAt: iso(-3 * 86400000),
      updatedAt: iso(-18 * 60 * 1000),
    });
    this.data.conversationMembers.push(
      { id: uuidv4(), conversationId: convDirectId, userId: ananyaId, mutedUntil: null, lastReadAt: iso(-10 * 60 * 1000), joinedAt: iso(-3 * 86400000) },
      { id: uuidv4(), conversationId: convDirectId, userId: kabirId, mutedUntil: null, lastReadAt: iso(-18 * 60 * 1000), joinedAt: iso(-3 * 86400000) }
    );

    const msg1Id = uuidv4();
    const msg2Id = uuidv4();
    this.data.messages.push(
      {
        id: msg1Id,
        conversationId: convDirectId,
        senderId: kabirId,
        type: 'TEXT',
        body: 'Hey Ananya! Did you get a chance to check the new Capacitor Android build?',
        encryptedPayload: null,
        mediaFileId: null,
        replyToMessageId: null,
        forwardedFromId: null,
        isEdited: false,
        editedAt: null,
        deletedForEveryone: false,
        deletedForUserIds: [],
        createdAt: iso(-25 * 60 * 1000),
        updatedAt: iso(-25 * 60 * 1000),
      },
      {
        id: msg2Id,
        conversationId: convDirectId,
        senderId: ananyaId,
        type: 'TEXT',
        body: 'Yes! Real-time Socket.IO messaging and bottom tab ergonomics feel super crisp.',
        encryptedPayload: null,
        mediaFileId: null,
        replyToMessageId: msg1Id,
        forwardedFromId: null,
        isEdited: false,
        editedAt: null,
        deletedForEveryone: false,
        deletedForUserIds: [],
        createdAt: iso(-18 * 60 * 1000),
        updatedAt: iso(-18 * 60 * 1000),
      }
    );
    this.data.messageReceipts.push(
      { id: uuidv4(), messageId: msg1Id, userId: ananyaId, state: 'READ', deliveredAt: iso(-25 * 60 * 1000), readAt: iso(-20 * 60 * 1000), updatedAt: iso(-20 * 60 * 1000) },
      { id: uuidv4(), messageId: msg2Id, userId: kabirId, state: 'READ', deliveredAt: iso(-18 * 60 * 1000), readAt: iso(-17 * 60 * 1000), updatedAt: iso(-17 * 60 * 1000) }
    );

    // Starter group conversation: Studio Crew
    const groupId = uuidv4();
    const groupConvId = uuidv4();
    this.data.groups.push({
      id: groupId,
      name: 'Weekend Studio Crew',
      description: 'Design notes, architecture walks, and Saturday coffee meetups.',
      avatarUrl: null,
      accentColor: '#0A7E5A',
      createdById: ananyaId,
      onlyAdminsCanPost: false,
      onlyAdminsCanEdit: true,
      onlyAdminsCanInvite: false,
      createdAt: iso(-4 * 86400000),
      updatedAt: iso(-40 * 60 * 1000),
    });
    this.data.groupMembers.push(
      { id: uuidv4(), groupId, userId: ananyaId, role: 'OWNER', joinedAt: iso(-4 * 86400000) },
      { id: uuidv4(), groupId, userId: kabirId, role: 'ADMIN', joinedAt: iso(-4 * 86400000) },
      { id: uuidv4(), groupId, userId: meeraId, role: 'MEMBER', joinedAt: iso(-4 * 86400000) }
    );
    this.data.conversations.push({
      id: groupConvId,
      type: 'GROUP',
      directKey: null,
      groupId,
      lastMessageAt: iso(-40 * 60 * 1000),
      createdAt: iso(-4 * 86400000),
      updatedAt: iso(-40 * 60 * 1000),
    });
    this.data.conversationMembers.push(
      { id: uuidv4(), conversationId: groupConvId, userId: ananyaId, mutedUntil: null, lastReadAt: iso(-30 * 60 * 1000), joinedAt: iso(-4 * 86400000) },
      { id: uuidv4(), conversationId: groupConvId, userId: kabirId, mutedUntil: null, lastReadAt: iso(-35 * 60 * 1000), joinedAt: iso(-4 * 86400000) },
      { id: uuidv4(), conversationId: groupConvId, userId: meeraId, mutedUntil: null, lastReadAt: iso(-40 * 60 * 1000), joinedAt: iso(-4 * 86400000) }
    );
    const grpMsgId = uuidv4();
    this.data.messages.push({
      id: grpMsgId,
      conversationId: groupConvId,
      senderId: meeraId,
      type: 'TEXT',
      body: 'Saturday 9 AM at the waterfront roastery works for everyone?',
      encryptedPayload: null,
      mediaFileId: null,
      replyToMessageId: null,
      forwardedFromId: null,
      isEdited: false,
      editedAt: null,
      deletedForEveryone: false,
      deletedForUserIds: [],
      createdAt: iso(-40 * 60 * 1000),
      updatedAt: iso(-40 * 60 * 1000),
    });

    // Starter 24h statuses
    this.data.statuses.push(
      {
        id: uuidv4(),
        userId: kabirId,
        type: 'TEXT',
        text: 'Golden hour coastal ride before heading back to the city.',
        caption: null,
        backgroundColor: '#0A7E5A',
        fontStyle: 'display',
        mediaFileId: null,
        privacy: 'FRIENDS',
        expiresAt: iso(21 * 3600000),
        createdAt: iso(-3 * 3600000),
      },
      {
        id: uuidv4(),
        userId: meeraId,
        type: 'TEXT',
        text: 'Sketching courtyard lighting studies all morning.',
        caption: null,
        backgroundColor: '#1E3A5F',
        fontStyle: 'sans',
        mediaFileId: null,
        privacy: 'FRIENDS',
        expiresAt: iso(19 * 3600000),
        createdAt: iso(-5 * 3600000),
      }
    );

    // Starter call records
    this.data.calls.push(
      {
        id: uuidv4(),
        callerId: ananyaId,
        calleeId: kabirId,
        mediaType: 'VIDEO',
        status: 'COMPLETED',
        startedAt: iso(-5 * 3600000),
        answeredAt: iso(-5 * 3600000 + 8000),
        endedAt: iso(-5 * 3600000 + 245000),
        durationSeconds: 237,
      },
      {
        id: uuidv4(),
        callerId: meeraId,
        calleeId: ananyaId,
        mediaType: 'AUDIO',
        status: 'MISSED',
        startedAt: iso(-12 * 3600000),
        answeredAt: null,
        endedAt: iso(-12 * 3600000 + 30000),
        durationSeconds: 0,
      }
    );

    this.initialized = true;
    this.flushSync();
  }
}

export const dbStore = new ServerStore();
