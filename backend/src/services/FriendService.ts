import { v4 as uuidv4 } from 'uuid';
import { dbStore } from '../models/store.ts';
import type { PublicUserDTO } from '../types/index.ts';
import { recordAuditLog } from '../utils/audit.ts';
import { Errors } from '../utils/errors.ts';
import { normalizeChatId, normalizeMobile, orderUserPair } from '../utils/normalize.ts';
import { buildPublicUser } from './AuthService.ts';
import { NotificationService } from './NotificationService.ts';
import { UserService } from './UserService.ts';

export type RelationshipState =
  | 'FRIENDS'
  | 'OUTGOING_PENDING'
  | 'INCOMING_PENDING'
  | 'BLOCKED'
  | 'NONE';

class FriendServiceImpl {
  getRelationship(currentUserId: string, targetUserId: string): {
    state: RelationshipState;
    requestId?: string;
  } {
    if (UserService.isBlockedEitherWay(currentUserId, targetUserId)) {
      return { state: 'BLOCKED' };
    }
    if (UserService.isFriend(currentUserId, targetUserId)) {
      return { state: 'FRIENDS' };
    }

    const outgoing = dbStore.data.friendRequests.find(
      (r) =>
        r.senderId === currentUserId &&
        r.receiverId === targetUserId &&
        r.status === 'PENDING'
    );
    if (outgoing) return { state: 'OUTGOING_PENDING', requestId: outgoing.id };

    const incoming = dbStore.data.friendRequests.find(
      (r) =>
        r.senderId === targetUserId &&
        r.receiverId === currentUserId &&
        r.status === 'PENDING'
    );
    if (incoming) return { state: 'INCOMING_PENDING', requestId: incoming.id };

    return { state: 'NONE' };
  }

  async searchUsers(
    currentUserId: string,
    query: string,
    mode: 'all' | 'chatId' | 'mobile' = 'all'
  ): Promise<
    Array<{
      user: PublicUserDTO;
      relationship: RelationshipState;
      requestId?: string;
    }>
  > {
    await dbStore.ensureInitialized();
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];

    const cleanChat = normalizeChatId(cleanQuery);
    const cleanMobileDigits = normalizeMobile(cleanQuery).replace(/\D/g, '');
    const lowerRaw = cleanQuery.toLowerCase();

    const results = dbStore.data.users
      .filter((u) => {
        if (u.id === currentUserId) return false;
        if (UserService.isBlockedEitherWay(currentUserId, u.id)) return false;

        const settings = dbStore.data.userPrivateSettings.find((s) => s.userId === u.id);
        const allowMobile = settings?.mobileDiscoverable ?? true;

        const matchesChat = cleanChat.length > 0 && u.chatIdLower.includes(cleanChat);
        const userDigits = u.normalizedMobile.replace(/\D/g, '');
        const matchesMobile =
          allowMobile &&
          cleanMobileDigits.length >= 4 &&
          userDigits.includes(cleanMobileDigits);
        const matchesName = u.fullName.toLowerCase().includes(lowerRaw);

        if (mode === 'chatId') return matchesChat;
        if (mode === 'mobile') return matchesMobile;
        return matchesChat || matchesMobile || matchesName;
      })
      .sort((a, b) => {
        const aExact =
          a.chatIdLower === cleanChat ||
          (cleanMobileDigits.length >= 7 &&
            a.normalizedMobile.replace(/\D/g, '') === cleanMobileDigits);
        const bExact =
          b.chatIdLower === cleanChat ||
          (cleanMobileDigits.length >= 7 &&
            b.normalizedMobile.replace(/\D/g, '') === cleanMobileDigits);
        if (aExact && !bExact) return -1;
        if (!aExact && bExact) return 1;
        return a.fullName.localeCompare(b.fullName);
      })
      .slice(0, 25);

    return results.map((u) => {
      const rel = this.getRelationship(currentUserId, u.id);
      return {
        user: buildPublicUser(u, { isFriend: rel.state === 'FRIENDS' }),
        relationship: rel.state,
        requestId: rel.requestId,
      };
    });
  }

  async sendFriendRequest(senderId: string, receiverId: string, note?: string) {
    await dbStore.ensureInitialized();
    if (senderId === receiverId) {
      throw Errors.badRequest('You cannot send a friend request to yourself.');
    }

    const receiver = dbStore.data.users.find((u) => u.id === receiverId);
    const sender = dbStore.data.users.find((u) => u.id === senderId);
    if (!receiver || !sender) {
      throw Errors.notFound('User not found.');
    }

    if (UserService.isBlockedEitherWay(senderId, receiverId)) {
      throw Errors.forbidden('Cannot send a friend request to this user.');
    }

    if (UserService.isFriend(senderId, receiverId)) {
      throw Errors.conflict('You are already friends with this user.');
    }

    const existingOutgoing = dbStore.data.friendRequests.find(
      (r) => r.senderId === senderId && r.receiverId === receiverId && r.status === 'PENDING'
    );
    if (existingOutgoing) {
      throw Errors.conflict('Friend request already sent.');
    }

    // If the target already sent a pending request to sender, accept it cleanly
    const existingIncoming = dbStore.data.friendRequests.find(
      (r) => r.senderId === receiverId && r.receiverId === senderId && r.status === 'PENDING'
    );
    if (existingIncoming) {
      await this.acceptFriendRequest(existingIncoming.id, senderId);
      return existingIncoming;
    }

    const now = new Date().toISOString();
    // Reuse previous rejected/cancelled row if same pair exists to respect unique (senderId, receiverId)
    const previous = dbStore.data.friendRequests.find(
      (r) => r.senderId === senderId && r.receiverId === receiverId
    );
    let request;
    if (previous) {
      previous.status = 'PENDING';
      previous.note = note?.trim() || null;
      previous.updatedAt = now;
      request = previous;
    } else {
      request = {
        id: uuidv4(),
        senderId,
        receiverId,
        status: 'PENDING' as const,
        note: note?.trim() || null,
        createdAt: now,
        updatedAt: now,
      };
      dbStore.data.friendRequests.push(request);
    }

    dbStore.save();

    await NotificationService.createAndDispatch({
      userId: receiverId,
      type: 'FRIEND_REQUEST',
      title: 'New Friend Request',
      body: `${sender.fullName} (@${sender.chatId}) sent you a friend request.`,
      metadata: { requestId: request.id, senderId },
    });

    return request;
  }

  async acceptFriendRequest(requestId: string, currentUserId: string) {
    await dbStore.ensureInitialized();
    const request = dbStore.data.friendRequests.find((r) => r.id === requestId);
    if (!request || request.status !== 'PENDING') {
      throw Errors.notFound('Pending friend request not found.');
    }
    if (request.receiverId !== currentUserId) {
      throw Errors.forbidden('Only the recipient can accept this friend request.');
    }
    if (UserService.isBlockedEitherWay(request.senderId, request.receiverId)) {
      throw Errors.forbidden('Cannot accept request from a blocked user.');
    }

    request.status = 'ACCEPTED';
    request.updatedAt = new Date().toISOString();

    const [userAId, userBId] = orderUserPair(request.senderId, request.receiverId);
    if (!dbStore.data.friendships.some((f) => f.userAId === userAId && f.userBId === userBId)) {
      dbStore.data.friendships.push({
        id: uuidv4(),
        userAId,
        userBId,
        createdAt: new Date().toISOString(),
      });
    }

    dbStore.save();

    const accepter = dbStore.data.users.find((u) => u.id === currentUserId);
    if (accepter) {
      await NotificationService.createAndDispatch({
        userId: request.senderId,
        type: 'FRIEND_REQUEST_ACCEPTED',
        title: 'Friend Request Accepted',
        body: `${accepter.fullName} (@${accepter.chatId}) accepted your friend request.`,
        metadata: { userId: accepter.id },
      });
    }

    return request;
  }

  async rejectFriendRequest(requestId: string, currentUserId: string) {
    await dbStore.ensureInitialized();
    const request = dbStore.data.friendRequests.find((r) => r.id === requestId);
    if (!request || request.status !== 'PENDING') {
      throw Errors.notFound('Pending friend request not found.');
    }
    if (request.receiverId !== currentUserId && request.senderId !== currentUserId) {
      throw Errors.forbidden('You are not authorized to modify this request.');
    }

    request.status = request.senderId === currentUserId ? 'CANCELLED' : 'REJECTED';
    request.updatedAt = new Date().toISOString();
    dbStore.save();
    return request;
  }

  async getRequests(userId: string) {
    await dbStore.ensureInitialized();
    const incoming = dbStore.data.friendRequests
      .filter((r) => r.receiverId === userId && r.status === 'PENDING')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((request) => {
        const sender = dbStore.data.users.find((u) => u.id === request.senderId);
        return sender
          ? { request, user: buildPublicUser(sender, { isFriend: false }) }
          : null;
      })
      .filter(Boolean);

    const outgoing = dbStore.data.friendRequests
      .filter((r) => r.senderId === userId && r.status === 'PENDING')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((request) => {
        const receiver = dbStore.data.users.find((u) => u.id === request.receiverId);
        return receiver
          ? { request, user: buildPublicUser(receiver, { isFriend: false }) }
          : null;
      })
      .filter(Boolean);

    return { incoming, outgoing };
  }

  async getFriendsList(userId: string): Promise<PublicUserDTO[]> {
    await dbStore.ensureInitialized();
    const friendIds = dbStore.data.friendships
      .filter((f) => f.userAId === userId || f.userBId === userId)
      .map((f) => (f.userAId === userId ? f.userBId : f.userAId));

    const idSet = new Set(friendIds);
    return dbStore.data.users
      .filter((u) => idSet.has(u.id))
      .sort((a, b) => a.fullName.localeCompare(b.fullName))
      .map((u) => buildPublicUser(u, { isFriend: true }));
  }

  async removeFriend(userId: string, friendId: string): Promise<void> {
    await dbStore.ensureInitialized();
    const [a, b] = orderUserPair(userId, friendId);
    dbStore.data.friendships = dbStore.data.friendships.filter(
      (f) => !(f.userAId === a && f.userBId === b)
    );
    dbStore.save();
  }

  async blockUser(blockerId: string, blockedId: string): Promise<void> {
    await dbStore.ensureInitialized();
    if (blockerId === blockedId) {
      throw Errors.badRequest('You cannot block yourself.');
    }
    const target = dbStore.data.users.find((u) => u.id === blockedId);
    if (!target) throw Errors.notFound('User not found.');

    if (
      !dbStore.data.blockedUsers.some(
        (b) => b.blockerId === blockerId && b.blockedId === blockedId
      )
    ) {
      dbStore.data.blockedUsers.push({
        id: uuidv4(),
        blockerId,
        blockedId,
        createdAt: new Date().toISOString(),
      });
    }

    // Also remove friendship & cancel pending requests
    const [a, b] = orderUserPair(blockerId, blockedId);
    dbStore.data.friendships = dbStore.data.friendships.filter(
      (f) => !(f.userAId === a && f.userBId === b)
    );
    for (const r of dbStore.data.friendRequests) {
      if (
        r.status === 'PENDING' &&
        ((r.senderId === blockerId && r.receiverId === blockedId) ||
          (r.senderId === blockedId && r.receiverId === blockerId))
      ) {
        r.status = 'CANCELLED';
        r.updatedAt = new Date().toISOString();
      }
    }

    dbStore.save();
    recordAuditLog({
      userId: blockerId,
      action: 'USER_BLOCKED',
      details: { blockedId },
    });
  }

  async unblockUser(blockerId: string, blockedId: string): Promise<void> {
    await dbStore.ensureInitialized();
    dbStore.data.blockedUsers = dbStore.data.blockedUsers.filter(
      (b) => !(b.blockerId === blockerId && b.blockedId === blockedId)
    );
    dbStore.save();
    recordAuditLog({
      userId: blockerId,
      action: 'USER_UNBLOCKED',
      details: { blockedId },
    });
  }

  async getBlockedUsers(blockerId: string): Promise<PublicUserDTO[]> {
    await dbStore.ensureInitialized();
    const blockedIds = new Set(
      dbStore.data.blockedUsers
        .filter((b) => b.blockerId === blockerId)
        .map((b) => b.blockedId)
    );
    return dbStore.data.users
      .filter((u) => blockedIds.has(u.id))
      .map((u) => buildPublicUser(u, { isFriend: false }));
  }
}

export const FriendService = new FriendServiceImpl();
