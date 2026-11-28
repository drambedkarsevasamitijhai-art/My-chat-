import { useCallback, useEffect, useState } from 'react';
import {
  CircleDot,
  KeyRound,
  MessageSquare,
  Moon,
  Phone,
  Sun,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import {
  CallOverlay,
  CallsView,
  type ActiveCallSession,
} from './components/CallsView';
import { ChatsView } from './components/ChatsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FriendsView } from './components/FriendsView';
import { NotificationPromptModal } from './components/NotificationPromptModal';
import { ProfileView } from './components/ProfileView';
import { ToastBar, type ToastNotice } from './components/ToastBar';
import { UpdatesView } from './components/UpdatesView';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ChatApi } from './services/apiServices';
import type { ServerNotification, UserProfile } from './types/api';

type AppTab = 'chats' | 'updates' | 'friends' | 'calls' | 'profile';

const NOTIF_PROMPT_KEY = 'vervechat_notif_prompt_v1';
const THEME_KEY = 'vervechat_theme';

function MainShell() {
  const {
    user,
    socket,
    recoveryCodeNotice,
    dismissRecoveryNotice,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<AppTab>('chats');
  const [pendingConvId, setPendingConvId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = window.localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
      return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [showNotifPrompt, setShowNotifPrompt] = useState<boolean>(() => {
    try {
      const state = window.localStorage.getItem(NOTIF_PROMPT_KEY);
      return state !== 'allowed' && state !== 'skipped';
    } catch {
      return false;
    }
  });

  const applyTheme = useCallback((next: 'light' | 'dark') => {
    setTheme(next);
    document.documentElement.classList.toggle('dark', next === 'dark');
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const pushToast = useCallback((title: string, body: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, body }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const handleAllowNotifications = async () => {
    try {
      window.localStorage.setItem(NOTIF_PROMPT_KEY, 'allowed');
    } catch {
      // Ignore
    }
    setShowNotifPrompt(false);
    try {
      if ('Notification' in window && window.Notification.permission === 'default') {
        await window.Notification.requestPermission();
      }
    } catch {
      // Safe fallback in iframe / WebView
    }
    pushToast('Notifications enabled', 'You will receive alerts for new messages and requests.');
  };

  const handleSkipNotifications = () => {
    try {
      window.localStorage.setItem(NOTIF_PROMPT_KEY, 'skipped');
    } catch {
      // Ignore
    }
    setShowNotifPrompt(false);
  };

  // Real-time Socket.IO notifications & incoming calls
  useEffect(() => {
    if (!socket || !user) return;

    const onNotification = (n: ServerNotification) => {
      pushToast(n.title, n.body);
    };

    const onIncomingCall = (data: {
      call: { id: string; mediaType: 'AUDIO' | 'VIDEO' };
      caller: UserProfile | null;
    }) => {
      if (!data.caller) return;
      setActiveCall({
        callId: data.call.id,
        peer: data.caller,
        mediaType: data.call.mediaType,
        direction: 'INCOMING',
        status: 'RINGING',
      });
    };

    const onCallAccepted = (data: { call: { id: string } }) => {
      setActiveCall((prev) =>
        prev && prev.callId === data.call.id ? { ...prev, status: 'ONGOING' } : prev
      );
    };

    const onCallRejected = (data: { call: { id: string } }) => {
      setActiveCall((prev) => {
        if (prev && prev.callId === data.call.id) {
          pushToast('Call declined', `${prev.peer.fullName} declined the call.`);
          return null;
        }
        return prev;
      });
    };

    const onCallEnded = (data: { call: { id: string } }) => {
      setActiveCall((prev) => {
        if (prev && prev.callId === data.call.id) {
          pushToast('Call ended', `Call with ${prev.peer.fullName} ended.`);
          return null;
        }
        return prev;
      });
    };

    socket.on('notification:new', onNotification);
    socket.on('call:incoming', onIncomingCall);
    socket.on('call:accepted', onCallAccepted);
    socket.on('call:rejected', onCallRejected);
    socket.on('call:ended', onCallEnded);

    return () => {
      socket.off('notification:new', onNotification);
      socket.off('call:incoming', onIncomingCall);
      socket.off('call:accepted', onCallAccepted);
      socket.off('call:rejected', onCallRejected);
      socket.off('call:ended', onCallEnded);
    };
  }, [socket, user, pushToast]);

  const handleStartChat = async (peer: UserProfile) => {
    try {
      const res = await ChatApi.openDirect(peer.id);
      setPendingConvId(res.conversation.id);
      setActiveTab('chats');
    } catch (err) {
      pushToast(
        'Cannot start chat',
        err instanceof Error ? err.message : 'Unable to open conversation.'
      );
    }
  };

  const handleStartCall = (peer: UserProfile, mediaType: 'AUDIO' | 'VIDEO') => {
    if (!socket) {
      pushToast('Reconnecting', 'Real-time signaling is connecting. Please try again.');
      return;
    }
    socket.emit(
      'call:invite',
      { calleeId: peer.id, mediaType },
      (res?: { ok: boolean; call?: { id: string }; error?: string }) => {
        if (!res?.ok || !res.call) {
          pushToast('Call error', res?.error || 'Could not initiate call.');
          return;
        }
        setActiveCall({
          callId: res.call.id,
          peer,
          mediaType,
          direction: 'OUTGOING',
          status: 'RINGING',
        });
      }
    );
  };

  const handleAcceptCall = () => {
    if (!activeCall || !socket) return;
    socket.emit('call:accept', { callId: activeCall.callId });
    setActiveCall((prev) => (prev ? { ...prev, status: 'ONGOING' } : null));
  };

  const handleRejectCall = () => {
    if (!activeCall || !socket) return;
    socket.emit('call:reject', { callId: activeCall.callId });
    setActiveCall(null);
  };

  const handleEndCall = (durationSeconds: number) => {
    if (!activeCall) return;
    socket?.emit('call:end', {
      callId: activeCall.callId,
      durationSeconds,
    });
    setActiveCall(null);
  };

  // Immediate render: show AuthScreen without blocking on background session check
  if (!user) {
    return (
      <>
        <ToastBar
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
        <ErrorBoundary sectionName="Authentication">
          <AuthScreen />
        </ErrorBoundary>
      </>
    );
  }

  const navItems: Array<{ id: AppTab; label: string; icon: typeof MessageSquare }> = [
    { id: 'chats', label: 'Chats', icon: MessageSquare },
    { id: 'updates', label: 'Updates', icon: CircleDot },
    { id: 'friends', label: 'Friends', icon: Users },
    { id: 'calls', label: 'Calls', icon: Phone },
    { id: 'profile', label: 'Profile', icon: UserIcon },
  ];

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col lg:flex-row bg-[#F8FAF9] dark:bg-[#0B1114] text-slate-900 dark:text-slate-100">
      <ToastBar
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      {showNotifPrompt && (
        <NotificationPromptModal
          onAllow={handleAllowNotifications}
          onSkip={handleSkipNotifications}
        />
      )}

      {activeCall && (
        <CallOverlay
          session={activeCall}
          onAccept={handleAcceptCall}
          onReject={handleRejectCall}
          onEnd={handleEndCall}
        />
      )}

      {/* DESKTOP LEFT NAVIGATION RAIL */}
      <aside className="hidden lg:flex w-[76px] shrink-0 flex-col items-center justify-between py-5 bg-white dark:bg-[#111B21] border-r border-slate-200/80 dark:border-slate-800">
        <div className="flex flex-col items-center gap-6">
          <div
            title="VerveChat"
            className="w-11 h-11 rounded-2xl bg-[#0A7E5A] text-white flex items-center justify-center font-display font-bold text-lg"
          >
            V
          </div>

          <nav aria-label="Primary navigation" className="flex flex-col items-center gap-2">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${
                    active
                      ? 'bg-emerald-50 dark:bg-[#192A24] text-[#0A7E5A] dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <item.icon className="w-5 h-5" />
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => applyTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="w-11 h-11 rounded-2xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            aria-label="Open profile"
            className="rounded-full focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            <Avatar name={user.fullName} src={user.avatarUrl} size="sm" isOnline />
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT VIEWPORT */}
      <main className="flex-1 min-w-0 flex flex-col overflow-hidden pb-16 lg:pb-0">
        {recoveryCodeNotice && (
          <div className="px-4 py-2.5 bg-emerald-50 dark:bg-emerald-950/60 border-b border-emerald-200 dark:border-emerald-900/60 flex items-center justify-between gap-3 text-xs sm:text-sm text-emerald-900 dark:text-emerald-100">
            <div className="flex items-center gap-2 min-w-0">
              <KeyRound className="w-4 h-4 shrink-0 text-[#0A7E5A] dark:text-emerald-400" />
              <span className="truncate">
                Save your one-time account recovery code:{' '}
                <strong className="font-mono">{recoveryCodeNotice}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={dismissRecoveryNotice}
              aria-label="Dismiss recovery code"
              className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg hover:bg-emerald-200/50 dark:hover:bg-emerald-900/50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-hidden">
          {activeTab === 'chats' && (
            <ErrorBoundary sectionName="Chats">
              <ChatsView
                initialConversationId={pendingConvId}
                onConversationOpened={() => setPendingConvId(null)}
                onStartCall={handleStartCall}
                onNotify={pushToast}
              />
            </ErrorBoundary>
          )}

          {activeTab === 'updates' && (
            <ErrorBoundary sectionName="Updates">
              <UpdatesView onNotify={pushToast} />
            </ErrorBoundary>
          )}

          {activeTab === 'friends' && (
            <ErrorBoundary sectionName="Friends">
              <FriendsView
                onStartChat={handleStartChat}
                onStartCall={handleStartCall}
                onNotify={pushToast}
              />
            </ErrorBoundary>
          )}

          {activeTab === 'calls' && (
            <ErrorBoundary sectionName="Calls">
              <CallsView onInitiateCall={handleStartCall} />
            </ErrorBoundary>
          )}

          {activeTab === 'profile' && (
            <ErrorBoundary sectionName="Profile">
              <ProfileView
                theme={theme}
                onToggleTheme={applyTheme}
                onNotify={pushToast}
              />
            </ErrorBoundary>
          )}
        </div>
      </main>

      {/* MOBILE BOTTOM TAB BAR */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#111B21]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active
                    ? 'text-[#0A7E5A] dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <item.icon className="w-5 h-5" />
                <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary sectionName="Application">
      <AuthProvider>
        <MainShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
