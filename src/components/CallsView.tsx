import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  PhoneOutgoing,
  Trash2,
  Video,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CallApi, FriendApi } from '../services/apiServices';
import type { CallLogItem, IceConfigResponse, UserProfile } from '../types/api';
import { Avatar } from './Avatar';

export interface ActiveCallSession {
  callId: string;
  peer: UserProfile;
  mediaType: 'AUDIO' | 'VIDEO';
  direction: 'OUTGOING' | 'INCOMING';
  status: 'RINGING' | 'ONGOING';
}

interface CallsViewProps {
  onInitiateCall: (peer: UserProfile, mediaType: 'AUDIO' | 'VIDEO') => void;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function CallsView({ onInitiateCall }: CallsViewProps) {
  const [calls, setCalls] = useState<CallLogItem[]>([]);
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [iceConfig, setIceConfig] = useState<IceConfigResponse | null>(null);
  const [filter, setFilter] = useState<'all' | 'missed'>('all');
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const [histRes, friendsRes, iceRes] = await Promise.all([
        CallApi.getHistory(),
        FriendApi.getList(),
        CallApi.getIceConfig(),
      ]);
      setCalls(histRes.calls);
      setFriends(friendsRes.friends);
      setIceConfig(iceRes);
    } catch {
      // Handle quietly
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleDelete = async (id: string) => {
    await CallApi.delete(id).catch(() => {});
    setCalls((prev) => prev.filter((c) => c.id !== id));
  };

  const visibleCalls = calls.filter((c) =>
    filter === 'missed' ? c.direction === 'MISSED' || c.status === 'MISSED' : true
  );

  return (
    <div className="h-full flex flex-col bg-[#F8FAF9] dark:bg-[#0D1418] overflow-hidden">
      <div className="px-4 sm:px-6 pt-5 pb-4 bg-white dark:bg-[#111B21] border-b border-slate-200/80 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Calls
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              WebRTC audio and video signaling over Socket.IO
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#19262E] rounded-xl">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`min-h-[36px] px-3.5 text-xs font-semibold rounded-lg ${
                filter === 'all'
                  ? 'bg-white dark:bg-[#22323C] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilter('missed')}
              className={`min-h-[36px] px-3.5 text-xs font-semibold rounded-lg ${
                filter === 'missed'
                  ? 'bg-white dark:bg-[#22323C] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Missed
            </button>
          </div>
        </div>

        {iceConfig && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {iceConfig.notice}
          </p>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-4xl mx-auto space-y-6">
          {/* Quick Call from Friends */}
          {friends.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-sm font-semibold text-slate-500 dark:text-slate-400">
                Start a Call
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {friends.map((f) => (
                  <div
                    key={f.id}
                    className="p-3.5 bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={f.fullName} src={f.avatarUrl} size="sm" isOnline={f.isOnline} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {f.fullName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 truncate">
                          @{f.chatId}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onInitiateCall(f, 'AUDIO')}
                        aria-label={`Audio call ${f.fullName}`}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#0A7E5A] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onInitiateCall(f, 'VIDEO')}
                        aria-label={`Video call ${f.fullName}`}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#0A7E5A] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Call History */}
          <section className="space-y-3">
            <h2 className="font-display text-sm font-semibold text-slate-500 dark:text-slate-400">
              Recent History ({visibleCalls.length})
            </h2>
            {loading ? (
              <div className="py-8 text-center text-sm text-slate-500">Loading call history...</div>
            ) : visibleCalls.length === 0 ? (
              <div className="p-8 bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
                No call records yet.
              </div>
            ) : (
              <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {visibleCalls.map((c) => {
                  const isMissed = c.direction === 'MISSED' || c.status === 'MISSED';
                  return (
                    <div
                      key={c.id}
                      className="p-4 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <Avatar
                          name={c.peer?.fullName || 'Contact'}
                          src={c.peer?.avatarUrl}
                          size="md"
                        />
                        <div className="min-w-0">
                          <div
                            className={`text-sm font-semibold truncate ${
                              isMissed
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {c.peer?.fullName || 'Unknown'}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 font-mono tabular-nums">
                            {isMissed ? (
                              <PhoneMissed className="w-3.5 h-3.5 text-red-500" />
                            ) : c.direction === 'OUTGOING' ? (
                              <PhoneOutgoing className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <PhoneIncoming className="w-3.5 h-3.5 text-sky-600" />
                            )}
                            <span>{c.mediaType === 'VIDEO' ? 'Video' : 'Audio'}</span>
                            <span>·</span>
                            <span>
                              {c.durationSeconds > 0
                                ? formatDuration(c.durationSeconds)
                                : c.status.toLowerCase()}
                            </span>
                            <span>·</span>
                            <span>{new Date(c.startedAt).toLocaleString()}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {c.peer && (
                          <button
                            type="button"
                            onClick={() => onInitiateCall(c.peer!, c.mediaType)}
                            aria-label="Redial"
                            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#0A7E5A] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                          >
                            {c.mediaType === 'VIDEO' ? (
                              <Video className="w-4 h-4" />
                            ) : (
                              <PhoneCall className="w-4 h-4" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(c.id)}
                          aria-label="Delete call record"
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

interface CallOverlayProps {
  session: ActiveCallSession;
  onAccept: () => void;
  onReject: () => void;
  onEnd: (durationSeconds: number) => void;
}

export function CallOverlay({
  session,
  onAccept,
  onReject,
  onEnd,
}: CallOverlayProps) {
  const { socket } = useAuth();
  const [elapsed, setElapsed] = useState(0);
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(session.mediaType === 'VIDEO');
  const [speakerOn, setSpeakerOn] = useState(true);
  const [webrtcNote, setWebrtcNote] = useState(
    'WebRTC signaling active via Socket.IO · Requires configured TURN relay for cross-NAT internet media'
  );
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (session.status !== 'ONGOING') return;
    const timer = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [session.status]);

  // Real RTCPeerConnection signaling hookup when call transitions to ONGOING
  useEffect(() => {
    if (session.status !== 'ONGOING' || !socket) return;
    let cancelled = false;

    const setupPeerConnection = async () => {
      try {
        const iceRes = await CallApi.getIceConfig();
        if (cancelled) return;
        setWebrtcNote(iceRes.notice);

        const pc = new RTCPeerConnection({ iceServers: iceRes.iceServers });
        pcRef.current = pc;

        pc.onicecandidate = (e) => {
          if (e.candidate) {
            socket.emit('webrtc:ice-candidate', {
              callId: session.callId,
              targetUserId: session.peer.id,
              candidate: e.candidate,
            });
          }
        };

        pc.ontrack = (e) => {
          if (remoteVideoRef.current && e.streams[0]) {
            remoteVideoRef.current.srcObject = e.streams[0];
          }
        };

        if (navigator.mediaDevices?.getUserMedia) {
          try {
            const media = await navigator.mediaDevices.getUserMedia({
              audio: true,
              video: session.mediaType === 'VIDEO',
            });
            streamRef.current = media;
            if (localVideoRef.current) localVideoRef.current.srcObject = media;
            media.getTracks().forEach((track) => pc.addTrack(track, media));
          } catch {
            // Camera/mic permission denied or unavailable; keep signaling controls responsive
          }
        }

        if (session.direction === 'OUTGOING') {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socket.emit('webrtc:offer', {
            callId: session.callId,
            targetUserId: session.peer.id,
            sdp: offer,
          });
        }
      } catch {
        // Keep call overlay safe even if WebRTC APIs are restricted in iframe
      }
    };

    const onOffer = async (data: { callId: string; sdp: RTCSessionDescriptionInit }) => {
      if (data.callId !== session.callId || !pcRef.current) return;
      await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.sdp));
      const answer = await pcRef.current.createAnswer();
      await pcRef.current.setLocalDescription(answer);
      socket.emit('webrtc:answer', {
        callId: session.callId,
        targetUserId: session.peer.id,
        sdp: answer,
      });
    };

    const onAnswer = async (data: { callId: string; sdp: RTCSessionDescriptionInit }) => {
      if (data.callId !== session.callId || !pcRef.current) return;
      await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.sdp));
    };

    const onIce = async (data: { callId: string; candidate: RTCIceCandidateInit }) => {
      if (data.callId !== session.callId || !pcRef.current) return;
      await pcRef.current.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
    };

    socket.on('webrtc:offer', onOffer);
    socket.on('webrtc:answer', onAnswer);
    socket.on('webrtc:ice-candidate', onIce);
    void setupPeerConnection();

    return () => {
      cancelled = true;
      socket.off('webrtc:offer', onOffer);
      socket.off('webrtc:answer', onAnswer);
      socket.off('webrtc:ice-candidate', onIce);
      pcRef.current?.close();
      pcRef.current = null;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [session.status, session.callId, session.direction, session.mediaType, session.peer.id, socket]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    streamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleCamera = () => {
    const next = !cameraOn;
    setCameraOn(next);
    streamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0B141A] text-white flex flex-col justify-between p-6 sm:p-10">
      <div className="text-center space-y-1.5">
        <div className="text-xs text-emerald-300 font-medium">
          {session.mediaType === 'VIDEO' ? 'Video Call' : 'Audio Call'} ·{' '}
          {session.status === 'ONGOING'
            ? formatDuration(elapsed)
            : session.direction === 'INCOMING'
              ? 'Incoming call...'
              : 'Ringing...'}
        </div>
        <h2 className="font-display text-2xl sm:text-3xl font-bold">
          {session.peer.fullName}
        </h2>
        <p className="text-xs font-mono text-slate-400">@{session.peer.chatId}</p>
      </div>

      {/* Media Stage */}
      <div className="flex-1 flex flex-col items-center justify-center my-6 relative">
        {session.mediaType === 'VIDEO' && session.status === 'ONGOING' ? (
          <div className="relative w-full max-w-2xl aspect-video rounded-3xl overflow-hidden bg-[#132028] border border-white/10 flex items-center justify-center">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="absolute bottom-3 right-3 w-32 sm:w-40 aspect-video rounded-2xl object-cover bg-black border border-white/20"
            />
          </div>
        ) : (
          <Avatar name={session.peer.fullName} src={session.peer.avatarUrl} size="xl" />
        )}
        <p className="mt-5 max-w-md text-center text-xs text-slate-400">{webrtcNote}</p>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-center gap-4 pb-safe">
        {session.direction === 'INCOMING' && session.status === 'RINGING' ? (
          <>
            <button
              type="button"
              onClick={onReject}
              className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-700 flex items-center justify-center"
              aria-label="Decline call"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={onAccept}
              className="w-16 h-16 rounded-full bg-emerald-600 hover:bg-emerald-700 flex items-center justify-center"
              aria-label="Accept call"
            >
              <Phone className="w-6 h-6" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
              className={`w-13 h-13 rounded-full flex items-center justify-center ${
                muted ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>
            {session.mediaType === 'VIDEO' && (
              <button
                type="button"
                onClick={toggleCamera}
                aria-label={cameraOn ? 'Turn camera off' : 'Turn camera on'}
                className={`w-13 h-13 rounded-full flex items-center justify-center ${
                  !cameraOn ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
              >
                {cameraOn ? <Camera className="w-5 h-5" /> : <CameraOff className="w-5 h-5" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setSpeakerOn((v) => !v)}
              aria-label="Toggle speaker"
              className={`w-13 h-13 rounded-full flex items-center justify-center ${
                speakerOn ? 'bg-white/25 text-white' : 'bg-white/10 text-slate-400'
              }`}
            >
              <Volume2 className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => onEnd(elapsed)}
              aria-label="End call"
              className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-700 flex items-center justify-center"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
