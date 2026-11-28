import { v4 as uuidv4 } from 'uuid';
import { dbStore } from '../models/store.ts';
import type { GroupMemberRole } from '../types/index.ts';
import { recordAuditLog } from '../utils/audit.ts';
import { Errors } from '../utils/errors.ts';
import { buildPublicUser } from './AuthService.ts';
import { ChatService } from './ChatService.ts';
import { UserService } from './UserService.ts';

class GroupServiceImpl {
  private getMembership(groupId: string, userId: string) {
    return dbStore.data.groupMembers.find(
      (gm) => gm.groupId === groupId && gm.userId === userId
    );
  }

  private isAdminRole(role?: GroupMemberRole): boolean {
    return role === 'OWNER' || role === 'ADMIN';
  }

  async createGroup(
    creatorId: string,
    input: {
      name: string;
      description?: string;
      avatarUrl?: string | null;
      accentColor?: string;
      memberIds: string[];
      onlyAdminsCanPost?: boolean;
      onlyAdminsCanEdit?: boolean;
      onlyAdminsCanInvite?: boolean;
    }
  ) {
    await dbStore.ensureInitialized();
    const now = new Date().toISOString();
    const uniqueMembers = Array.from(new Set([creatorId, ...input.memberIds])).filter((id) =>
      dbStore.data.users.some((u) => u.id === id)
    );

    if (uniqueMembers.length < 2) {
      throw Errors.badRequest('A group requires at least 2 valid members.');
    }

    const groupId = uuidv4();
    const group = {
      id: groupId,
      name: input.name.trim(),
      description: input.description?.trim() || '',
      avatarUrl: input.avatarUrl ?? null,
      accentColor: input.accentColor || '#0A7E5A',
      createdById: creatorId,
      onlyAdminsCanPost: input.onlyAdminsCanPost ?? false,
      onlyAdminsCanEdit: input.onlyAdminsCanEdit ?? true,
      onlyAdminsCanInvite: input.onlyAdminsCanInvite ?? false,
      createdAt: now,
      updatedAt: now,
    };

    const conv = {
      id: uuidv4(),
      type: 'GROUP' as const,
      directKey: null,
      groupId,
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now,
    };

    dbStore.data.groups.push(group);
    dbStore.data.conversations.push(conv);

    for (const memberId of uniqueMembers) {
      dbStore.data.groupMembers.push({
        id: uuidv4(),
        groupId,
        userId: memberId,
        role: memberId === creatorId ? 'OWNER' : 'MEMBER',
        joinedAt: now,
      });
      dbStore.data.conversationMembers.push({
        id: uuidv4(),
        conversationId: conv.id,
        userId: memberId,
        mutedUntil: null,
        lastReadAt: memberId === creatorId ? now : null,
        joinedAt: now,
      });
    }

    dbStore.save();
    recordAuditLog({
      userId: creatorId,
      action: 'GROUP_CREATED',
      details: { groupId, memberCount: uniqueMembers.length },
    });

    return {
      group,
      conversation: ChatService.enrichConversation(conv, creatorId),
    };
  }

  async getGroupDetails(groupId: string, viewerId: string) {
    await dbStore.ensureInitialized();
    const group = dbStore.data.groups.find((g) => g.id === groupId);
    if (!group) throw Errors.notFound('Group not found.');

    const myMembership = this.getMembership(groupId, viewerId);
    if (!myMembership) {
      throw Errors.forbidden('Only group members can view this group.');
    }

    const members = dbStore.data.groupMembers
      .filter((gm) => gm.groupId === groupId)
      .map((gm) => {
        const user = dbStore.data.users.find((u) => u.id === gm.userId);
        if (!user) return null;
        return {
          role: gm.role,
          joinedAt: gm.joinedAt,
          user: buildPublicUser(user, {
            includePrivate: user.id === viewerId,
            isFriend: UserService.isFriend(viewerId, user.id),
          }),
        };
      })
      .filter(Boolean);

    const conv = dbStore.data.conversations.find((c) => c.groupId === groupId);
    return {
      group,
      conversationId: conv?.id ?? null,
      myRole: myMembership.role,
      members,
    };
  }

  async updateGroup(
    groupId: string,
    actorId: string,
    updates: {
      name?: string;
      description?: string;
      avatarUrl?: string | null;
      onlyAdminsCanPost?: boolean;
      onlyAdminsCanEdit?: boolean;
      onlyAdminsCanInvite?: boolean;
    }
  ) {
    await dbStore.ensureInitialized();
    const group = dbStore.data.groups.find((g) => g.id === groupId);
    if (!group) throw Errors.notFound('Group not found.');

    const membership = this.getMembership(groupId, actorId);
    if (!membership) throw Errors.forbidden('Not a group member.');

    const changingPermissions =
      updates.onlyAdminsCanPost !== undefined ||
      updates.onlyAdminsCanEdit !== undefined ||
      updates.onlyAdminsCanInvite !== undefined;

    if ((group.onlyAdminsCanEdit || changingPermissions) && !this.isAdminRole(membership.role)) {
      throw Errors.forbidden('Only group administrators can update these settings.');
    }

    if (updates.name !== undefined) group.name = updates.name.trim();
    if (updates.description !== undefined) group.description = updates.description.trim();
    if (updates.avatarUrl !== undefined) group.avatarUrl = updates.avatarUrl;
    if (updates.onlyAdminsCanPost !== undefined) {
      group.onlyAdminsCanPost = updates.onlyAdminsCanPost;
    }
    if (updates.onlyAdminsCanEdit !== undefined) {
      group.onlyAdminsCanEdit = updates.onlyAdminsCanEdit;
    }
    if (updates.onlyAdminsCanInvite !== undefined) {
      group.onlyAdminsCanInvite = updates.onlyAdminsCanInvite;
    }
    group.updatedAt = new Date().toISOString();
    dbStore.save();

    return this.getGroupDetails(groupId, actorId);
  }

  async addMembers(groupId: string, actorId: string, memberIds: string[]) {
    await dbStore.ensureInitialized();
    const group = dbStore.data.groups.find((g) => g.id === groupId);
    const conv = dbStore.data.conversations.find((c) => c.groupId === groupId);
    if (!group || !conv) throw Errors.notFound('Group not found.');

    const membership = this.getMembership(groupId, actorId);
    if (!membership) throw Errors.forbidden('Not a group member.');
    if (group.onlyAdminsCanInvite && !this.isAdminRole(membership.role)) {
      throw Errors.forbidden('Only administrators can add members to this group.');
    }

    const now = new Date().toISOString();
    for (const userId of memberIds) {
      const exists = dbStore.data.users.some((u) => u.id === userId);
      if (!exists) continue;
      if (!this.getMembership(groupId, userId)) {
        dbStore.data.groupMembers.push({
          id: uuidv4(),
          groupId,
          userId,
          role: 'MEMBER',
          joinedAt: now,
        });
      }
      if (!ChatService.isMember(conv.id, userId)) {
        dbStore.data.conversationMembers.push({
          id: uuidv4(),
          conversationId: conv.id,
          userId,
          mutedUntil: null,
          lastReadAt: null,
          joinedAt: now,
        });
      }
    }

    group.updatedAt = now;
    dbStore.save();
    return this.getGroupDetails(groupId, actorId);
  }

  async removeMember(groupId: string, actorId: string, targetUserId: string) {
    await dbStore.ensureInitialized();
    const group = dbStore.data.groups.find((g) => g.id === groupId);
    const conv = dbStore.data.conversations.find((c) => c.groupId === groupId);
    if (!group || !conv) throw Errors.notFound('Group not found.');

    const actor = this.getMembership(groupId, actorId);
    const target = this.getMembership(groupId, targetUserId);
    if (!actor || !target) throw Errors.notFound('Membership not found.');

    if (actorId !== targetUserId) {
      if (!this.isAdminRole(actor.role)) {
        throw Errors.forbidden('Only administrators can remove members.');
      }
      if (target.role === 'OWNER') {
        throw Errors.forbidden('Cannot remove the group owner.');
      }
    }

    dbStore.data.groupMembers = dbStore.data.groupMembers.filter(
      (gm) => !(gm.groupId === groupId && gm.userId === targetUserId)
    );
    dbStore.data.conversationMembers = dbStore.data.conversationMembers.filter(
      (cm) => !(cm.conversationId === conv.id && cm.userId === targetUserId)
    );

    // Ensure at least one admin remains if owner leaves
    const remaining = dbStore.data.groupMembers.filter((gm) => gm.groupId === groupId);
    if (remaining.length > 0 && !remaining.some((gm) => this.isAdminRole(gm.role))) {
      remaining[0].role = 'OWNER';
    }

    dbStore.save();
    recordAuditLog({
      userId: actorId,
      action: actorId === targetUserId ? 'GROUP_LEFT' : 'GROUP_MEMBER_REMOVED',
      details: { groupId, targetUserId },
    });
  }

  async updateMemberRole(
    groupId: string,
    actorId: string,
    targetUserId: string,
    role: 'ADMIN' | 'MEMBER'
  ) {
    await dbStore.ensureInitialized();
    const actor = this.getMembership(groupId, actorId);
    const target = this.getMembership(groupId, targetUserId);
    if (!actor || !this.isAdminRole(actor.role)) {
      throw Errors.forbidden('Only administrators can update member roles.');
    }
    if (!target) throw Errors.notFound('Member not found.');
    if (target.role === 'OWNER') {
      throw Errors.forbidden('Cannot modify the owner role.');
    }

    target.role = role;
    dbStore.save();
    recordAuditLog({
      userId: actorId,
      action: 'GROUP_ROLE_UPDATED',
      details: { groupId, targetUserId, role },
    });
    return this.getGroupDetails(groupId, actorId);
  }
}

export const GroupService = new GroupServiceImpl();
