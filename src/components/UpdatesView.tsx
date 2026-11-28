import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clock,
  Eye,
  Image as ImageIcon,
  Plus,
  Send,
  Trash2,
  Type,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getAuthenticatedMediaUrl } from '../lib/apiClient';
import { MediaApi, StatusApi } from '../services/apiServices';
import type { StatusItem, VisibilityScope } from '../types/api';
import { Avatar } from './Avatar';

interface UpdatesViewProps {
  onNotify: (title: string, body: string) => void;
}

const BG_PALETTE = ['#0A7E5A', '#1E3A5F', '#4338CA', '#9F1239', '#B45309', '#1F2937'];

function timeRemaining(expiresAt: string): string {
  const diff = new Date(expiresAt).getTime() - Date.now();
  if (diff <= 0) return 'Expired';
  const hrs = Math.floor(diff / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  if (hrs > 0) return `${hrs}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}

export function UpdatesView({ onNotify }: UpdatesViewProps) {
  const { user } = useAuth();
  const [statuses, setStatuses] = useState<StatusItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewing, setViewing] = useState<StatusItem | null>(null);
  const [replyText, setReplyText] = useState('');
  const [showComposer, setShowComposer] = useState(false);
  const [composerType, setComposerType] = useState<'TEXT' | 'IMAGE' | 'VIDEO'>('TEXT');
  const [textContent, setTextContent] = useState('');
  const [caption, setCaption] = useState('');
  const [bgColor, setBgColor] = useState(BG_PALETTE[0]);
  const [privacy, setPrivacy] = useState<VisibilityScope>('FRIENDS');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadStatuses = useCallback(async () => {
    try {
      const res = await StatusApi.list();
      setStatuses(res.statuses);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load status updates.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatuses();
  }, [loadStatuses]);

  const handleSelectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setComposerType(file.type.startsWith('video/') ? 'VIDEO' : 'IMAGE');
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      let mediaFileId: string | null = null;
      if (composerType !== 'TEXT') {
        if (!selectedFile) {
          throw new Error('Select a photo or video file first.');
        }
        const uploaded = await MediaApi.upload(selectedFile);
        mediaFileId = uploaded.media.id;
      }

      await StatusApi.create({
        type: composerType,
        text: composerType === 'TEXT' ? textContent.trim() : undefined,
        caption: composerType !== 'TEXT' ? caption.trim() : undefined,
        backgroundColor: bgColor,
        fontStyle: 'display',
        mediaFileId,
        privacy,
      });

      setShowComposer(false);
      setTextContent('');
      setCaption('');
      setSelectedFile(null);
      setPreviewUrl(null);
      onNotify('Status published', 'Your update is live for 24 hours.');
      await loadStatuses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish status.');
    } finally {
      setSubmitting(false);
    }
  };

  const openViewer = async (st: StatusItem) => {
    setViewing(st);
    setReplyText('');
    if (st.userId !== user?.id && !st.hasViewed) {
      await StatusApi.markViewed(st.id).catch(() => {});
      void loadStatuses();
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewing || !replyText.trim()) return;
    try {
      await StatusApi.reply(viewing.id, replyText.trim());
      setReplyText('');
      onNotify('Reply sent', `Sent to ${viewing.user?.fullName || 'contact'} in Chats.`);
      setViewing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send status reply.');
    }
  };

  const handleDelete = async (statusId: string) => {
    try {
      await StatusApi.delete(statusId);
      setViewing(null);
      await loadStatuses();
      onNotify('Status deleted', 'Your status update was removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete status.');
    }
  };

  const myStatuses = statuses.filter((s) => s.userId === user?.id);
  const friendStatuses = statuses.filter((s) => s.userId !== user?.id);

  return (
    <div className="h-full flex flex-col bg-[#F8FAF9] dark:bg-[#0D1418] overflow-hidden">
      <div className="px-4 sm:px-6 pt-5 pb-4 bg-white dark:bg-[#111B21] border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Updates
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Text, photo, and video statuses expire automatically after 24 hours.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowComposer(true)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0A7E5A] hover:bg-[#086A4B] text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Add Status</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-4xl mx-auto space-y-6">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {/* My Statuses */}
          <section className="space-y-3">
            <h2 className="font-display text-sm font-semibold text-slate-500 dark:text-slate-400">
              My Status ({myStatuses.length})
            </h2>
            {myStatuses.length === 0 ? (
              <button
                type="button"
                onClick={() => setShowComposer(true)}
                className="w-full p-4 bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center gap-3.5 text-left hover:border-emerald-600 transition-colors"
              >
                <Avatar name={user?.fullName || 'Me'} src={user?.avatarUrl} size="md" />
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Share an update
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Post text, a photo, or a short video visible for 24 hours
                  </div>
                </div>
              </button>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {myStatuses.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => openViewer(st)}
                    className="p-4 bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3 text-left hover:border-emerald-600 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-12 h-12 rounded-xl overflow-hidden flex items-center justify-center text-white text-xs font-semibold shrink-0"
                        style={{ backgroundColor: st.backgroundColor || '#0A7E5A' }}
                      >
                        {st.type === 'IMAGE' && st.mediaUrl ? (
                          <img
                            src={getAuthenticatedMediaUrl(st.mediaUrl) || ''}
                            alt="Status"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : st.type === 'VIDEO' ? (
                          <Video className="w-5 h-5" />
                        ) : (
                          <Type className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {st.text || st.caption || `${st.type} status`}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 font-mono">
                          <Clock className="w-3 h-3" />
                          <span>{timeRemaining(st.expiresAt)}</span>
                          <span>·</span>
                          <Eye className="w-3 h-3" />
                          <span>{st.viewCount}</span>
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Recent Updates from Friends */}
          <section className="space-y-3">
            <h2 className="font-display text-sm font-semibold text-slate-500 dark:text-slate-400">
              Recent Updates ({friendStatuses.length})
            </h2>
            {loading ? (
              <div className="py-8 text-center text-sm text-slate-500">Loading updates...</div>
            ) : friendStatuses.length === 0 ? (
              <div className="p-6 bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400">
                No active status updates from your friends right now.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {friendStatuses.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => openViewer(st)}
                    className="p-4 bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center gap-3.5 text-left hover:border-emerald-600 transition-colors"
                  >
                    <Avatar
                      name={st.user?.fullName || 'Contact'}
                      src={st.user?.avatarUrl}
                      statusRing={st.hasViewed ? 'seen' : 'unseen'}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {st.user?.fullName || 'Contact'}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {st.text || st.caption || `Shared a ${st.type.toLowerCase()}`}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                        {timeRemaining(st.expiresAt)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* STATUS COMPOSER MODAL */}
      {showComposer && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <form
            onSubmit={handlePublish}
            className="w-full max-w-lg bg-white dark:bg-[#131E25] rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                New Status Update
              </h3>
              <button
                type="button"
                onClick={() => setShowComposer(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#19262E] rounded-xl">
              {(
                [
                  { id: 'TEXT', label: 'Text', icon: Type },
                  { id: 'IMAGE', label: 'Photo', icon: ImageIcon },
                  { id: 'VIDEO', label: 'Video', icon: Video },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setComposerType(t.id)}
                  className={`flex-1 min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
                    composerType === t.id
                      ? 'bg-white dark:bg-[#22323C] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <t.icon className="w-4 h-4" />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            {composerType === 'TEXT' ? (
              <div className="space-y-3">
                <div
                  className="rounded-2xl p-6 min-h-[180px] flex items-center justify-center"
                  style={{ backgroundColor: bgColor }}
                >
                  <textarea
                    required
                    rows={4}
                    maxLength={700}
                    value={textContent}
                    onChange={(e) => setTextContent(e.target.value)}
                    placeholder="Type a status update..."
                    className="w-full bg-transparent text-white placeholder:text-white/60 text-center font-display text-lg font-semibold focus:outline-none resize-none"
                  />
                </div>
                <div className="flex items-center gap-2">
                  {BG_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setBgColor(c)}
                      aria-label={`Select background ${c}`}
                      className={`w-8 h-8 rounded-full border-2 ${
                        bgColor === c ? 'border-slate-900 dark:border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <input
                  ref={fileRef}
                  type="file"
                  accept={composerType === 'VIDEO' ? 'video/*' : 'image/*'}
                  onChange={handleSelectFile}
                  className="hidden"
                />
                {previewUrl ? (
                  <div className="rounded-2xl overflow-hidden bg-slate-900 max-h-60 flex items-center justify-center">
                    {composerType === 'VIDEO' ? (
                      <video src={previewUrl} controls className="max-h-60" />
                    ) : (
                      <img src={previewUrl} alt="Status preview" className="max-h-60 object-contain" />
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="w-full py-10 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-600 dark:text-slate-300 hover:border-emerald-600"
                  >
                    Tap to choose a {composerType === 'VIDEO' ? 'video' : 'photo'}
                  </button>
                )}
                <input
                  type="text"
                  maxLength={300}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Add a caption (optional)"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-2">
              <select
                value={privacy}
                onChange={(e) => setPrivacy(e.target.value as VisibilityScope)}
                className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                <option value="FRIENDS">Visible to Friends</option>
                <option value="EVERYONE">Visible to Everyone</option>
                <option value="NOBODY">Only Me</option>
              </select>

              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] px-6 rounded-xl bg-[#0A7E5A] hover:bg-[#086A4B] disabled:opacity-50 text-white text-sm font-semibold"
              >
                {submitting ? 'Publishing...' : 'Publish Status'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* FULL-SCREEN STATUS VIEWER */}
      {viewing && (
        <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col">
          <div className="px-4 py-3 flex items-center justify-between text-white bg-gradient-to-b from-black/70 to-transparent">
            <div className="flex items-center gap-3">
              <Avatar
                name={viewing.user?.fullName || 'Contact'}
                src={viewing.user?.avatarUrl}
                size="sm"
              />
              <div>
                <div className="text-sm font-semibold">{viewing.user?.fullName || 'Status'}</div>
                <div className="text-xs text-white/70 font-mono">
                  {timeRemaining(viewing.expiresAt)} · {viewing.viewCount} views
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {viewing.userId === user?.id && (
                <button
                  type="button"
                  onClick={() => handleDelete(viewing.id)}
                  aria-label="Delete status"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-red-600/80 text-white"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewing(null)}
                aria-label="Close viewer"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div
            className="flex-1 flex items-center justify-center p-6 overflow-hidden"
            style={{
              backgroundColor:
                viewing.type === 'TEXT' ? viewing.backgroundColor || '#0A7E5A' : '#000',
            }}
          >
            {viewing.type === 'TEXT' ? (
              <p className="max-w-lg text-center text-white font-display text-2xl sm:text-3xl font-bold leading-snug">
                {viewing.text}
              </p>
            ) : viewing.type === 'VIDEO' && viewing.mediaUrl ? (
              <video
                src={getAuthenticatedMediaUrl(viewing.mediaUrl) || ''}
                controls
                autoPlay
                className="max-h-[75vh] max-w-full rounded-2xl"
              />
            ) : viewing.mediaUrl ? (
              <img
                src={getAuthenticatedMediaUrl(viewing.mediaUrl) || ''}
                alt={viewing.caption || 'Status photo'}
                referrerPolicy="no-referrer"
                className="max-h-[75vh] max-w-full object-contain rounded-2xl"
              />
            ) : null}
          </div>

          {viewing.caption && (
            <div className="px-6 py-3 text-center text-sm text-white bg-gradient-to-t from-black/80 to-transparent">
              {viewing.caption}
            </div>
          )}

          {viewing.userId === user?.id ? (
            <div className="px-6 py-4 bg-black/80 text-white text-xs border-t border-white/10">
              <div className="font-semibold mb-1.5">
                Viewed by {viewing.viewers.length}{' '}
                {viewing.viewers.length === 1 ? 'person' : 'people'}
              </div>
              {viewing.viewers.length > 0 && (
                <div className="flex flex-wrap gap-3 text-white/80">
                  {viewing.viewers.map((v) => (
                    <span key={v.user.id}>{v.user.fullName}</span>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <form
              onSubmit={handleReply}
              className="px-4 py-3 bg-black/80 border-t border-white/10 flex items-center gap-2 max-w-xl w-full mx-auto"
            >
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={`Reply to ${viewing.user?.fullName || 'status'}...`}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-white/15 text-white placeholder:text-white/60 text-sm focus:outline-none"
              />
              <button
                type="submit"
                disabled={!replyText.trim()}
                className="min-w-[44px] min-h-[44px] px-4 rounded-xl bg-[#0A7E5A] text-white flex items-center justify-center"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
