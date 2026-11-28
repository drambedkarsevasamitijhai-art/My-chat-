import { v4 as uuidv4 } from 'uuid';
import { dbStore } from '../models/store.ts';
import type { MessageRecord, MessageType, ReceiptState } from '../types/index.ts';
import { Errors } from '../utils/errors.ts';
import { ChatService } from './ChatService.ts';
import { NotificationService } from './NotificationService.ts';
import { UserService } from './UserService.ts';

export interface EnrichedMessageDTO {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl: string | null;
  type: MessageType;
  body: string;
  encryptedPayload: string | null;
  mediaFile: {
    id: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    category: string;
    url: string;
  } | null;
  replyTo: {
    id: string;
    senderId: string;
    senderName: string;
    body: string;
    type: MessageType;
  } | null;
  forwardedFromId: string | null;
  isEdited: boolean;
  editedAt: string | null;
  deletedForEveryone: boolean;
  reactions: Array<{ emoji: string; userIds: string[] }>;
  deliveryState: ReceiptState;
  createdAt: string;
}

class MessageServiceImpl {
  enrichMessage(msg: MessageRecord): EnrichedMessageDTO {
    const sender = dbStore.data.users.find((u) => u.id === msg.senderId);
    const media = msg.mediaFileId
      ? dbStore.data.mediaFiles.find((f) => f.id === msg.mediaFileId)
      : null;

    let replyTo: EnrichedMessageDTO['replyTo'] = null;
    if (msg.replyToMessageId) {
      const parent = dbStore.data.messages.find((m) => m.id === msg.replyToMessageId);
      if (parent) {
        const parentSender = dbStore.data.users.find((u) => u.id === parent.senderId);
        replyTo = {
          id: parent.id,
          senderId: parent.senderId,
          senderName: parentSender?.fullName || 'Unknown',
          body: parent.deletedForEveryone
            ? 'This message was deleted'
            : parent.body || `[${parent.type}]`,
          type: parent.type,
        };
      }
    }

    const rawReactions = dbStore.data.messageReactions.filter((r) => r.messageId === msg.id);
    const reactionMap = new Map<string, string[]>();
    for (const r of rawReactions) {
      const arr = reactionMap.get(r.emoji) || [];
      arr.push(r.userId);
      reactionMap.set(r.emoji, arr);
    }

    const receipts = dbStore.data.messageReceipts.filter(
      (r) => r.messageId === msg.id && r.userId !== msg.senderId
    );
    let deliveryState: ReceiptState = 'SENT';
    if (receipts.length > 0 && receipts.every((r) => r.state === 'READ')) {
      deliveryState = 'READ';
    } else if (receipts.some((r) => r.state === 'DELIVERED' || r.state === 'READ')) {
      deliveryState = 'DELIVERED';
    }

    return {
      id: msg.id,
      conversationId: msg.conversationId,
      senderId: msg.senderId,
      senderName: sender?.fullName || 'Unknown',
      senderAvatarUrl: sender?.avatarUrl || null,
      type: msg.type,
      body: msg.deletedForEveryone ? '' : msg.body,
      encryptedPayload: msg.deletedForEveryone ? null : msg.encryptedPayload,
      mediaFile:
        media && !msg.deletedForEveryone
          ? {
              id: media.id,
              originalName: media.originalName,
              mimeType: media.mimeType,
              sizeBytes: media.sizeBytes,
              category: media.category,
              url: `/api/media/${media.id}`,
            }
          : null,
      replyTo: msg.deletedForEveryone ? null : replyTo,
      forwardedFromId: msg.forwardedFromId,
      isEdited: msg.isEdited,
      editedAt: msg.editedAt,
      deletedForEveryone: msg.deletedForEveryone,
      reactions: Array.from(reactionMap.entries()).map(([emoji, userIds]) => ({
        emoji,
        userIds,
      })),
      deliveryState,
      createdAt: msg.createdAt,
    };
  }

  async getMessages(
    conversationId: string,
    viewerId: string,
    options?: { before?: string; limit?: number }
  ) {
    await dbStore.ensureInitialized();
    if (!ChatService.isMember(conversationId, viewerId)) {
      throw Errors.forbidden('You do not have access to this conversation.');
    }

    const limit = Math.min(Math.max(options?.limit ?? 40, 1), 100);
    let list = dbStore.data.messages
      .filter(
        (m) => m.conversationId === conversationId && !m.deletedForUserIds.includes(viewerId)
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    if (options?.before) {
      const cursorIdx = list.findIndex((m) => m.id === options.before);
      if (cursorIdx >= 0) {
        list = list.slice(0, cursorIdx);
      }
    }

    const hasMore = list.length > limit;
    const page = list.slice(-limit);
    return {
      messages: page.map((m) => this.enrichMessage(m)),
      hasMore,
      nextCursor: page[0]?.id ?? null,
    };
  }

  async sendMessage(
    senderId: string,
    input: {
      conversationId: string;
      type?: MessageType;
      body: string;
      encryptedPayload?: string | null;
      mediaFileId?: string | null;
      replyToMessageId?: string | null;
      forwardedFromId?: string | null;
    }
  ): Promise<EnrichedMessageDTO> {
    await dbStore.ensureInitialized();
    const conv = dbStore.data.conversations.find((c) => c.id === input.conversationId);
    if (!conv) throw Errors.notFound('Conversation not found.');
    if (!ChatService.isMember(conv.id, senderId)) {
      throw Errors.forbidden('You are not a member of this conversation.');
    }

    // Check group posting permissions
    if (conv.type === 'GROUP' && conv.groupId) {
      const grp = dbStore.data.groups.find((g) => g.id === conv.groupId);
      const gm = dbStore.data.groupMembers.find(
        (m) => m.groupId === conv.groupId && m.userId === senderId
      );
      if (grp?.onlyAdminsCanPost && gm?.role === 'MEMBER') {
        throw Errors.forbidden('Only group administrators can send messages in this group.');
      }
    }

    // Check blocking in direct chats
    const participantIds = ChatService.getParticipantIds(conv.id);
    if (conv.type === 'DIRECT') {
      const peerId = participantIds.find((id) => id !== senderId);
      if (peerId && UserService.isBlockedEitherWay(senderId, peerId)) {
        throw Errors.forbidden('Messaging is blocked between these accounts.');
      }
    }

    const trimmed = input.body.trim();
    if (!trimmed && !input.mediaFileId && !input.encryptedPayload) {
      throw Errors.badRequest('Message body or media attachment is required.');
    }

    if (input.mediaFileId) {
      const media = dbStore.data.mediaFiles.find((f) => f.id === input.mediaFileId);
      if (!media) throw Errors.notFound('Referenced media file not found.');
      if (media.ownerId !== senderId) {
        throw Errors.forbidden('You can only attach media files you uploaded.');
      }
    }

    const now = new Date().toISOString();
    const message: MessageRecord = {
      id: uuidv4(),
      conversationId: conv.id,
      senderId,
      type: input.type || 'TEXT',
      body: trimmed,
      encryptedPayload: input.encryptedPayload ?? null,
      mediaFileId: input.mediaFileId ?? null,
      replyToMessageId: input.replyToMessageId ?? null,
      forwardedFromId: input.forwardedFromId ?? null,
      isEdited: false,
      editedAt: null,
      deletedForEveryone: false,
      deletedForUserIds: [],
      createdAt: now,
      updatedAt: now,
    };

    dbStore.data.messages.push(message);
    conv.lastMessageAt = now;
    conv.updatedAt = now;

    // Create initial SENT receipts for other members
    const recipients = participantIds.filter((id) => id !== senderId);
    for (const recipientId of recipients) {
      const recipientUser = dbStore.data.users.find((u) => u.id === recipientId);
      const isRecipientOnline = recipientUser?.isOnline ?? false;
      dbStore.data.messageReceipts.push({
        id: uuidv4(),
        messageId: message.id,
        userId: recipientId,
        state: isRecipientOnline ? 'DELIVERED' : 'SENT',
        deliveredAt: isRecipientOnline ? now : null,
        readAt: null,
        updatedAt: now,
      });
    }

    dbStore.save();

    const sender = dbStore.data.users.find((u) => u.id === senderId);
    const group = conv.groupId ? dbStore.data.groups.find((g) => g.id === conv.groupId) : null;
    for (const recipientId of recipients) {
      await NotificationService.createAndDispatch({
        userId: recipientId,
        type: conv.type === 'GROUP' ? 'GROUP_MESSAGE' : 'NEW_MESSAGE',
        title: group ? `${group.name}` : sender?.fullName || 'New message',
        body: group
          ? `${sender?.fullName || 'Member'}: ${trimmed || `[${message.type}]`}`
          : trimmed || `[${message.type}]`,
        metadata: { conversationId: conv.id, messageId: message.id },
      });
    }

    return this.enrichMessage(message);
  }

  async editMessage(messageId: string, userId: string, newBody: string) {
    await dbStore.ensureInitialized();
    const msg = dbStore.data.messages.find((m) => m.id === messageId);
    if (!msg) throw Errors.notFound('Message not found.');
    if (msg.senderId !== userId) {
      throw Errors.forbidden('You can only edit your own messages.');
    }
    if (msg.deletedForEveryone) {
      throw Errors.badRequest('Cannot edit a deleted message.');
    }

    const now = new Date().toISOString();
    msg.body = newBody.trim();
    msg.isEdited = true;
    msg.editedAt = now;
    msg.updatedAt = now;
    dbStore.save();
    return this.enrichMessage(msg);
  }

  async deleteMessage(messageId: string, userId: string, scope: 'me' | 'everyone') {
    await dbStore.ensureInitialized();
    const msg = dbStore.data.messages.find((m) => m.id === messageId);
    if (!msg) throw Errors.notFound('Message not found.');
    if (!ChatService.isMember(msg.conversationId, userId)) {
      throw Errors.forbidden('Access denied.');
    }

    if (scope === 'everyone') {
      if (msg.senderId !== userId) {
        throw Errors.forbidden('Only the sender can delete a message for everyone.');
      }
      msg.deletedForEveryone = true;
      msg.body = '';
      msg.encryptedPayload = null;
      msg.mediaFileId = null;
      msg.updatedAt = new Date().toISOString();
    } else {
      if (!msg.deletedForUserIds.includes(userId)) {
        msg.deletedForUserIds.push(userId);
      }
    }

    dbStore.save();
    return this.enrichMessage(msg);
  }

  async toggleReaction(messageId: string, userId: string, emoji: string) {
    await dbStore.ensureInitialized();
    const msg = dbStore.data.messages.find((m) => m.id === messageId);
    if (!msg) throw Errors.notFound('Message not found.');
    if (!ChatService.isMember(msg.conversationId, userId)) {
      throw Errors.forbidden('Access denied.');
    }

    const idx = dbStore.data.messageReactions.findIndex(
      (r) => r.messageId === messageId && r.userId === userId && r.emoji === emoji
    );
    if (idx >= 0) {
      dbStore.data.messageReactions.splice(idx, 1);
    } else {
      dbStore.data.messageReactions.push({
        id: uuidv4(),
        messageId,
        userId,
        emoji,
        createdAt: new Date().toISOString(),
      });
    }
    dbStore.save();
    return this.enrichMessage(msg);
  }

  async forwardMessage(
    messageId: string,
    userId: string,
    targetConversationIds: string[]
  ): Promise<EnrichedMessageDTO[]> {
    await dbStore.ensureInitialized();
    const source = dbStore.data.messages.find((m) => m.id === messageId);
    if (!source || source.deletedForEveryone) {
      throw Errors.notFound('Message cannot be forwarded.');
    }
    if (!ChatService.isMember(source.conversationId, userId)) {
      throw Errors.forbidden('Access denied to source conversation.');
    }

    const created: EnrichedMessageDTO[] = [];
    for (const targetConvId of targetConversationIds) {
      const dto = await this.sendMessage(userId, {
        conversationId: targetConvId,
        type: source.type,
        body: source.body,
        mediaFileId: source.mediaFileId,
        forwardedFromId: source.id,
      });
      created.push(dto);
    }
    return created;
  }

  async markConversationRead(conversationId: string, readerId: string): Promise<string[]> {
    await dbStore.ensureInitialized();
    if (!ChatService.isMember(conversationId, readerId)) {
      throw Errors.forbidden('Access denied.');
    }

    const settings = dbStore.data.userPrivateSettings.find((s) => s.userId === readerId);
    const sendReadReceipt = settings?.readReceiptsEnabled ?? true;

    const now = new Date().toISOString();
    const member = dbStore.data.conversationMembers.find(
      (m) => m.conversationId === conversationId && m.userId === readerId
    );
    if (member) member.lastReadAt = now;

    const convMessageIds = new Set(
      dbStore.data.messages
        .filter((m) => m.conversationId === conversationId && m.senderId !== readerId)
        .map((m) => m.id)
    );

    const updatedIds: string[] = [];
    for (const r of dbStore.data.messageReceipts) {
      if (convMessageIds.has(r.messageId) && r.userId === readerId && r.state !== 'READ') {
        r.state = sendReadReceipt ? 'READ' : 'DELIVERED';
        if (!r.deliveredAt) r.deliveredAt = now;
        if (sendReadReceipt) r.readAt = now;
        r.updatedAt = now;
        updatedIds.push(r.messageId);
      }
    }

    dbStore.save();
    return updatedIds;
  }

  async markUserMessagesDelivered(userId: string): Promise<Array<{ conversationId: string; messageId: string }>> {
    await dbStore.ensureInitialized();
    const now = new Date().toISOString();
    const updated: Array<{ conversationId: string; messageId: string }> = [];

    for (const r of dbStore.data.messageReceipts) {
      if (r.userId === userId && r.state === 'SENT') {
        r.state = 'DELIVERED';
        r.deliveredAt = now;
        r.updatedAt = now;
        const msg = dbStore.data.messages.find((m) => m.id === r.messageId);
        if (msg) {
          updated.push({ conversationId: msg.conversationId, messageId: msg.id });
        }
      }
    }

    if (updated.length > 0) dbStore.save();
    return updated;
  }
}

export const MessageService = new MessageServiceImpl();
