import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  Check,
  MessageSquare,
  Phone,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { FriendApi } from '../services/apiServices';
import type {
  FriendRequestItem,
  FriendSearchResult,
  UserProfile,
} from '../types/api';
import { Avatar } from './Avatar';

interface FriendsViewProps {
  onStartChat: (peer: UserProfile) => void;
  onStartCall: (peer: UserProfile, mediaType: 'AUDIO' | 'VIDEO') => void;
  onNotify: (title: string, body: string) => void;
}

type FriendsTab = 'friends' | 'requests' | 'add' | 'blocked';

export function FriendsView({
  onStartChat,
  onStartCall,
  onNotify,
}: FriendsViewProps) {
  const { socket } = useAuth();
  const [activeTab, setActiveTab] = useState<FriendsTab>('friends');
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestItem[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestItem[]>([]);
  const [blocked, setBlocked] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [friendFilter, setFriendFilter] = useState('');

  // Add Friend Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMode, setSearchMode] = useState<'all' | 'chatId' | 'mobile'>('all');
  const [searchResults, setSearchResults] = useState<FriendSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [requestNote, setRequestNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [friendsRes, reqsRes, blockedRes] = await Promise.all([
        FriendApi.getList(),
        FriendApi.getRequests(),
        FriendApi.getBlocked(),
      ]);
      setFriends(friendsRes.friends);
      setIncoming(reqsRes.incoming);
      setOutgoing(reqsRes.outgoing);
      setBlocked(blockedRes.blocked);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load contacts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!socket) return;
    const onUpdated = () => {
      void loadAll();
    };
    const onPresence = (data: { userId: string; isOnline: boolean; lastSeenAt: string }) => {
      setFriends((prev) =>
        prev.map((f) =>
          f.id === data.userId
            ? { ...f, isOnline: data.isOnline, lastSeenAt: data.lastSeenAt }
            : f
        )
      );
    };
    socket.on('friends:updated', onUpdated);
    socket.on('presence:update', onPresence);
    return () => {
      socket.off('friends:updated', onUpdated);
      socket.off('presence:update', onPresence);
    };
  }, [socket, loadAll]);

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setError(null);
    setSearching(true);
    try {
      const res = await FriendApi.search(q, searchMode);
      setSearchResults(res.results);
      setHasSearched(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleSendRequest = async (target: UserProfile) => {
    setBusyId(target.id);
    setError(null);
    try {
      await FriendApi.sendRequest(target.id, requestNote.trim() || undefined);
      setRequestNote('');
      onNotify('Friend request sent', `Invitation sent to ${target.fullName}.`);
      await loadAll();
      if (searchQuery.trim()) await handleSearch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send friend request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAccept = async (requestId: string, name: string) => {
    setBusyId(requestId);
    setError(null);
    try {
      await FriendApi.acceptRequest(requestId);
      onNotify('Friend added', `You and ${name} are now connected.`);
      await loadAll();
      if (searchQuery.trim()) await handleSearch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to accept request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (requestId: string) => {
    setBusyId(requestId);
    setError(null);
    try {
      await FriendApi.rejectRequest(requestId);
      await loadAll();
      if (searchQuery.trim()) await handleSearch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveFriend = async (friend: UserProfile) => {
    setBusyId(friend.id);
    try {
      await FriendApi.removeFriend(friend.id);
      onNotify('Friend removed', `${friend.fullName} was removed from your friends list.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove friend.');
    } finally {
      setBusyId(null);
    }
  };

  const handleBlock = async (target: UserProfile) => {
    setBusyId(target.id);
    try {
      await FriendApi.blockUser(target.id);
      onNotify('Account blocked', `${target.fullName} has been blocked.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not block account.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnblock = async (target: UserProfile) => {
    setBusyId(target.id);
    try {
      await FriendApi.unblockUser(target.id);
      onNotify('Account unblocked', `${target.fullName} can now reach you again.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unblock account.');
    } finally {
      setBusyId(null);
    }
  };

  const filteredFriends = friends.filter((f) => {
    const q = friendFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      f.fullName.toLowerCase().includes(q) ||
      f.chatId.toLowerCase().includes(q) ||
      (f.mobileNumber || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="h-full flex flex-col bg-[#F8FAF9] dark:bg-[#0D1418] overflow-hidden">
      {/* Header */}
      <div className="px-4 sm:px-6 pt-5 pb-4 bg-white dark:bg-[#111B21] border-b border-slate-200/80 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Friends
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {friends.length} {friends.length === 1 ? 'friend' : 'friends'} · {incoming.length}{' '}
              pending {incoming.length === 1 ? 'request' : 'requests'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('add')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0A7E5A] hover:bg-[#086A4B] text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Friend</span>
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#19262E] rounded-xl overflow-x-auto">
          {(
            [
              { id: 'friends', label: `Friends (${friends.length})` },
              { id: 'requests', label: `Requests (${incoming.length + outgoing.length})` },
              { id: 'add', label: 'Find People' },
              { id: 'blocked', label: `Blocked (${blocked.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setError(null);
              }}
              className={`min-h-[40px] px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-[#22323C] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-4xl mx-auto space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {/* TAB 1: FRIENDS LIST */}
          {activeTab === 'friends' && (
            <div className="space-y-4">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={friendFilter}
                  onChange={(e) => setFriendFilter(e.target.value)}
                  placeholder="Filter friends by name, Chat ID, or mobile..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              {loading ? (
                <div className="py-12 text-center text-sm text-slate-500">Loading friends...</div>
              ) : filteredFriends.length === 0 ? (
                <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-8 text-center space-y-3">
                  <UserCheck className="w-8 h-8 mx-auto text-slate-400" />
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    {friends.length === 0 ? 'No friends added yet' : 'No matching friends'}
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    Search for people by their Unique Chat ID or mobile number to send a friend
                    request and start chatting.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('add')}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0A7E5A] hover:bg-[#086A4B] text-white text-sm font-semibold transition-colors"
                  >
                    Find People
                  </button>
                </div>
              ) : (
                <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredFriends.map((friend) => (
                    <div
                      key={friend.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <Avatar
                          name={friend.fullName}
                          src={friend.avatarUrl}
                          size="md"
                          isOnline={friend.isOnline}
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                            {friend.fullName}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate font-mono">
                            @{friend.chatId}
                            {friend.mobileNumber ? ` · ${friend.mobileNumber}` : ''}
                          </div>
                          {friend.about && (
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {friend.about}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                        <button
                          type="button"
                          onClick={() => onStartChat(friend)}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0A7E5A] hover:bg-[#086A4B] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <MessageSquare className="w-4 h-4" />
                          <span>Message</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall(friend, 'AUDIO')}
                          aria-label={`Audio call ${friend.fullName}`}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Phone className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall(friend, 'VIDEO')}
                          aria-label={`Video call ${friend.fullName}`}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Video className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === friend.id}
                          onClick={() => handleRemoveFriend(friend)}
                          title="Remove friend"
                          aria-label={`Remove ${friend.fullName}`}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                        >
                          <UserMinus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === friend.id}
                          onClick={() => handleBlock(friend)}
                          title="Block user"
                          aria-label={`Block ${friend.fullName}`}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Ban className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: REQUESTS (INCOMING + OUTGOING) */}
          {activeTab === 'requests' && (
            <div className="space-y-6">
              <section className="space-y-3">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Incoming Requests ({incoming.length})
                </h2>
                {incoming.length === 0 ? (
                  <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 text-sm text-slate-500 dark:text-slate-400">
                    No pending incoming friend requests.
                  </div>
                ) : (
                  <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                    {incoming.map(({ request, user }) => (
                      <div
                        key={request.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <Avatar name={user.fullName} src={user.avatarUrl} size="md" />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {user.fullName}
                            </div>
                            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                              @{user.chatId}
                              {user.mobileNumber ? ` · ${user.mobileNumber}` : ''}
                            </div>
                            {request.note && (
                              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                                &ldquo;{request.note}&rdquo;
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                          <button
                            type="button"
                            disabled={busyId === request.id}
                            onClick={() => handleAccept(request.id, user.fullName)}
                            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0A7E5A] hover:bg-[#086A4B] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Check className="w-4 h-4" />
                            <span>Accept</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyId === request.id}
                            onClick={() => handleReject(request.id)}
                            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <X className="w-4 h-4" />
                            <span>Reject</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="space-y-3">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Sent Requests ({outgoing.length})
                </h2>
                {outgoing.length === 0 ? (
                  <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 text-sm text-slate-500 dark:text-slate-400">
                    No outgoing pending requests.
                  </div>
                ) : (
                  <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                    {outgoing.map(({ request, user }) => (
                      <div
                        key={request.id}
                        className="p-4 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <Avatar name={user.fullName} src={user.avatarUrl} size="md" />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {user.fullName}
                            </div>
                            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                              @{user.chatId} · Pending response
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={busyId === request.id}
                          onClick={() => handleReject(request.id)}
                          className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          Cancel Request
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 3: FIND PEOPLE / ADD FRIEND */}
          {activeTab === 'add' && (
            <div className="space-y-5">
              <form
                onSubmit={handleSearch}
                className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      Search by Unique Chat ID or Mobile Number
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Results respect each user&apos;s mobile discoverability privacy setting.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#19262E] rounded-lg">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'chatId', label: 'Chat ID' },
                        { id: 'mobile', label: 'Mobile' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSearchMode(m.id)}
                        className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                          searchMode === m.id
                            ? 'bg-white dark:bg-[#22323C] text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={
                        searchMode === 'chatId'
                          ? 'Enter Unique Chat ID (e.g. dev_r or @kabir_s)'
                          : searchMode === 'mobile'
                            ? 'Enter mobile number (e.g. +91 98204 77453)'
                            : 'Enter Unique Chat ID, mobile number, or name'
                      }
                      className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searching || !searchQuery.trim()}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0A7E5A] hover:bg-[#086A4B] disabled:opacity-50 text-white text-sm font-semibold whitespace-nowrap transition-colors"
                  >
                    {searching ? 'Searching...' : 'Search'}
                  </button>
                </div>

                <div>
                  <input
                    type="text"
                    value={requestNote}
                    onChange={(e) => setRequestNote(e.target.value)}
                    maxLength={240}
                    placeholder="Optional note to include with your friend request..."
                    className="w-full min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#19262E] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </form>

              {hasSearched && (
                <div className="space-y-3">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {searchResults.length}{' '}
                    {searchResults.length === 1 ? 'person found' : 'people found'}
                  </div>

                  {searchResults.length === 0 ? (
                    <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                      No accounts matched your search. Double-check the Unique Chat ID or full
                      mobile number.
                    </div>
                  ) : (
                    <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                      {searchResults.map(({ user, relationship, requestId }) => (
                        <div
                          key={user.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <Avatar
                              name={user.fullName}
                              src={user.avatarUrl}
                              size="md"
                              isOnline={user.isOnline}
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {user.fullName}
                              </div>
                              <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                                @{user.chatId}
                                {user.mobileNumber ? ` · ${user.mobileNumber}` : ''}
                              </div>
                              {user.about && (
                                <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                  {user.about}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                            {relationship === 'FRIENDS' && (
                              <button
                                type="button"
                                onClick={() => onStartChat(user)}
                                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0A7E5A] hover:bg-[#086A4B] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <MessageSquare className="w-4 h-4" />
                                <span>Message</span>
                              </button>
                            )}
                            {relationship === 'NONE' && (
                              <button
                                type="button"
                                disabled={busyId === user.id}
                                onClick={() => handleSendRequest(user)}
                                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0A7E5A] hover:bg-[#086A4B] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <UserPlus className="w-4 h-4" />
                                <span>Send Request</span>
                              </button>
                            )}
                            {relationship === 'OUTGOING_PENDING' && requestId && (
                              <button
                                type="button"
                                disabled={busyId === requestId}
                                onClick={() => handleReject(requestId)}
                                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                              >
                                Request Sent · Cancel
                              </button>
                            )}
                            {relationship === 'INCOMING_PENDING' && requestId && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === requestId}
                                  onClick={() => handleAccept(requestId, user.fullName)}
                                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0A7E5A] text-white text-xs font-semibold whitespace-nowrap"
                                >
                                  Accept
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === requestId}
                                  onClick={() => handleReject(requestId)}
                                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: BLOCKED */}
          {activeTab === 'blocked' && (
            <div className="space-y-3">
              {blocked.length === 0 ? (
                <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  You have not blocked any accounts.
                </div>
              ) : (
                <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                  {blocked.map((u) => (
                    <div key={u.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={u.fullName} src={u.avatarUrl} size="md" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {u.fullName}
                          </div>
                          <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            @{u.chatId}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() => handleUnblock(u)}
                        className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        Unblock
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
