export type VisibilityScope = 'EVERYONE' | 'FRIENDS' | 'NOBODY';
export type RelationshipState =
  | 'FRIENDS'
  | 'OUTGOING_PENDING'
  | 'INCOMING_PENDING'
  | 'BLOCKED'
  | 'NONE';

export interface UserPrivateSettings {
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

export interface UserProfile {
  id: string;
  fullName: string;
  mobileNumber?: string;
  chatId: string;
  avatarUrl: string | null;
  about: string;
  isOnline: boolean;
  lastSeenAt: string | null;
  identityPublicKey: string | null;
  privacy?: UserPrivateSettings;
}

export interface DeviceSession {
  id: string;
  deviceName: string;
  platform: string;
  ipAddress: string | null;
  userAgent: string | null;
  lastActiveAt: string;
  createdAt: string;
}

export interface FriendSearchResult {
  user: UserProfile;
  relationship: RelationshipState;
  requestId?: string;
}

export interface FriendRequestItem {
  request: {
    id: string;
    senderId: string;
    receiverId: string;
    status: string;
    note: string | null;
    createdAt: string;
  };
  user: UserProfile;
}

export interface ConversationItem {
  id: string;
  type: 'DIRECT' | 'GROUP';
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string | null;
  unreadCount: number;
  peer: UserProfile | null;
  group: {
    id: string;
    name: string;
    description: string;
    avatarUrl: string | null;
    accentColor: string;
    onlyAdminsCanPost: boolean;
    onlyAdminsCanEdit: boolean;
    onlyAdminsCanInvite: boolean;
    memberCount: number;
    myRole: 'OWNER' | 'ADMIN' | 'MEMBER';
  } | null;
  lastMessage: {
    id: string;
    senderId: string;
    senderName: string;
    type: string;
    body: string;
    deletedForEveryone: boolean;
    createdAt: string;
  } | null;
}

export interface GroupMemberItem {
  role: 'OWNER' | 'ADMIN' | 'MEMBER';
  joinedAt: string;
  user: UserProfile;
}

export interface GroupDetails {
  group: {
    id: string;
    name: string;
    description: string;
    avatarUrl: string | null;
    accentColor: string;
    onlyAdminsCanPost: boolean;
    onlyAdminsCanEdit: boolean;
    onlyAdminsCanInvite: boolean;
  };
  conversationId: string | null;
  myRole: 'OWNER' | 'ADMIN' | 'MEMBER';
  members: GroupMemberItem[];
}

export interface MessageMedia {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  url: string;
}

export interface MessageItem {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl: string | null;
  type: 'TEXT' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'VOICE' | 'PDF' | 'DOCUMENT' | 'SYSTEM';
  body: string;
  encryptedPayload: string | null;
  mediaFile: MessageMedia | null;
  replyTo: {
    id: string;
    senderId: string;
    senderName: string;
    body: string;
    type: string;
  } | null;
  forwardedFromId: string | null;
  isEdited: boolean;
  editedAt: string | null;
  deletedForEveryone: boolean;
  reactions: Array<{ emoji: string; userIds: string[] }>;
  deliveryState: 'SENT' | 'DELIVERED' | 'READ';
  createdAt: string;
}

export interface StatusItem {
  id: string;
  userId: string;
  user: UserProfile | null;
  type: 'TEXT' | 'IMAGE' | 'VIDEO';
  text: string | null;
  caption: string | null;
  backgroundColor: string | null;
  fontStyle: string | null;
  mediaUrl: string | null;
  privacy: VisibilityScope;
  createdAt: string;
  expiresAt: string;
  viewCount: number;
  hasViewed: boolean;
  viewers: Array<{ viewedAt: string; user: UserProfile }>;
}

export interface CallLogItem {
  id: string;
  callerId: string;
  calleeId: string;
  mediaType: 'AUDIO' | 'VIDEO';
  status: 'RINGING' | 'ONGOING' | 'COMPLETED' | 'MISSED' | 'REJECTED' | 'FAILED';
  direction: 'OUTGOING' | 'INCOMING' | 'MISSED';
  startedAt: string;
  answeredAt: string | null;
  endedAt: string | null;
  durationSeconds: number;
  peer: UserProfile | null;
}

export interface ServerNotification {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  metadata: Record<string, unknown> | null;
  isRead: boolean;
  createdAt: string;
}

export interface IceConfigResponse {
  iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }>;
  turnConfigured: boolean;
  notice: string;
}
