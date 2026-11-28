import { apiRequest } from '../lib/apiClient';
import type {
  CallLogItem,
  ConversationItem,
  DeviceSession,
  FriendRequestItem,
  FriendSearchResult,
  GroupDetails,
  IceConfigResponse,
  MessageItem,
  MessageMedia,
  ServerNotification,
  StatusItem,
  UserPrivateSettings,
  UserProfile,
  VisibilityScope,
} from '../types/api';

export const AuthApi = {
  checkAvailability(params: { chatId?: string; mobileNumber?: string }) {
    const qs = new URLSearchParams();
    if (params.chatId) qs.set('chatId', params.chatId);
    if (params.mobileNumber) qs.set('mobileNumber', params.mobileNumber);
    return apiRequest<{ chatIdAvailable?: boolean; mobileAvailable?: boolean }>(
      `/api/auth/availability?${qs.toString()}`,
      { timeoutMs: 5000, skipAuthRetry: true }
    );
  },
  getSessions() {
    return apiRequest<{ sessions: DeviceSession[]; currentSessionId: string }>(
      '/api/auth/sessions'
    );
  },
  revokeSession(sessionId: string) {
    return apiRequest<{ ok: boolean }>(`/api/auth/sessions/${sessionId}`, {
      method: 'DELETE',
    });
  },
  changePassword(payload: {
    currentPassword: string;
    newPassword: string;
    confirmNewPassword: string;
  }) {
    return apiRequest<{ ok: boolean; message: string }>('/api/auth/change-password', {
      method: 'POST',
      body: payload,
    });
  },
  recoverAccount(payload: {
    mobileNumber: string;
    chatId: string;
    recoveryCode: string;
    newPassword: string;
    confirmNewPassword: string;
  }) {
    return apiRequest<{ ok: boolean; message: string; newRecoveryCode: string }>(
      '/api/auth/recover',
      { method: 'POST', body: payload, skipAuthRetry: true }
    );
  },
};

export const UserApi = {
  updateProfile(payload: {
    fullName?: string;
    about?: string;
    avatarUrl?: string | null;
  }) {
    return apiRequest<{ user: UserProfile }>('/api/users/me', {
      method: 'PATCH',
      body: payload,
    });
  },
  updatePrivacy(payload: Partial<UserPrivateSettings>) {
    return apiRequest<{ privacy: UserPrivateSettings }>('/api/users/me/privacy', {
      method: 'PATCH',
      body: payload,
    });
  },
};

export const FriendApi = {
  search(query: string, mode: 'all' | 'chatId' | 'mobile' = 'all') {
    return apiRequest<{ results: FriendSearchResult[] }>('/api/friends/search', {
      method: 'POST',
      body: { query, mode },
    });
  },
  sendRequest(targetUserId: string, note?: string) {
    return apiRequest<{ request: unknown }>('/api/friends/request', {
      method: 'POST',
      body: { targetUserId, note },
    });
  },
  acceptRequest(requestId: string) {
    return apiRequest<{ request: unknown }>('/api/friends/accept', {
      method: 'POST',
      body: { requestId },
    });
  },
  rejectRequest(requestId: string) {
    return apiRequest<{ request: unknown }>('/api/friends/reject', {
      method: 'POST',
      body: { requestId },
    });
  },
  getRequests() {
    return apiRequest<{
      incoming: FriendRequestItem[];
      outgoing: FriendRequestItem[];
    }>('/api/friends/requests');
  },
  getList() {
    return apiRequest<{ friends: UserProfile[] }>('/api/friends/list');
  },
  removeFriend(friendId: string) {
    return apiRequest<{ ok: boolean }>(`/api/friends/${friendId}`, {
      method: 'DELETE',
    });
  },
  blockUser(userId: string) {
    return apiRequest<{ ok: boolean }>('/api/friends/block', {
      method: 'POST',
      body: { userId },
    });
  },
  unblockUser(userId: string) {
    return apiRequest<{ ok: boolean }>(`/api/friends/block/${userId}`, {
      method: 'DELETE',
    });
  },
  getBlocked() {
    return apiRequest<{ blocked: UserProfile[] }>('/api/friends/blocked');
  },
};

export const ChatApi = {
  getConversations() {
    return apiRequest<{ conversations: ConversationItem[] }>('/api/conversations');
  },
  openDirect(peerUserId: string) {
    return apiRequest<{ conversation: ConversationItem }>('/api/conversations/direct', {
      method: 'POST',
      body: { peerUserId },
    });
  },
  getMessages(conversationId: string, before?: string, limit = 40) {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (before) qs.set('before', before);
    return apiRequest<{
      messages: MessageItem[];
      hasMore: boolean;
      nextCursor: string | null;
    }>(`/api/conversations/${conversationId}/messages?${qs.toString()}`);
  },
  markRead(conversationId: string) {
    return apiRequest<{ ok: boolean }>(`/api/conversations/${conversationId}/read`, {
      method: 'POST',
    });
  },
  sendMessage(payload: {
    conversationId: string;
    type?: MessageItem['type'];
    body: string;
    mediaFileId?: string | null;
    replyToMessageId?: string | null;
  }) {
    return apiRequest<{ message: MessageItem }>('/api/messages', {
      method: 'POST',
      body: payload,
    });
  },
  editMessage(messageId: string, body: string) {
    return apiRequest<{ message: MessageItem }>(`/api/messages/${messageId}`, {
      method: 'PATCH',
      body: { body },
    });
  },
  deleteMessage(messageId: string, scope: 'me' | 'everyone') {
    return apiRequest<{ ok: boolean; message: MessageItem }>(
      `/api/messages/${messageId}?scope=${scope}`,
      { method: 'DELETE' }
    );
  },
  toggleReaction(messageId: string, emoji: string) {
    return apiRequest<{ message: MessageItem }>(`/api/messages/${messageId}/react`, {
      method: 'POST',
      body: { emoji },
    });
  },
  forwardMessage(messageId: string, targetConversationIds: string[]) {
    return apiRequest<{ messages: MessageItem[] }>(`/api/messages/${messageId}/forward`, {
      method: 'POST',
      body: { targetConversationIds },
    });
  },
};

export const GroupApi = {
  create(payload: {
    name: string;
    description?: string;
    accentColor?: string;
    memberIds: string[];
    onlyAdminsCanPost?: boolean;
    onlyAdminsCanEdit?: boolean;
    onlyAdminsCanInvite?: boolean;
  }) {
    return apiRequest<{ group: unknown; conversation: ConversationItem }>('/api/groups', {
      method: 'POST',
      body: payload,
    });
  },
  getDetails(groupId: string) {
    return apiRequest<GroupDetails>(`/api/groups/${groupId}`);
  },
  update(
    groupId: string,
    payload: {
      name?: string;
      description?: string;
      avatarUrl?: string | null;
      onlyAdminsCanPost?: boolean;
      onlyAdminsCanEdit?: boolean;
      onlyAdminsCanInvite?: boolean;
    }
  ) {
    return apiRequest<GroupDetails>(`/api/groups/${groupId}`, {
      method: 'PATCH',
      body: payload,
    });
  },
  addMembers(groupId: string, memberIds: string[]) {
    return apiRequest<GroupDetails>(`/api/groups/${groupId}/members`, {
      method: 'POST',
      body: { memberIds },
    });
  },
  removeMember(groupId: string, userId: string) {
    return apiRequest<{ ok: boolean }>(`/api/groups/${groupId}/members/${userId}`, {
      method: 'DELETE',
    });
  },
  updateRole(groupId: string, userId: string, role: 'ADMIN' | 'MEMBER') {
    return apiRequest<GroupDetails>(`/api/groups/${groupId}/members/${userId}/role`, {
      method: 'PATCH',
      body: { role },
    });
  },
  leave(groupId: string) {
    return apiRequest<{ ok: boolean }>(`/api/groups/${groupId}/leave`, {
      method: 'POST',
    });
  },
};

export const MediaApi = {
  async upload(file: File) {
    const form = new FormData();
    form.append('file', file);
    return apiRequest<{
      media: MessageMedia & { messageType: MessageItem['type'] };
    }>('/api/media/upload', {
      method: 'POST',
      body: form,
      isFormData: true,
      timeoutMs: 30000,
    });
  },
  deleteFile(fileId: string) {
    return apiRequest<{ ok: boolean }>(`/api/media/${fileId}`, {
      method: 'DELETE',
    });
  },
};

export const StatusApi = {
  list() {
    return apiRequest<{ statuses: StatusItem[] }>('/api/status');
  },
  create(payload: {
    type: 'TEXT' | 'IMAGE' | 'VIDEO';
    text?: string;
    caption?: string;
    backgroundColor?: string;
    fontStyle?: 'sans' | 'display' | 'mono';
    mediaFileId?: string | null;
    privacy?: VisibilityScope;
  }) {
    return apiRequest<{ status: unknown }>('/api/status', {
      method: 'POST',
      body: payload,
    });
  },
  markViewed(statusId: string) {
    return apiRequest<{ ok: boolean }>(`/api/status/${statusId}/view`, {
      method: 'POST',
    });
  },
  reply(statusId: string, text: string) {
    return apiRequest<{ conversationId: string; message: MessageItem }>(
      `/api/status/${statusId}/reply`,
      { method: 'POST', body: { text } }
    );
  },
  delete(statusId: string) {
    return apiRequest<{ ok: boolean }>(`/api/status/${statusId}`, {
      method: 'DELETE',
    });
  },
};

export const CallApi = {
  getIceConfig() {
    return apiRequest<IceConfigResponse>('/api/calls/ice-config');
  },
  getHistory() {
    return apiRequest<{ calls: CallLogItem[] }>('/api/calls/history');
  },
  create(calleeId: string, mediaType: 'AUDIO' | 'VIDEO') {
    return apiRequest<{ call: CallLogItem }>('/api/calls', {
      method: 'POST',
      body: { calleeId, mediaType },
    });
  },
  update(callId: string, status: CallLogItem['status'], durationSeconds?: number) {
    return apiRequest<{ call: CallLogItem }>(`/api/calls/${callId}`, {
      method: 'PATCH',
      body: { status, durationSeconds },
    });
  },
  delete(callId: string) {
    return apiRequest<{ ok: boolean }>(`/api/calls/${callId}`, {
      method: 'DELETE',
    });
  },
};

export const NotificationApi = {
  list() {
    return apiRequest<{ notifications: ServerNotification[]; unreadCount: number }>(
      '/api/notifications'
    );
  },
  markRead(notificationId?: string) {
    const path = notificationId
      ? `/api/notifications/${notificationId}/read`
      : '/api/notifications/read';
    return apiRequest<{ ok: boolean }>(path, { method: 'POST' });
  },
};
