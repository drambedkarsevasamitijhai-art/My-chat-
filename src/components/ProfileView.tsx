import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  KeyRound,
  LogOut,
  MonitorSmartphone,
  Moon,
  Shield,
  Sun,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AuthApi, MediaApi, UserApi } from '../services/apiServices';
import type { DeviceSession, UserPrivateSettings, VisibilityScope } from '../types/api';
import { Avatar } from './Avatar';

interface ProfileViewProps {
  theme: 'light' | 'dark';
  onToggleTheme: (next: 'light' | 'dark') => void;
  onNotify: (title: string, body: string) => void;
}

export function ProfileView({
  theme,
  onToggleTheme,
  onNotify,
}: ProfileViewProps) {
  const { user, setUser, logout, sessionId } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [about, setAbout] = useState(user?.about || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [sessions, setSessions] = useState<DeviceSession[]>([]);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFullName(user?.fullName || '');
    setAbout(user?.about || '');
  }, [user?.fullName, user?.about]);

  useEffect(() => {
    AuthApi.getSessions()
      .then((res) => setSessions(res.sessions))
      .catch(() => {});
  }, []);

  if (!user) return null;

  const privacy = user.privacy;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setError(null);
    try {
      const res = await UserApi.updateProfile({
        fullName: fullName.trim(),
        about: about.trim(),
      });
      setUser(res.user);
      onNotify('Profile saved', 'Your display name and About text have been updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    setError(null);
    try {
      const uploaded = await MediaApi.upload(file);
      const res = await UserApi.updateProfile({ avatarUrl: uploaded.media.url });
      setUser(res.user);
      onNotify('Photo updated', 'Your profile photo is now live.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handlePrivacyChange = async (patch: Partial<UserPrivateSettings>) => {
    setError(null);
    try {
      const res = await UserApi.updatePrivacy(patch);
      setUser((prev) => (prev ? { ...prev, privacy: res.privacy } : prev));
      onNotify('Privacy updated', 'Your privacy preferences have been saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update privacy settings.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    setError(null);
    try {
      await AuthApi.changePassword({
        currentPassword,
        newPassword,
        confirmNewPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      onNotify('Password changed', 'Other device sessions have been signed out.');
      const sess = await AuthApi.getSessions();
      setSessions(sess.sessions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRevokeSession = async (id: string) => {
    try {
      await AuthApi.revokeSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      onNotify('Session revoked', 'Selected device has been signed out.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke session.');
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#F8FAF9] dark:bg-[#0D1418] overflow-hidden">
      <div className="px-4 sm:px-6 pt-5 pb-4 bg-white dark:bg-[#111B21] border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Profile &amp; Settings
          </h1>
          <p className="text-xs sm:text-sm font-mono text-slate-500 dark:text-slate-400">
            @{user.chatId}
            {user.mobileNumber ? ` · ${user.mobileNumber}` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onToggleTheme(theme === 'dark' ? 'light' : 'dark')}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 whitespace-nowrap"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-3xl mx-auto space-y-6 pb-8">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Profile Info Card */}
          <form
            onSubmit={handleSaveProfile}
            className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              <div className="relative inline-flex self-start">
                <Avatar name={user.fullName} src={user.avatarUrl} size="xl" />
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => photoInputRef.current?.click()}
                  aria-label="Change profile photo"
                  className="absolute -bottom-1 -right-1 w-9 h-9 rounded-full bg-[#0A7E5A] hover:bg-[#086A4B] text-white flex items-center justify-center border-2 border-white dark:border-[#111B21]"
                >
                  <Camera className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {user.fullName}
                </h2>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  Unique Chat ID: @{user.chatId}
                </p>
                {user.avatarUrl && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await UserApi.updateProfile({ avatarUrl: null });
                      setUser(res.user);
                    }}
                    className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
                  >
                    Remove photo
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                  About
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={about}
                  onChange={(e) => setAbout(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0A7E5A] hover:bg-[#086A4B] text-white text-sm font-semibold"
            >
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </form>

          {/* Privacy Settings */}
          {privacy && (
            <section className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#0A7E5A] dark:text-emerald-400" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Privacy Settings
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(
                  [
                    ['lastSeenVisibility', 'Last Seen & Online'],
                    ['profilePhotoVisibility', 'Profile Photo'],
                    ['aboutVisibility', 'About'],
                    ['statusVisibility', 'Status Updates'],
                  ] as const
                ).map(([field, label]) => (
                  <div key={field}>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      {label}
                    </label>
                    <select
                      value={privacy[field]}
                      onChange={(e) =>
                        handlePrivacyChange({ [field]: e.target.value as VisibilityScope })
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                    >
                      <option value="EVERYONE">Everyone</option>
                      <option value="FRIENDS">Friends Only</option>
                      <option value="NOBODY">Nobody</option>
                    </select>
                  </div>
                ))}
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
                {(
                  [
                    [
                      'mobileDiscoverable',
                      'Discoverable by Mobile Number',
                      'Allow others to find your account when searching by phone number',
                    ],
                    [
                      'readReceiptsEnabled',
                      'Read Receipts',
                      'Show blue checkmarks when you read messages',
                    ],
                    [
                      'typingIndicatorsEnabled',
                      'Typing Indicators',
                      'Show when you are typing in a conversation',
                    ],
                    [
                      'pushNotificationsEnabled',
                      'Push Notifications',
                      'Deliver alerts for new messages and requests',
                    ],
                  ] as const
                ).map(([key, title, desc]) => (
                  <label
                    key={key}
                    className="py-3 flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <div>
                      <div className="text-sm font-medium text-slate-900 dark:text-white">
                        {title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={privacy[key]}
                      onChange={(e) => handlePrivacyChange({ [key]: e.target.checked })}
                      className="w-4 h-4 accent-[#0A7E5A] shrink-0"
                    />
                  </label>
                ))}
              </div>
            </section>
          )}

          {/* Security: Change Password */}
          <form
            onSubmit={handleChangePassword}
            className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0A7E5A] dark:text-emerald-400" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Change Password
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                className="min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              />
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (8+ chars)"
                className="min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              />
              <input
                type="password"
                required
                minLength={8}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Confirm new password"
                className="min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={savingPassword}
              className="min-h-[44px] px-5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold"
            >
              {savingPassword ? 'Updating...' : 'Update Password'}
            </button>
          </form>

          {/* Active Device Sessions */}
          <section className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <MonitorSmartphone className="w-4 h-4 text-[#0A7E5A] dark:text-emerald-400" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Active Device Sessions ({sessions.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {sessions.map((s) => (
                <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-white">
                      {s.deviceName}
                      {s.id === sessionId ? ' · Current device' : ''}
                    </div>
                    <div className="text-xs font-mono text-slate-500">
                      {s.platform} · Last active {new Date(s.lastActiveAt).toLocaleString()}
                    </div>
                  </div>
                  {s.id !== sessionId && (
                    <button
                      type="button"
                      onClick={() => handleRevokeSession(s.id)}
                      className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-red-600 dark:text-red-400 flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Revoke</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Sign Out */}
          <button
            type="button"
            onClick={logout}
            className="w-full min-h-[48px] rounded-2xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#111B21] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-sm font-semibold flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
}
