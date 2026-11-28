import { v4 as uuidv4 } from 'uuid';
import { dbStore } from '../models/store.ts';
import type { ConversationRecord, PublicUserDTO } from '../types/index.ts';
import { Errors } from '../utils/errors.ts';
import { makeDirectKey } from '../utils/normalize.ts';
import { buildPublicUser } from './AuthService.ts';
import { UserService } from './UserService.ts';

export interface EnrichedConversationDTO {
  id: string;
  type: 'DIRECT' | 'GROUP';
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string | null;
  unreadCount: number;
  peer: PublicUserDTO | null;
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

class ChatServiceImpl {
  isMember(conversationId: string, userId: string): boolean {
    return dbStore.data.conversationMembers.some(
      (m) => m.conversationId === conversationId && m.userId === userId
    );
  }

  getParticipantIds(conversationId: string): string[] {
    return dbStore.data.conversationMembers
      .filter((m) => m.conversationId === conversationId)
      .map((m) => m.userId);
  }

  enrichConversation(conv: ConversationRecord, viewerId: string): EnrichedConversationDTO {
    const memberIds = this.getParticipantIds(conv.id);

    let peer: PublicUserDTO | null = null;
    let groupDto: EnrichedConversationDTO['group'] = null;

    if (conv.type === 'DIRECT') {
      const peerId = memberIds.find((id) => id !== viewerId);
      const peerUser = peerId ? dbStore.data.users.find((u) => u.id === peerId) : null;
      if (peerUser) {
        peer = buildPublicUser(peerUser, {
          isFriend: UserService.isFriend(viewerId, peerUser.id),
        });
      }
    } else if (conv.groupId) {
      const grp = dbStore.data.groups.find((g) => g.id === conv.groupId);
      if (grp) {
        const members = dbStore.data.groupMembers.filter((gm) => gm.groupId === grp.id);
        const me = members.find((gm) => gm.userId === viewerId);
        groupDto = {
          id: grp.id,
          name: grp.name,
          description: grp.description,
          avatarUrl: grp.avatarUrl,
          accentColor: grp.accentColor,
          onlyAdminsCanPost: grp.onlyAdminsCanPost,
          onlyAdminsCanEdit: grp.onlyAdminsCanEdit,
          onlyAdminsCanInvite: grp.onlyAdminsCanInvite,
          memberCount: members.length,
          myRole: me?.role || 'MEMBER',
        };
      }
    }

    const visibleMessages = dbStore.data.messages
      .filter(
        (m) => m.conversationId === conv.id && !m.deletedForUserIds.includes(viewerId)
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const last = visibleMessages[visibleMessages.length - 1] ?? null;
    const lastSender = last
      ? dbStore.data.users.find((u) => u.id === last.senderId)
      : null;

    const unreadCount = visibleMessages.filter((m) => {
      if (m.senderId === viewerId || m.deletedForEveryone) return false;
      const receipt = dbStore.data.messageReceipts.find(
        (r) => r.messageId === m.id && r.userId === viewerId
      );
      return !receipt || receipt.state !== 'READ';
    }).length;

    return {
      id: conv.id,
      type: conv.type,
      createdAt: conv.createdAt,
      updatedAt: conv.updatedAt,
      lastMessageAt: conv.lastMessageAt,
      unreadCount,
      peer,
      group: groupDto,
      lastMessage: last
        ? {
            id: last.id,
            senderId: last.senderId,
            senderName: lastSender?.fullName || 'Unknown',
            type: last.type,
            body: last.deletedForEveryone
              ? 'This message was deleted'
              : last.body || `[${last.type}]`,
            deletedForEveryone: last.deletedForEveryone,
            createdAt: last.createdAt,
          }
        : null,
    };
  }

  async getConversationsForUser(userId: string): Promise<EnrichedConversationDTO[]> {
    await dbStore.ensureInitialized();
    const myConvIds = new Set(
      dbStore.data.conversationMembers
        .filter((m) => m.userId === userId)
        .map((m) => m.conversationId)
    );

    return dbStore.data.conversations
      .filter((c) => myConvIds.has(c.id))
      .sort((a, b) => (b.lastMessageAt || b.updatedAt).localeCompare(a.lastMessageAt || a.updatedAt))
      .map((c) => this.enrichConversation(c, userId));
  }

  async getOrCreateDirectConversation(
    userId: string,
    peerUserId: string
  ): Promise<EnrichedConversationDTO> {
    await dbStore.ensureInitialized();
    if (userId === peerUserId) {
      throw Errors.badRequest('Cannot open a direct conversation with yourself.');
    }

    const peer = dbStore.data.users.find((u) => u.id === peerUserId);
    if (!peer) throw Errors.notFound('User not found.');
    if (UserService.isBlockedEitherWay(userId, peerUserId)) {
      throw Errors.forbidden('Cannot message a blocked user.');
    }

    const directKey = makeDirectKey(userId, peerUserId);
    let conv = dbStore.data.conversations.find((c) => c.directKey === directKey);

    if (!conv) {
      const now = new Date().toISOString();
      conv = {
        id: uuidv4(),
        type: 'DIRECT',
        directKey,
        groupId: null,
        lastMessageAt: null,
        createdAt: now,
        updatedAt: now,
      };
      dbStore.data.conversations.push(conv);
      dbStore.data.conversationMembers.push(
        {
          id: uuidv4(),
          conversationId: conv.id,
          userId,
          mutedUntil: null,
          lastReadAt: now,
          joinedAt: now,
        },
        {
          id: uuidv4(),
          conversationId: conv.id,
          userId: peerUserId,
          mutedUntil: null,
          lastReadAt: null,
          joinedAt: now,
        }
      );
      dbStore.save();
    }

    return this.enrichConversation(conv, userId);
  }
}

export const ChatService = new ChatServiceImpl();
