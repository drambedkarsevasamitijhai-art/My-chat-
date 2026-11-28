import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.ts';
import { dbStore } from '../models/store.ts';
import type { CallMediaType, CallStatus } from '../types/index.ts';
import { Errors } from '../utils/errors.ts';
import { buildPublicUser } from './AuthService.ts';
import { NotificationService } from './NotificationService.ts';
import { UserService } from './UserService.ts';

class CallServiceImpl {
  getIceServerConfig() {
    const iceServers: Array<{
      urls: string | string[];
      username?: string;
      credential?: string;
    }> = [];

    if (env.webrtc.stunUrls.length > 0) {
      iceServers.push({ urls: env.webrtc.stunUrls });
    }

    const turnConfigured = Boolean(
      env.webrtc.turnUrls.length > 0 &&
        env.webrtc.turnUsername &&
        env.webrtc.turnCredential
    );

    if (turnConfigured) {
      iceServers.push({
        urls: env.webrtc.turnUrls,
        username: env.webrtc.turnUsername,
        credential: env.webrtc.turnCredential,
      });
    }

    return {
      iceServers,
      turnConfigured,
      notice: turnConfigured
        ? 'STUN and TURN relay servers are configured for WebRTC calling.'
        : 'Only STUN is configured. Configure a TURN server (coturn in docker-compose.yml) for reliable calling across strict NAT/mobile networks.',
    };
  }

  async createCall(callerId: string, calleeId: string, mediaType: CallMediaType) {
    await dbStore.ensureInitialized();
    if (callerId === calleeId) {
      throw Errors.badRequest('You cannot call yourself.');
    }
    const callee = dbStore.data.users.find((u) => u.id === calleeId);
    const caller = dbStore.data.users.find((u) => u.id === callerId);
    if (!callee || !caller) throw Errors.notFound('User not found.');
    if (UserService.isBlockedEitherWay(callerId, calleeId)) {
      throw Errors.forbidden('Cannot call a blocked user.');
    }

    const call = {
      id: uuidv4(),
      callerId,
      calleeId,
      mediaType,
      status: 'RINGING' as CallStatus,
      startedAt: new Date().toISOString(),
      answeredAt: null,
      endedAt: null,
      durationSeconds: 0,
    };

    dbStore.data.calls.push(call);
    dbStore.save();

    await NotificationService.createAndDispatch({
      userId: calleeId,
      type: 'INCOMING_CALL',
      title: `Incoming ${mediaType.toLowerCase()} call`,
      body: `${caller.fullName} (@${caller.chatId}) is calling you.`,
      metadata: { callId: call.id, callerId, mediaType },
    });

    return call;
  }

  async updateCallStatus(
    callId: string,
    actorId: string,
    status: CallStatus,
    durationSeconds?: number
  ) {
    await dbStore.ensureInitialized();
    const call = dbStore.data.calls.find((c) => c.id === callId);
    if (!call) throw Errors.notFound('Call record not found.');
    if (call.callerId !== actorId && call.calleeId !== actorId) {
      throw Errors.forbidden('You are not a participant of this call.');
    }

    const now = new Date().toISOString();
    call.status = status;
    if (status === 'ONGOING' && !call.answeredAt) {
      call.answeredAt = now;
    }
    if (['COMPLETED', 'MISSED', 'REJECTED', 'FAILED'].includes(status)) {
      call.endedAt = now;
      if (durationSeconds !== undefined) {
        call.durationSeconds = durationSeconds;
      } else if (call.answeredAt) {
        call.durationSeconds = Math.max(
          0,
          Math.round((Date.now() - new Date(call.answeredAt).getTime()) / 1000)
        );
      }
    }

    dbStore.save();
    return call;
  }

  async getCallHistory(userId: string) {
    await dbStore.ensureInitialized();
    return dbStore.data.calls
      .filter((c) => c.callerId === userId || c.calleeId === userId)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, 100)
      .map((call) => {
        const isOutgoing = call.callerId === userId;
        const peerId = isOutgoing ? call.calleeId : call.callerId;
        const peer = dbStore.data.users.find((u) => u.id === peerId);
        return {
          ...call,
          direction:
            call.status === 'MISSED' && !isOutgoing
              ? 'MISSED'
              : isOutgoing
                ? 'OUTGOING'
                : 'INCOMING',
          peer: peer
            ? buildPublicUser(peer, { isFriend: UserService.isFriend(userId, peer.id) })
            : null,
        };
      });
  }

  async deleteCall(callId: string, userId: string): Promise<void> {
    await dbStore.ensureInitialized();
    const call = dbStore.data.calls.find((c) => c.id === callId);
    if (!call) return;
    if (call.callerId !== userId && call.calleeId !== userId) {
      throw Errors.forbidden('Not authorized to delete this call log.');
    }
    dbStore.data.calls = dbStore.data.calls.filter((c) => c.id !== callId);
    dbStore.save();
  }
}

export const CallService = new CallServiceImpl();
