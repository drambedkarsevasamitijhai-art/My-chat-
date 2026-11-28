import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MessageSquare,
  Phone,
  ShieldCheck,
  User as UserIcon,
  AtSign,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AuthApi } from '../services/apiServices';

type AuthMode = 'login' | 'register' | 'recover';

const STARTER_PROFILES = [
  { label: 'Ananya Mehta', mobile: '+91 98201 44120', chatId: 'ananya_m' },
  { label: 'Kabir Sharma', mobile: '+91 98202 55231', chatId: 'kabir_s' },
  { label: 'Meera Kapoor', mobile: '+91 98203 66342', chatId: 'meera_k' },
  { label: 'Dev Rathore', mobile: '+91 98204 77453', chatId: 'dev_r' },
];

export function AuthScreen() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form fields
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [chatId, setChatId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');

  // Live Chat ID availability check for registration
  const [chatIdAvailable, setChatIdAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    if (mode !== 'register') {
      setChatIdAvailable(null);
      return;
    }
    const clean = chatId.trim().replace(/^@+/, '');
    if (clean.length < 3) {
      setChatIdAvailable(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await AuthApi.checkAvailability({ chatId: clean });
        setChatIdAvailable(res.chatIdAvailable ?? null);
      } catch {
        setChatIdAvailable(null);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [chatId, mode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login({ mobileNumber, chatId, password });
      } else if (mode === 'register') {
        await register({
          fullName,
          mobileNumber,
          chatId,
          password,
          confirmPassword,
        });
      } else {
        const res = await AuthApi.recoverAccount({
          mobileNumber,
          chatId,
          recoveryCode,
          newPassword: password,
          confirmNewPassword: confirmPassword,
        });
        setSuccessMsg(
          `Password updated. Save your new recovery code: ${res.newRecoveryCode}`
        );
        setPassword('');
        setConfirmPassword('');
        setRecoveryCode('');
        setMode('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const fillStarter = (p: (typeof STARTER_PROFILES)[number]) => {
    setMode('login');
    setMobileNumber(p.mobile);
    setChatId(p.chatId);
    setPassword('VerveDemo@2026');
    setError(null);
  };

  return (
    <div className="min-h-screen bg-[#F5F7F6] dark:bg-[#0B1114] text-slate-900 dark:text-slate-100 flex items-center justify-center p-4 sm:p-6 lg:p-10">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-[#111B21] rounded-3xl overflow-hidden border border-slate-200/80 dark:border-slate-800 shadow-sm">
        {/* Left editorial brand column */}
        <div className="lg:col-span-5 bg-[#0A7E5A] dark:bg-[#0B3D2E] text-white p-8 sm:p-10 flex flex-col justify-between gap-8">
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center">
                <MessageSquare className="w-6 h-6 text-white" />
              </div>
              <span className="font-display text-xl font-bold tracking-tight">VerveChat</span>
            </div>

            <div className="space-y-3">
              <h1 className="font-display text-3xl sm:text-4xl font-bold leading-tight text-balance">
                Private messaging built for real conversations.
              </h1>
              <p className="text-sm sm:text-base text-emerald-50/90 leading-relaxed">
                Connect by your self-created Unique Chat ID or mobile number. Real-time private
                chats, multi-admin groups, 24-hour status updates, and secure file sharing.
              </p>
            </div>
          </div>

          <div className="space-y-4 pt-6 border-t border-white/15 text-sm text-emerald-50/90">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5 text-emerald-200" />
              <p>
                Protected with Argon2id password hashing, JWT access sessions, and rotating
                refresh tokens.
              </p>
            </div>
            <p className="text-xs text-emerald-100/75">
              Sign in with two different accounts across separate browser tabs or devices to
              exchange messages live over Socket.IO.
            </p>
          </div>
        </div>

        {/* Right form column */}
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between gap-6">
          <div>
            {/* Mode Switcher */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#19262E] rounded-xl mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`flex-1 min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white dark:bg-[#22323C] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`flex-1 min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white dark:bg-[#22323C] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('recover');
                  setError(null);
                }}
                className={`flex-1 min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'recover'
                    ? 'bg-white dark:bg-[#22323C] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Recover
              </button>
            </div>

            <div className="mb-5">
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                {mode === 'login'
                  ? 'Welcome back'
                  : mode === 'register'
                    ? 'Create your account'
                    : 'Recover your account'}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                {mode === 'login'
                  ? 'Enter your mobile number, Unique Chat ID, and password.'
                  : mode === 'register'
                    ? 'No OTP required. Choose a Unique Chat ID for friends to find you.'
                    : 'Reset your password using your mobile number, Chat ID, and recovery code.'}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            {successMsg && (
              <div className="mb-4 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-sm text-emerald-800 dark:text-emerald-200">
                {successMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Rohan Verma"
                      className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Mobile Number
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(e.target.value)}
                      placeholder="+91 98201 44120"
                      className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                      Unique Chat ID
                    </label>
                    {mode === 'register' && chatIdAvailable !== null && (
                      <span
                        className={`text-xs font-medium ${
                          chatIdAvailable
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {chatIdAvailable ? 'Available' : 'Already taken'}
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <AtSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={chatId}
                      onChange={(e) => setChatId(e.target.value)}
                      placeholder="rohan_v"
                      className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                </div>
              </div>

              {mode === 'recover' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Account Recovery Code
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={recoveryCode}
                      onChange={(e) => setRecoveryCode(e.target.value)}
                      placeholder="VC-XXXX-XXXX-XXXX-XXXX"
                      className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className={mode === 'login' ? 'sm:col-span-2' : ''}>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {mode === 'recover' ? 'New Password' : 'Password'}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={mode === 'login' ? 1 : 8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'login' ? 'Enter password' : 'Min 8 characters'}
                      className="w-full min-h-[44px] pl-10 pr-11 py-2.5 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {mode !== 'login' && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Confirm Password
                    </label>
                    <div className="relative">
                      <CheckCircle2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#0A7E5A] hover:bg-[#086A4B] disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer"
              >
                {submitting
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In'
                    : mode === 'register'
                      ? 'Create Account'
                      : 'Reset Password'}
              </button>
            </form>
          </div>

          {/* Starter account quick-fill for testing real-time multi-account chat */}
          <div className="pt-5 border-t border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-2.5">
              Quick fill a sample account to test live messaging across tabs:
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {STARTER_PROFILES.map((p) => (
                <button
                  key={p.chatId}
                  type="button"
                  onClick={() => fillStarter(p)}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-emerald-600 dark:hover:border-emerald-500 text-left transition-colors"
                >
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {p.label.split(' ')[0]}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    @{p.chatId}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
