import { Bell } from 'lucide-react';

interface NotificationPromptModalProps {
  onAllow: () => void;
  onSkip: () => void;
}

export function NotificationPromptModal({
  onAllow,
  onSkip,
}: NotificationPromptModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="notif-prompt-title"
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#131E25] rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-[#0A7E5A] dark:text-emerald-400">
          <Bell className="w-6 h-6" />
        </div>

        <div className="space-y-2">
          <h3
            id="notif-prompt-title"
            className="font-display text-lg font-bold text-slate-900 dark:text-white"
          >
            Stay updated with message alerts
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Allow notifications to hear about new messages, incoming friend requests, group
            replies, and calls. You can skip this and change it anytime in Profile settings.
          </p>
        </div>

        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onSkip}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            Skip
          </button>
          <button
            type="button"
            onClick={onAllow}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0A7E5A] hover:bg-[#086A4B] text-white text-sm font-semibold transition-colors whitespace-nowrap"
          >
            Allow
          </button>
        </div>
      </div>
    </div>
  );
}
