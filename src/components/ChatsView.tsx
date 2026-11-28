import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  CornerUpLeft,
  Download,
  Edit3,
  FileText,
  Forward,
  Image as ImageIcon,
  Info,
  LogOut,
  MessageSquarePlus,
  Paperclip,
  Phone,
  Search,
  Send,
  Shield,
  Smile,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getAuthenticatedMediaUrl } from '../lib/apiClient';
import {
  ChatApi,
  FriendApi,
  GroupApi,
  MediaApi,
} from '../services/apiServices';
import type {
  ConversationItem,
  GroupDetails,
  MessageItem,
  UserProfile,
} from '../types/api';
import { Avatar } from './Avatar';

interface ChatsViewProps {
  initialConversationId: string | null;
  onConversationOpened: () => void;
  onStartCall: (peer: UserProfile, mediaType: 'AUDIO' | 'VIDEO') => void;
  onNotify: (title: string, body: string) => void;
}

const QUICK_EMOJIS = [
  '😀', '😂', '😊', '😍', '🙏', '👍', '🎉', '🔥',
  '❤️', '👏', '🤝', '😮', '🤔', '😎', '✨', '🚀',
  '☕', '📸', '📍', '✅', '💬', '🎧', '🌟', '🙌',
];

const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '🙏', '🔥'];

function formatTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ChatsView({
  initialConversationId,
  onConversationOpened,
  onStartCall,
  onNotify,
}: ChatsViewProps) {
  const { user, socket } = useAuth();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(initialConversationId);
  const [filter, setFilter] = useState<'all' | 'unread' | 'groups'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [loadingConvs, setLoadingConvs] = useState(true);

  // Active thread state
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});

  // Composer state
  const [draft, setDraft] = useState('');
  const [replyingTo, setReplyingTo] = useState<MessageItem | null>(null);
  const [editingMessage, setEditingMessage] = useState<MessageItem | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [selectedMsgActions, setSelectedMsgActions] = useState<string | null>(null);

  // Modals: New Chat / New Group / Forward / Group Info
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [showNewGroupModal, setShowNewGroupModal] = useState(false);
  const [forwardingMsg, setForwardingMsg] = useState<MessageItem | null>(null);
  const [forwardTargets, setForwardTargets] = useState<string[]>([]);
  const [groupDetails, setGroupDetails] = useState<GroupDetails | null>(null);
  const [showGroupDrawer, setShowGroupDrawer] = useState(false);

  // Create Group form
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [newGroupMembers, setNewGroupMembers] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);

  // Group Edit fields
  const [editGroupName, setEditGroupName] = useState('');
  const [editGroupDesc, setEditGroupDesc] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  const activeConv = conversations.find((c) => c.id === activeConvId) || null;

  const loadConversations = useCallback(async () => {
    try {
      const [convsRes, friendsRes] = await Promise.all([
        ChatApi.getConversations(),
        FriendApi.getList(),
      ]);
      setConversations(convsRes.conversations);
      setFriends(friendsRes.friends);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversations.');
    } finally {
      setLoadingConvs(false);
    }
  }, []);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (initialConversationId) {
      setActiveConvId(initialConversationId);
      onConversationOpened();
    }
  }, [initialConversationId, onConversationOpened]);

  const loadMessages = useCallback(async (convId: string) => {
    setLoadingMsgs(true);
    setError(null);
    try {
      const page = await ChatApi.getMessages(convId, undefined, 40);
      setMessages(page.messages);
      setHasMore(page.hasMore);
      setNextCursor(page.nextCursor);
      await ChatApi.markRead(convId).catch(() => {});
      socket?.emit('conversation:join', convId);
      socket?.emit('receipt:read', { conversationId: convId });
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
      );
      window.setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      }, 40);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load messages.');
    } finally {
      setLoadingMsgs(false);
    }
  }, [socket]);

  useEffect(() => {
    if (activeConvId) {
      void loadMessages(activeConvId);
      setShowGroupDrawer(false);
      setGroupDetails(null);
      setReplyingTo(null);
      setEditingMessage(null);
    }
  }, [activeConvId, loadMessages]);

  // Real-time Socket.IO event listeners
  useEffect(() => {
    if (!socket) return;

    const onMessageNew = (msg: MessageItem) => {
      if (msg.conversationId === activeConvId) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        window.setTimeout(() => {
          messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }, 40);
        if (msg.senderId !== user?.id) {
          socket.emit('receipt:read', { conversationId: msg.conversationId });
        }
      }
      void loadConversations();
    };

    const onMessageUpdated = (msg: MessageItem) => {
      if (msg.conversationId === activeConvId) {
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
      }
      void loadConversations();
    };

    const onTypingUpdate = (data: {
      conversationId: string;
      userId: string;
      fullName?: string;
      isTyping: boolean;
    }) => {
      if (data.conversationId !== activeConvId || data.userId === user?.id) return;
      setTypingUsers((prev) => {
        const next = { ...prev };
        if (data.isTyping) {
          next[data.userId] = data.fullName || 'Someone';
        } else {
          delete next[data.userId];
        }
        return next;
      });
    };

    const onReceiptRead = (data: { conversationId: string; messageIds: string[] }) => {
      if (data.conversationId !== activeConvId) return;
      const idSet = new Set(data.messageIds);
      setMessages((prev) =>
        prev.map((m) => (idSet.has(m.id) ? { ...m, deliveryState: 'READ' } : m))
      );
    };

    const onReceiptDelivered = (data: { conversationId: string; messageId: string }) => {
      if (data.conversationId !== activeConvId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === data.messageId && m.deliveryState === 'SENT'
            ? { ...m, deliveryState: 'DELIVERED' }
            : m
        )
      );
    };

    const onPresence = (data: { userId: string; isOnline: boolean; lastSeenAt: string }) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.peer && c.peer.id === data.userId
            ? { ...c, peer: { ...c.peer, isOnline: data.isOnline, lastSeenAt: data.lastSeenAt } }
            : c
        )
      );
    };

    const onConvCreated = () => {
      void loadConversations();
    };

    socket.on('message:new', onMessageNew);
    socket.on('message:updated', onMessageUpdated);
    socket.on('typing:update', onTypingUpdate);
    socket.on('receipt:read', onReceiptRead);
    socket.on('receipt:delivered', onReceiptDelivered);
    socket.on('presence:update', onPresence);
    socket.on('conversation:created', onConvCreated);

    return () => {
      socket.off('message:new', onMessageNew);
      socket.off('message:updated', onMessageUpdated);
      socket.off('typing:update', onTypingUpdate);
      socket.off('receipt:read', onReceiptRead);
      socket.off('receipt:delivered', onReceiptDelivered);
      socket.off('presence:update', onPresence);
      socket.off('conversation:created', onConvCreated);
    };
  }, [socket, activeConvId, user?.id, loadConversations]);

  const handleLoadEarlier = async () => {
    if (!activeConvId || !nextCursor) return;
    try {
      const page = await ChatApi.getMessages(activeConvId, nextCursor, 40);
      setMessages((prev) => [...page.messages, ...prev]);
      setHasMore(page.hasMore);
      setNextCursor(page.nextCursor);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load earlier messages.');
    }
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (!activeConvId || !socket) return;
    socket.emit('typing:start', { conversationId: activeConvId });
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      socket.emit('typing:stop', { conversationId: activeConvId });
    }, 1800);
  };

  const handleSendText = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeConvId) return;
    const text = draft.trim();
    if (!text) return;

    setSending(true);
    setError(null);
    try {
      if (editingMessage) {
        const res = await ChatApi.editMessage(editingMessage.id, text);
        setMessages((prev) =>
          prev.map((m) => (m.id === res.message.id ? res.message : m))
        );
        setEditingMessage(null);
      } else {
        const res = await ChatApi.sendMessage({
          conversationId: activeConvId,
          type: 'TEXT',
          body: text,
          replyToMessageId: replyingTo?.id ?? null,
        });
        setMessages((prev) =>
          prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
        );
        setReplyingTo(null);
        window.setTimeout(() => {
          messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }, 40);
      }
      setDraft('');
      setShowEmojiPicker(false);
      socket?.emit('typing:stop', { conversationId: activeConvId });
      void loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeConvId) return;

    setUploadingFile(true);
    setError(null);
    try {
      const uploadRes = await MediaApi.upload(file);
      const msgRes = await ChatApi.sendMessage({
        conversationId: activeConvId,
        type: uploadRes.media.messageType,
        body: draft.trim() || uploadRes.media.originalName,
        mediaFileId: uploadRes.media.id,
        replyToMessageId: replyingTo?.id ?? null,
      });
      setMessages((prev) =>
        prev.some((m) => m.id === msgRes.message.id) ? prev : [...prev, msgRes.message]
      );
      setDraft('');
      setReplyingTo(null);
      window.setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 40);
      void loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleDeleteMsg = async (msg: MessageItem, scope: 'me' | 'everyone') => {
    setSelectedMsgActions(null);
    try {
      const res = await ChatApi.deleteMessage(msg.id, scope);
      if (scope === 'me') {
        setMessages((prev) => prev.filter((m) => m.id !== msg.id));
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? res.message : m))
        );
      }
      void loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete message.');
    }
  };

  const handleReact = async (msgId: string, emoji: string) => {
    setSelectedMsgActions(null);
    try {
      const res = await ChatApi.toggleReaction(msgId, emoji);
      setMessages((prev) => prev.map((m) => (m.id === msgId ? res.message : m)));
    } catch {
      // Ignore transient failure
    }
  };

  const handleForwardSubmit = async () => {
    if (!forwardingMsg || forwardTargets.length === 0) return;
    try {
      await ChatApi.forwardMessage(forwardingMsg.id, forwardTargets);
      onNotify('Message forwarded', `Sent to ${forwardTargets.length} conversation(s).`);
      setForwardingMsg(null);
      setForwardTargets([]);
      void loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to forward message.');
    }
  };

  const handleOpenDirect = async (friend: UserProfile) => {
    try {
      const res = await ChatApi.openDirect(friend.id);
      setShowNewChatModal(false);
      await loadConversations();
      setActiveConvId(res.conversation.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start conversation.');
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim() || newGroupMembers.length === 0) return;
    setCreatingGroup(true);
    try {
      const res = await GroupApi.create({
        name: newGroupName.trim(),
        description: newGroupDesc.trim(),
        memberIds: newGroupMembers,
      });
      setShowNewGroupModal(false);
      setNewGroupName('');
      setNewGroupDesc('');
      setNewGroupMembers([]);
      await loadConversations();
      setActiveConvId(res.conversation.id);
      onNotify('Group created', `${res.conversation.group?.name || 'New group'} is ready.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create group.');
    } finally {
      setCreatingGroup(false);
    }
  };

  const openGroupInfo = async () => {
    if (!activeConv?.group) return;
    try {
      const details = await GroupApi.getDetails(activeConv.group.id);
      setGroupDetails(details);
      setEditGroupName(details.group.name);
      setEditGroupDesc(details.group.description);
      setShowGroupDrawer(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load group info.');
    }
  };

  const handleSaveGroupInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupDetails) return;
    try {
      const updated = await GroupApi.update(groupDetails.group.id, {
        name: editGroupName.trim(),
        description: editGroupDesc.trim(),
      });
      setGroupDetails(updated);
      await loadConversations();
      onNotify('Group updated', 'Group details saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update group.');
    }
  };

  const handleToggleGroupPerm = async (
    field: 'onlyAdminsCanPost' | 'onlyAdminsCanEdit' | 'onlyAdminsCanInvite',
    value: boolean
  ) => {
    if (!groupDetails) return;
    try {
      const updated = await GroupApi.update(groupDetails.group.id, { [field]: value });
      setGroupDetails(updated);
      await loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Permission update failed.');
    }
  };

  const handleAddGroupMember = async (memberId: string) => {
    if (!groupDetails) return;
    try {
      const updated = await GroupApi.addMembers(groupDetails.group.id, [memberId]);
      setGroupDetails(updated);
      await loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add member.');
    }
  };

  const handleToggleRole = async (memberId: string, currentRole: 'OWNER' | 'ADMIN' | 'MEMBER') => {
    if (!groupDetails || currentRole === 'OWNER') return;
    try {
      const nextRole = currentRole === 'ADMIN' ? 'MEMBER' : 'ADMIN';
      const updated = await GroupApi.updateRole(groupDetails.group.id, memberId, nextRole);
      setGroupDetails(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Role update failed.');
    }
  };

  const handleRemoveGroupMember = async (memberId: string) => {
    if (!groupDetails) return;
    try {
      await GroupApi.removeMember(groupDetails.group.id, memberId);
      const updated = await GroupApi.getDetails(groupDetails.group.id);
      setGroupDetails(updated);
      await loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove member.');
    }
  };

  const handleLeaveGroup = async () => {
    if (!groupDetails) return;
    try {
      await GroupApi.leave(groupDetails.group.id);
      setShowGroupDrawer(false);
      setGroupDetails(null);
      setActiveConvId(null);
      await loadConversations();
      onNotify('Left group', 'You have left the group conversation.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not leave group.');
    }
  };

  const filteredConversations = conversations.filter((c) => {
    if (filter === 'unread' && c.unreadCount === 0) return false;
    if (filter === 'groups' && c.type !== 'GROUP') return false;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    const title = (c.type === 'GROUP' ? c.group?.name : c.peer?.fullName) || '';
    const sub = c.peer?.chatId || c.lastMessage?.body || '';
    return title.toLowerCase().includes(q) || sub.toLowerCase().includes(q);
  });

  const typingList = Object.values(typingUsers);

  return (
    <div className="h-full flex bg-white dark:bg-[#111B21] overflow-hidden">
      {/* LEFT PANE: CONVERSATIONS LIST */}
      <div
        className={`${
          activeConvId ? 'hidden lg:flex' : 'flex'
        } w-full lg:w-[360px] xl:w-[390px] shrink-0 flex-col border-r border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#111B21]`}
      >
        {/* Top bar */}
        <div className="px-4 pt-4 pb-3 space-y-3 border-b border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Chats
            </h1>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowNewGroupModal(true)}
                title="Create Group"
                aria-label="Create Group"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Users className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setShowNewChatModal(true)}
                title="New Chat"
                aria-label="New Chat"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#0A7E5A] hover:bg-[#086A4B] text-white transition-colors"
              >
                <MessageSquarePlus className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search chats..."
              className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-xl bg-slate-100 dark:bg-[#19262E] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#19262E] rounded-xl">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'unread', label: 'Unread' },
                { id: 'groups', label: 'Groups' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`flex-1 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  filter === f.id
                    ? 'bg-white dark:bg-[#22323C] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Conversation rows */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
          {loadingConvs ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Loading conversations...
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No conversations match this filter yet.
              </p>
              <button
                type="button"
                onClick={() => setShowNewChatModal(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0A7E5A] text-white text-xs font-semibold"
              >
                Start a Conversation
              </button>
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const title =
                conv.type === 'GROUP'
                  ? conv.group?.name || 'Group'
                  : conv.peer?.fullName || 'Conversation';
              const avatarUrl =
                conv.type === 'GROUP' ? conv.group?.avatarUrl : conv.peer?.avatarUrl;
              const isSelected = conv.id === activeConvId;

              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setActiveConvId(conv.id)}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left transition-colors ${
                    isSelected
                      ? 'bg-emerald-50/80 dark:bg-[#192A24]'
                      : 'hover:bg-slate-50 dark:hover:bg-[#17232B]'
                  }`}
                >
                  <Avatar
                    name={title}
                    src={avatarUrl}
                    accentColor={conv.group?.accentColor}
                    isOnline={conv.type === 'DIRECT' && Boolean(conv.peer?.isOnline)}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {title}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                        {formatTime(conv.lastMessage?.createdAt || conv.updatedAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {conv.lastMessage
                          ? conv.type === 'GROUP'
                            ? `${conv.lastMessage.senderName.split(' ')[0]}: ${conv.lastMessage.body}`
                            : conv.lastMessage.body
                          : conv.type === 'GROUP'
                            ? `${conv.group?.memberCount || 0} members`
                            : 'Start messaging'}
                      </p>
                      {conv.unreadCount > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#0A7E5A] text-white text-[11px] font-mono font-semibold flex items-center justify-center shrink-0">
                          {conv.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* RIGHT PANE: ACTIVE CONVERSATION THREAD */}
      <div
        className={`${
          activeConvId ? 'flex' : 'hidden lg:flex'
        } flex-1 flex-col min-w-0 relative`}
      >
        {!activeConv ? (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center chat-wallpaper">
            <div className="max-w-sm bg-white/95 dark:bg-[#111B21]/95 backdrop-blur-xs rounded-3xl border border-slate-200/80 dark:border-slate-800 p-8 space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-[#0A7E5A] dark:text-emerald-400 flex items-center justify-center">
                <MessageSquarePlus className="w-7 h-7" />
              </div>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Select a conversation
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Choose a chat from the sidebar or start a new private message or group
                conversation.
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <header className="px-3 sm:px-5 h-16 bg-white dark:bg-[#111B21] border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveConvId(null)}
                  aria-label="Back to chats"
                  className="lg:hidden min-w-[44px] min-h-[44px] -ml-1 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <Avatar
                  name={
                    activeConv.type === 'GROUP'
                      ? activeConv.group?.name || 'Group'
                      : activeConv.peer?.fullName || 'Contact'
                  }
                  src={
                    activeConv.type === 'GROUP'
                      ? activeConv.group?.avatarUrl
                      : activeConv.peer?.avatarUrl
                  }
                  accentColor={activeConv.group?.accentColor}
                  isOnline={activeConv.type === 'DIRECT' && Boolean(activeConv.peer?.isOnline)}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                    {activeConv.type === 'GROUP'
                      ? activeConv.group?.name
                      : activeConv.peer?.fullName}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {typingList.length > 0 ? (
                      <span className="text-[#0A7E5A] dark:text-emerald-400 font-medium">
                        {typingList.join(', ')} typing...
                      </span>
                    ) : activeConv.type === 'GROUP' ? (
                      `${activeConv.group?.memberCount || 0} members`
                    ) : activeConv.peer?.isOnline ? (
                      'Online'
                    ) : activeConv.peer?.lastSeenAt ? (
                      `Last seen ${formatTime(activeConv.peer.lastSeenAt)}`
                    ) : (
                      `@${activeConv.peer?.chatId || ''}`
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {activeConv.type === 'DIRECT' && activeConv.peer && (
                  <>
                    <button
                      type="button"
                      onClick={() => onStartCall(activeConv.peer!, 'AUDIO')}
                      aria-label="Audio call"
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Phone className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartCall(activeConv.peer!, 'VIDEO')}
                      aria-label="Video call"
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Video className="w-5 h-5" />
                    </button>
                  </>
                )}
                {activeConv.type === 'GROUP' && (
                  <button
                    type="button"
                    onClick={openGroupInfo}
                    aria-label="Group info and members"
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Info className="w-5 h-5" />
                  </button>
                )}
              </div>
            </header>

            {error && (
              <div className="px-4 py-2 bg-red-50 dark:bg-red-950/50 border-b border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-center justify-between">
                <span>{error}</span>
                <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Messages Feed */}
            <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-2.5 chat-wallpaper">
              {hasMore && (
                <div className="text-center pb-2">
                  <button
                    type="button"
                    onClick={handleLoadEarlier}
                    className="px-4 py-1.5 rounded-xl bg-white/90 dark:bg-[#19262E]/90 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Load earlier messages
                  </button>
                </div>
              )}

              {loadingMsgs ? (
                <div className="py-12 text-center text-sm text-slate-500">Loading messages...</div>
              ) : messages.length === 0 ? (
                <div className="py-12 text-center">
                  <span className="inline-block px-4 py-2 rounded-xl bg-white/90 dark:bg-[#19262E]/90 text-xs text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-800">
                    No messages yet. Say hello to start the conversation.
                  </span>
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.senderId === user?.id;
                  const mediaSrc = getAuthenticatedMediaUrl(msg.mediaFile?.url);
                  const menuOpen = selectedMsgActions === msg.id;

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`group relative max-w-[85%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 shadow-xs ${
                          isMine
                            ? 'bg-[#D9F3E6] dark:bg-[#0B4F3B] text-slate-900 dark:text-slate-50 rounded-br-md'
                            : 'bg-white dark:bg-[#1A262D] text-slate-900 dark:text-slate-100 rounded-bl-md border border-slate-200/60 dark:border-slate-800'
                        }`}
                      >
                        {/* Sender Name in Groups */}
                        {!isMine && activeConv.type === 'GROUP' && (
                          <div className="text-[11px] font-semibold text-[#0A7E5A] dark:text-emerald-400 mb-0.5">
                            {msg.senderName}
                          </div>
                        )}

                        {msg.forwardedFromId && !msg.deletedForEveryone && (
                          <div className="text-[11px] italic text-slate-500 dark:text-slate-400 mb-1 flex items-center gap-1">
                            <Forward className="w-3 h-3" />
                            <span>Forwarded</span>
                          </div>
                        )}

                        {/* Quoted Reply */}
                        {msg.replyTo && !msg.deletedForEveryone && (
                          <div className="mb-1.5 px-2.5 py-1.5 rounded-lg bg-black/5 dark:bg-black/25 text-xs">
                            <div className="font-semibold text-[#0A7E5A] dark:text-emerald-300 truncate">
                              {msg.replyTo.senderName}
                            </div>
                            <div className="text-slate-600 dark:text-slate-300 truncate">
                              {msg.replyTo.body}
                            </div>
                          </div>
                        )}

                        {/* Deleted placeholder OR Content */}
                        {msg.deletedForEveryone ? (
                          <p className="text-sm italic text-slate-500 dark:text-slate-400">
                            This message was deleted
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {msg.mediaFile && mediaSrc && (
                              <div>
                                {msg.type === 'IMAGE' ? (
                                  <button
                                    type="button"
                                    onClick={() => setLightboxUrl(mediaSrc)}
                                    className="block rounded-xl overflow-hidden max-w-xs"
                                  >
                                    <img
                                      src={mediaSrc}
                                      alt={msg.mediaFile.originalName}
                                      referrerPolicy="no-referrer"
                                      className="max-h-64 w-auto object-cover rounded-xl"
                                    />
                                  </button>
                                ) : msg.type === 'VIDEO' ? (
                                  <video
                                    src={mediaSrc}
                                    controls
                                    className="max-h-64 rounded-xl max-w-full"
                                  />
                                ) : msg.type === 'AUDIO' || msg.type === 'VOICE' ? (
                                  <audio src={mediaSrc} controls className="max-w-full" />
                                ) : (
                                  <a
                                    href={mediaSrc}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    download={msg.mediaFile.originalName}
                                    className="flex items-center gap-2.5 p-2.5 rounded-xl bg-black/5 dark:bg-black/25 hover:bg-black/10 transition-colors"
                                  >
                                    <FileText className="w-5 h-5 text-[#0A7E5A] dark:text-emerald-400 shrink-0" />
                                    <div className="min-w-0 flex-1">
                                      <div className="text-xs font-semibold truncate">
                                        {msg.mediaFile.originalName}
                                      </div>
                                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                        {formatBytes(msg.mediaFile.sizeBytes)}
                                      </div>
                                    </div>
                                    <Download className="w-4 h-4 shrink-0 text-slate-500" />
                                  </a>
                                )}
                              </div>
                            )}

                            {msg.body && (
                              <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                                {msg.body}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Timestamp + Delivery Ticks + Action Trigger */}
                        <div className="mt-1 flex items-center justify-end gap-1.5 text-[11px] text-slate-500 dark:text-slate-300/80 font-mono tabular-nums">
                          {msg.isEdited && !msg.deletedForEveryone && <span>edited ·</span>}
                          <span>{formatTime(msg.createdAt)}</span>
                          {isMine && !msg.deletedForEveryone && (
                            <span title={msg.deliveryState}>
                              {msg.deliveryState === 'READ' ? (
                                <CheckCheck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                              ) : msg.deliveryState === 'DELIVERED' ? (
                                <CheckCheck className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300" />
                              ) : (
                                <Check className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300" />
                              )}
                            </span>
                          )}
                          {!msg.deletedForEveryone && (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedMsgActions(menuOpen ? null : msg.id)
                              }
                              aria-label="Message actions"
                              className="ml-1 px-1.5 py-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 text-xs font-sans"
                            >
                              ···
                            </button>
                          )}
                        </div>

                        {/* Reactions strip */}
                        {msg.reactions.length > 0 && !msg.deletedForEveryone && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {msg.reactions.map((r) => (
                              <button
                                key={r.emoji}
                                type="button"
                                onClick={() => handleReact(msg.id, r.emoji)}
                                className="px-2 py-0.5 rounded-lg bg-white/90 dark:bg-[#111B21]/90 border border-slate-200 dark:border-slate-700 text-xs flex items-center gap-1"
                              >
                                <span>{r.emoji}</span>
                                <span className="font-mono text-[10px] text-slate-600 dark:text-slate-300">
                                  {r.userIds.length}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Contextual Actions Menu */}
                        {menuOpen && !msg.deletedForEveryone && (
                          <div
                            className={`absolute z-20 top-full mt-1 ${
                              isMine ? 'right-0' : 'left-0'
                            } w-52 bg-white dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-lg p-1.5 space-y-1`}
                          >
                            <div className="flex items-center justify-between px-1.5 py-1 border-b border-slate-100 dark:border-slate-800">
                              {REACTION_EMOJIS.map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() => handleReact(msg.id, em)}
                                  className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-sm"
                                >
                                  {em}
                                </button>
                              ))}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setReplyingTo(msg);
                                setEditingMessage(null);
                                setSelectedMsgActions(null);
                              }}
                              className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-2"
                            >
                              <CornerUpLeft className="w-3.5 h-3.5" />
                              <span>Reply</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setForwardingMsg(msg);
                                setForwardTargets([]);
                                setSelectedMsgActions(null);
                              }}
                              className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-2"
                            >
                              <Forward className="w-3.5 h-3.5" />
                              <span>Forward</span>
                            </button>
                            {isMine && msg.type === 'TEXT' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMessage(msg);
                                  setReplyingTo(null);
                                  setDraft(msg.body);
                                  setSelectedMsgActions(null);
                                }}
                                className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-2"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Edit Message</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteMsg(msg, 'me')}
                              className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-2"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete for me</span>
                            </button>
                            {isMine && (
                              <button
                                type="button"
                                onClick={() => handleDeleteMsg(msg, 'everyone')}
                                className="w-full px-3 py-2 text-left text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-xl flex items-center gap-2"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete for everyone</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Reply / Edit Banner */}
            {(replyingTo || editingMessage) && (
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#17232B] border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="min-w-0 text-xs">
                  <div className="font-semibold text-[#0A7E5A] dark:text-emerald-400">
                    {editingMessage
                      ? 'Editing message'
                      : `Replying to ${replyingTo?.senderName}`}
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 truncate">
                    {editingMessage?.body || replyingTo?.body || `[${replyingTo?.type}]`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReplyingTo(null);
                    setEditingMessage(null);
                    setDraft('');
                  }}
                  aria-label="Cancel reply or edit"
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Emoji Picker */}
            {showEmojiPicker && (
              <div className="px-4 py-3 bg-white dark:bg-[#19262E] border-t border-slate-200 dark:border-slate-800 grid grid-cols-8 sm:grid-cols-12 gap-1.5">
                {QUICK_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setDraft((prev) => `${prev}${em}`)}
                    className="h-9 flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-lg"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {/* Composer */}
            <form
              onSubmit={handleSendText}
              className="px-3 sm:px-4 py-2.5 bg-white dark:bg-[#111B21] border-t border-slate-200/80 dark:border-slate-800 flex items-center gap-1.5 shrink-0"
            >
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*,video/*"
                onChange={handleFileUpload}
                className="hidden"
              />
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,audio/*"
                onChange={handleFileUpload}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => setShowEmojiPicker((v) => !v)}
                aria-label="Toggle emoji picker"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Smile className="w-5 h-5" />
              </button>
              <button
                type="button"
                disabled={uploadingFile}
                onClick={() => imageInputRef.current?.click()}
                aria-label="Upload photo or video"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ImageIcon className="w-5 h-5" />
              </button>
              <button
                type="button"
                disabled={uploadingFile}
                onClick={() => fileInputRef.current?.click()}
                aria-label="Attach document or audio"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Paperclip className="w-5 h-5" />
              </button>

              <input
                type="text"
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                placeholder={
                  uploadingFile
                    ? 'Uploading attachment...'
                    : editingMessage
                      ? 'Edit your message...'
                      : 'Write a message...'
                }
                className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#19262E] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />

              <button
                type="submit"
                disabled={sending || uploadingFile || !draft.trim()}
                aria-label="Send message"
                className="min-w-[44px] min-h-[44px] px-4 rounded-xl bg-[#0A7E5A] hover:bg-[#086A4B] disabled:opacity-50 text-white flex items-center justify-center transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </>
        )}
      </div>

      {/* IMAGE LIGHTBOX */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Close preview"
            className="absolute top-4 right-4 min-w-[44px] min-h-[44px] rounded-full bg-white/15 text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Full size attachment"
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[85vh] rounded-2xl object-contain"
          />
        </div>
      )}

      {/* NEW CHAT MODAL */}
      {showNewChatModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#131E25] rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Start New Chat
              </h3>
              <button
                type="button"
                onClick={() => setShowNewChatModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {friends.length === 0 ? (
                <p className="py-6 text-sm text-slate-500 text-center">
                  Add friends in the Friends tab first to start a direct chat.
                </p>
              ) : (
                friends.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => handleOpenDirect(f)}
                    className="w-full py-3 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl px-2"
                  >
                    <Avatar name={f.fullName} src={f.avatarUrl} size="sm" isOnline={f.isOnline} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {f.fullName}
                      </div>
                      <div className="text-xs font-mono text-slate-500">@{f.chatId}</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* CREATE GROUP MODAL */}
      {showNewGroupModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <form
            onSubmit={handleCreateGroup}
            className="w-full max-w-md bg-white dark:bg-[#131E25] rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 max-h-[85vh] flex flex-col"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Create Group
              </h3>
              <button
                type="button"
                onClick={() => setShowNewGroupModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <input
                type="text"
                required
                minLength={2}
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="Group name"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={newGroupDesc}
                onChange={(e) => setNewGroupDesc(e.target.value)}
                placeholder="Group description (optional)"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-1">
              <div className="text-xs font-semibold text-slate-500 mb-1.5">
                Select Friends ({newGroupMembers.length} selected)
              </div>
              {friends.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  Add friends first to include them in a group.
                </p>
              ) : (
                friends.map((f) => {
                  const checked = newGroupMembers.includes(f.id);
                  return (
                    <label
                      key={f.id}
                      className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setNewGroupMembers((prev) =>
                            checked ? prev.filter((id) => id !== f.id) : [...prev, f.id]
                          )
                        }
                        className="w-4 h-4 accent-[#0A7E5A]"
                      />
                      <Avatar name={f.fullName} src={f.avatarUrl} size="xs" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {f.fullName}
                        </div>
                        <div className="text-xs font-mono text-slate-500">@{f.chatId}</div>
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            <button
              type="submit"
              disabled={creatingGroup || !newGroupName.trim() || newGroupMembers.length === 0}
              className="w-full min-h-[44px] rounded-xl bg-[#0A7E5A] hover:bg-[#086A4B] disabled:opacity-50 text-white text-sm font-semibold"
            >
              {creatingGroup ? 'Creating...' : 'Create Group'}
            </button>
          </form>
        </div>
      )}

      {/* FORWARD MESSAGE MODAL */}
      {forwardingMsg && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#131E25] rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Forward Message
              </h3>
              <button
                type="button"
                onClick={() => setForwardingMsg(null)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-1">
              {conversations.map((c) => {
                const title =
                  c.type === 'GROUP' ? c.group?.name || 'Group' : c.peer?.fullName || 'Chat';
                const checked = forwardTargets.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setForwardTargets((prev) =>
                          checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                        )
                      }
                      className="w-4 h-4 accent-[#0A7E5A]"
                    />
                    <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {title}
                    </span>
                  </label>
                );
              })}
            </div>
            <button
              type="button"
              disabled={forwardTargets.length === 0}
              onClick={handleForwardSubmit}
              className="w-full min-h-[44px] rounded-xl bg-[#0A7E5A] disabled:opacity-50 text-white text-sm font-semibold"
            >
              Forward ({forwardTargets.length})
            </button>
          </div>
        </div>
      )}

      {/* GROUP INFO & ADMIN DRAWER */}
      {showGroupDrawer && groupDetails && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-md bg-white dark:bg-[#111B21] h-full overflow-y-auto p-6 space-y-6 border-l border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Group Info &amp; Members
              </h3>
              <button
                type="button"
                onClick={() => setShowGroupDrawer(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Edit Group Details */}
            <form onSubmit={handleSaveGroupInfo} className="space-y-3">
              <label className="block text-xs font-semibold text-slate-500">Group Name</label>
              <input
                type="text"
                value={editGroupName}
                onChange={(e) => setEditGroupName(e.target.value)}
                disabled={
                  groupDetails.group.onlyAdminsCanEdit && groupDetails.myRole === 'MEMBER'
                }
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              />
              <label className="block text-xs font-semibold text-slate-500">Description</label>
              <textarea
                rows={2}
                value={editGroupDesc}
                onChange={(e) => setEditGroupDesc(e.target.value)}
                disabled={
                  groupDetails.group.onlyAdminsCanEdit && groupDetails.myRole === 'MEMBER'
                }
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              />
              {(!groupDetails.group.onlyAdminsCanEdit || groupDetails.myRole !== 'MEMBER') && (
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0A7E5A] text-white text-xs font-semibold"
                >
                  Save Group Details
                </button>
              )}
            </form>

            {/* Admin Permissions */}
            {(groupDetails.myRole === 'OWNER' || groupDetails.myRole === 'ADMIN') && (
              <div className="space-y-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-500">Group Permissions</div>
                {(
                  [
                    ['onlyAdminsCanPost', 'Only admins can send messages'],
                    ['onlyAdminsCanEdit', 'Only admins can edit group info'],
                    ['onlyAdminsCanInvite', 'Only admins can add new members'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between gap-3 py-1.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={groupDetails.group[key]}
                      onChange={(e) => handleToggleGroupPerm(key, e.target.checked)}
                      className="w-4 h-4 accent-[#0A7E5A]"
                    />
                  </label>
                ))}
              </div>
            )}

            {/* Members list */}
            <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-500">
                Members ({groupDetails.members.length})
              </div>
              <div className="space-y-2">
                {groupDetails.members.map((m) => {
                  const isAdmin = groupDetails.myRole === 'OWNER' || groupDetails.myRole === 'ADMIN';
                  return (
                    <div
                      key={m.user.id}
                      className="flex items-center justify-between gap-2 py-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={m.user.fullName} src={m.user.avatarUrl} size="xs" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                            {m.user.fullName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            @{m.user.chatId} · {m.role.toLowerCase()}
                          </div>
                        </div>
                      </div>
                      {isAdmin && m.user.id !== user?.id && m.role !== 'OWNER' && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleRole(m.user.id, m.role)}
                            title={m.role === 'ADMIN' ? 'Demote to member' : 'Make admin'}
                            className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1"
                          >
                            <Shield className="w-3 h-3" />
                            <span>{m.role === 'ADMIN' ? 'Demote' : 'Admin'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveGroupMember(m.user.id)}
                            aria-label={`Remove ${m.user.fullName}`}
                            className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Add more friends to group */}
              {(!groupDetails.group.onlyAdminsCanInvite || groupDetails.myRole !== 'MEMBER') && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-semibold text-slate-500">Add Friends to Group</div>
                  {friends
                    .filter((f) => !groupDetails.members.some((m) => m.user.id === f.id))
                    .map((f) => (
                      <div key={f.id} className="flex items-center justify-between py-1">
                        <span className="text-sm text-slate-800 dark:text-slate-200 truncate">
                          {f.fullName} (@{f.chatId})
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAddGroupMember(f.id)}
                          className="min-h-[34px] px-3 rounded-lg bg-[#0A7E5A] text-white text-xs font-semibold flex items-center gap-1"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={handleLeaveGroup}
                className="w-full min-h-[44px] rounded-xl border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-sm font-semibold flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>Leave Group</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
