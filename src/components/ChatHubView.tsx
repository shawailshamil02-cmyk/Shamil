import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCheck,
  Film,
  Image as ImageIcon,
  Lock,
  Maximize2,
  Mic,
  Phone,
  Pin,
  Reply,
  Send,
  Smile,
  Square,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { apiFetch, formatTimeShort, uploadMediaFile } from '../lib/api';
import { useAppPreferences } from '../lib/appPreferences';
import {
  CallKind,
  ChatMessage,
  ChatRoom,
  UserAccount,
  UserRole,
  ZOM_GROUP_AVATAR_MERCHANTS,
  ZOM_GROUP_AVATAR_PUBLIC,
} from '../types';

export interface ChatContact {
  id: string;
  fullName: string;
  businessName?: string;
  role: UserRole;
  location: string;
  phone: string;
  avatarUrl?: string;
}

interface ChatHubViewProps {
  currentUser: UserAccount;
  rooms: ChatRoom[];
  messages: ChatMessage[];
  contacts: ChatContact[];
  activeRoomId: string;
  onSelectRoom: (roomId: string) => void;
  onMessageCreated: (msg: ChatMessage) => void;
  onMessageUpdated: (msg: ChatMessage) => void;
  onRoomUpdated?: (room: ChatRoom) => void;
  onRoomRead?: (roomId: string) => void;
  onStartDirectChat: (targetUserId: string) => Promise<void> | void;
  onStartCall: (params: {
    roomId: string;
    roomTitle: string;
    isGroupCall: boolean;
    kind: CallKind;
    targetUserId?: string;
  }) => void;
}

const QUICK_EMOJIS = ['👍', '❤️', '😂', '🔥', '🙏'];
const COMPOSER_EMOJIS = [
  '👍',
  '❤️',
  '😂',
  '🔥',
  '🙏',
  '😍',
  '🎉',
  '💯',
  '🤝',
  '👌',
  '🥰',
  '✨',
  '📦',
  '🚚',
  '💰',
  '🌴',
];

export function ChatHubView({
  currentUser,
  rooms,
  messages,
  contacts,
  activeRoomId,
  onSelectRoom,
  onMessageCreated,
  onMessageUpdated,
  onRoomUpdated,
  onRoomRead,
  onStartDirectChat,
  onStartCall,
}: ChatHubViewProps) {
  const { tr } = useAppPreferences();
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const [showComposerEmojis, setShowComposerEmojis] = useState(false);
  const [expandedVideoUrl, setExpandedVideoUrl] = useState<string | null>(null);
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'list' | 'thread'>('list');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const prevActiveRoomRef = useRef<string>(activeRoomId);

  const visibleRooms = useMemo(() => {
    return rooms.filter((r) => {
      if (r.type === 'merchants_only' && currentUser.role !== 'merchant' && currentUser.role !== 'admin') {
        return false;
      }
      return true;
    });
  }, [rooms, currentUser.role]);

  const groupRooms = useMemo(
    () => visibleRooms.filter((r) => r.type !== 'direct'),
    [visibleRooms]
  );

  const directRooms = useMemo(
    () => visibleRooms.filter((r) => r.type === 'direct'),
    [visibleRooms]
  );

  const activeRoom = visibleRooms.find((r) => r.id === activeRoomId) || visibleRooms[0];

  useEffect(() => {
    if (prevActiveRoomRef.current !== activeRoomId) {
      prevActiveRoomRef.current = activeRoomId;
      if (activeRoomId) setMobilePane('thread');
    }
  }, [activeRoomId]);

  const roomMessages = useMemo(() => {
    if (!activeRoom) return [];
    return messages.filter((m) => m.roomId === activeRoom.id);
  }, [messages, activeRoom]);

  const pinnedMessages = useMemo(
    () => roomMessages.filter((m) => m.pinned && !m.deleted),
    [roomMessages]
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [roomMessages.length, activeRoom?.id]);

  // Mark incoming messages as read when viewing the thread
  useEffect(() => {
    if (!activeRoom) return;
    const hasUnread = roomMessages.some(
      (m) => m.senderId !== currentUser.id && !(m.readBy || []).includes(currentUser.id)
    );
    if (!hasUnread) return;
    apiFetch(`/api/chats/${activeRoom.id}/read`, { method: 'POST' })
      .then(() => {
        onRoomRead?.(activeRoom.id);
      })
      .catch(() => {});
  }, [activeRoom?.id, roomMessages, currentUser.id, onRoomRead]);

  const handleOpenGroup = (roomId: string) => {
    onSelectRoom(roomId);
    setMobilePane('thread');
  };

  const handleOpenMemberChat = async (memberId: string) => {
    await onStartDirectChat(memberId);
    setMobilePane('thread');
  };

  const getGroupAvatarUrl = (room: ChatRoom) =>
    room.avatarUrl ||
    (room.type === 'merchants_only' ? ZOM_GROUP_AVATAR_MERCHANTS : ZOM_GROUP_AVATAR_PUBLIC);

  const activeDirectContact = useMemo(() => {
    if (!activeRoom || activeRoom.type !== 'direct') return null;
    const otherId = activeRoom.participants.find((id) => id !== currentUser.id);
    return otherId ? contacts.find((c) => c.id === otherId) || null : null;
  }, [activeRoom, contacts, currentUser.id]);

  const handleGroupAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeRoom || activeRoom.type === 'direct') return;
    setUploadProgress(1);
    try {
      const url = await uploadMediaFile(
        file,
        undefined,
        (pct) => setUploadProgress(pct),
        tr('Picha ya Kundi', 'Group Photo')
      );
      const res = await apiFetch<{ room: ChatRoom }>(`/api/chats/${activeRoom.id}/avatar`, {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: url }),
      });
      onRoomUpdated?.(res.room);
    } finally {
      setTimeout(() => setUploadProgress(null), 1200);
      e.target.value = '';
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !text.trim()) return;
    setSending(true);
    try {
      const res = await apiFetch<{ message: ChatMessage }>(`/api/chats/${activeRoom.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          text: text.trim(),
          mediaType: 'none',
          replyToId: replyTo?.id,
        }),
      });
      onMessageCreated(res.message);
      setText('');
      setReplyTo(null);
      setShowComposerEmojis(false);
    } finally {
      setSending(false);
    }
  };

  const handleFileAttachment = async (
    e: React.ChangeEvent<HTMLInputElement>,
    mediaType: 'image' | 'video'
  ) => {
    const file = e.target.files?.[0];
    if (!file || !activeRoom) return;
    setSending(true);
    setUploadProgress(1);
    try {
      const url = await uploadMediaFile(
        file,
        undefined,
        (pct) => setUploadProgress(pct),
        mediaType === 'video' ? tr('Video ya Chating', 'Chat Video') : tr('Picha ya Chating', 'Chat Photo')
      );
      const res = await apiFetch<{ message: ChatMessage }>(`/api/chats/${activeRoom.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          text: text.trim(),
          mediaType,
          mediaUrl: url,
          replyToId: replyTo?.id,
        }),
      });
      onMessageCreated(res.message);
      setText('');
      setReplyTo(null);
    } finally {
      setSending(false);
      setTimeout(() => setUploadProgress(null), 1200);
      e.target.value = '';
    }
  };

  const startVoiceRecording = async () => {
    if (!activeRoom) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 100) return;
        setSending(true);
        setUploadProgress(1);
        try {
          const url = await uploadMediaFile(
            blob,
            blob.type,
            (pct) => setUploadProgress(pct),
            tr('Ujumbe wa Sauti', 'Voice Note')
          );
          const res = await apiFetch<{ message: ChatMessage }>(`/api/chats/${activeRoom.id}/messages`, {
            method: 'POST',
            body: JSON.stringify({
              text: '',
              mediaType: 'voice',
              mediaUrl: url,
              replyToId: replyTo?.id,
            }),
          });
          onMessageCreated(res.message);
          setReplyTo(null);
        } finally {
          setSending(false);
          setTimeout(() => setUploadProgress(null), 1200);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setCallNotice(tr('Ruhusa ya maikrofoni haijapatikana kwenye kifaa chako.', 'Microphone permission unavailable.'));
    }
  };

  const stopVoiceRecording = () => {
    mediaRecorderRef.current?.stop();
    setRecording(false);
  };

  const handleMessageAction = async (
    msg: ChatMessage,
    action: 'delete' | 'pin' | 'react',
    emoji?: string
  ) => {
    if (!activeRoom) return;
    const res = await apiFetch<{ message: ChatMessage }>(
      `/api/chats/${activeRoom.id}/messages/${msg.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ action, emoji }),
      }
    );
    onMessageUpdated(res.message);
    if (action !== 'react') setSelectedMessageId(null);
  };

  const triggerCall = (kind: CallKind) => {
    if (!activeRoom) return;
    const isGroup = activeRoom.type !== 'direct';
    if (isGroup && currentUser.role !== 'admin') {
      setCallNotice(
        tr(
          'Kwenye magroup ni Admin pekee ndiye anaweza kuanzisha simu au video call.',
          'Only Admin can initiate group calls.'
        )
      );
      return;
    }
    setCallNotice(null);
    const targetUserId =
      activeRoom.type === 'direct'
        ? activeRoom.participants.find((id) => id !== currentUser.id)
        : undefined;
    onStartCall({
      roomId: activeRoom.id,
      roomTitle: activeRoom.title,
      isGroupCall: isGroup,
      kind,
      targetUserId,
    });
  };

  const roleBadgeLabel = (role: UserRole) =>
    role === 'admin'
      ? 'Admin ZOM'
      : role === 'merchant'
        ? tr('Mfanyabiashara', 'Merchant')
        : role === 'driver'
          ? tr('Dereva Delivery', 'Driver')
          : tr('Mteja', 'Customer');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-[calc(100vh-11rem)] min-h-[540px]">
      {/* Directory Sidebar: Magroup & Wanachama */}
      <aside
        className={`${
          mobilePane === 'list' ? 'flex' : 'hidden lg:flex'
        } lg:col-span-4 bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl flex-col overflow-hidden`}
      >
        <div className="p-4 bg-[#075E54] text-white">
          <h2 className="text-base font-bold">ZOM Chating</h2>
          <p className="text-[11px] text-emerald-100">
            {tr('Chagua Group au Mwanachama kuanza chati', 'Select a Group or Member to chat')}
          </p>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-stone-100 dark:divide-slate-800">
          {/* Magroup Section */}
          <div className="px-4 py-2 bg-stone-50 dark:bg-slate-900/70 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {tr('Magroup (Groups)', 'Groups')} ({groupRooms.length})
          </div>

          {groupRooms.map((room) => {
            const active = activeRoom?.id === room.id;
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => handleOpenGroup(room.id)}
                className={`w-full text-left p-3.5 transition-colors flex items-center gap-3 ${
                  active ? 'bg-emerald-50/70 dark:bg-emerald-950/40' : 'hover:bg-stone-50 dark:hover:bg-slate-900/60'
                }`}
              >
                <div className="relative shrink-0">
                  <img
                    src={getGroupAvatarUrl(room)}
                    alt={room.title}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border-2 border-[#075E54]/30 dark:border-emerald-500/40 bg-white"
                  />
                  {room.type === 'merchants_only' && (
                    <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-amber-500 text-white flex items-center justify-center border border-white dark:border-slate-900">
                      <Lock className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-[#072540] dark:text-white truncate">{room.title}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{room.subtitle}</div>
                </div>
              </button>
            );
          })}

          {/* Wanachama Section */}
          <div className="px-4 py-2 bg-stone-50 dark:bg-slate-900/70 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {tr('Wanachama (Members)', 'Members')} ({contacts.length})
          </div>

          {contacts.length === 0 ? (
            <div className="p-5 text-center text-xs text-slate-500 dark:text-slate-400">
              {tr('Hakuna wanachama wengine waliosajiliwa bado.', 'No other registered members yet.')}
            </div>
          ) : (
            contacts.map((c) => {
              const matchingDm = directRooms.find((r) => r.participants.includes(c.id));
              const active = Boolean(matchingDm && activeRoom?.id === matchingDm.id);
              const displayName = c.businessName || c.fullName;

              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleOpenMemberChat(c.id)}
                  className={`w-full text-left p-3.5 transition-colors flex items-center gap-3 ${
                    active ? 'bg-emerald-50/70 dark:bg-emerald-950/40' : 'hover:bg-stone-50 dark:hover:bg-slate-900/60'
                  }`}
                >
                  {c.avatarUrl ? (
                    <img
                      src={c.avatarUrl}
                      alt={displayName}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full object-cover border border-stone-200 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-950 text-[#075E54] dark:text-emerald-300 font-bold text-xs flex items-center justify-center shrink-0">
                      {displayName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-[#072540] dark:text-white truncate">
                      {displayName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {roleBadgeLabel(c.role)} · {c.location}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Active Chat Thread */}
      <section
        className={`${
          mobilePane === 'thread' ? 'flex' : 'hidden lg:flex'
        } lg:col-span-8 bg-[#EFEAE2] dark:bg-[#0B141A] border border-stone-200 dark:border-slate-800 rounded-3xl flex-col overflow-hidden`}
      >
        {activeRoom && (
          <>
            <div className="px-3.5 sm:px-5 py-3.5 bg-[#075E54] dark:bg-[#1F2C34] text-white flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobilePane('list')}
                  className="lg:hidden w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
                  aria-label={tr('Rudi kwenye orodha', 'Back to list')}
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                {activeRoom.type !== 'direct' ? (
                  <div className="relative shrink-0">
                    <img
                      src={getGroupAvatarUrl(activeRoom)}
                      alt={activeRoom.title}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full object-cover border border-white/40 bg-white"
                    />
                    {currentUser.role === 'admin' && (
                      <label
                        title={tr('Badili Picha ya Kundi', 'Change Group Photo')}
                        className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#0070F3] text-white flex items-center justify-center cursor-pointer shadow-xs border border-white"
                      >
                        <Camera className="w-2.5 h-2.5" />
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleGroupAvatarUpload}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                ) : activeDirectContact?.avatarUrl ? (
                  <img
                    src={activeDirectContact.avatarUrl}
                    alt={activeRoom.title}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover border border-white/40 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-white/20 text-white font-bold text-xs flex items-center justify-center shrink-0">
                    {activeRoom.title.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold truncate">{activeRoom.title}</h3>
                  <p className="text-[11px] text-emerald-100 truncate">
                    {activeRoom.type !== 'direct' && currentUser.role !== 'admin'
                      ? tr('Simu kwenye magroup huanzishwa na Admin pekee', 'Only Admin starts group calls')
                      : activeRoom.subtitle}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => triggerCall('voice')}
                  title="Voice Call"
                  className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                    activeRoom.type !== 'direct' && currentUser.role !== 'admin'
                      ? 'bg-white/10 text-white/40 cursor-not-allowed'
                      : 'bg-white/15 text-white hover:bg-white/25'
                  }`}
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => triggerCall('video')}
                  title="Video Call"
                  className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                    activeRoom.type !== 'direct' && currentUser.role !== 'admin'
                      ? 'bg-white/10 text-white/40 cursor-not-allowed'
                      : 'bg-white/15 text-white hover:bg-white/25'
                  }`}
                >
                  <Video className="w-4 h-4" />
                </button>
              </div>
            </div>

            {callNotice && (
              <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between">
                <span>{callNotice}</span>
                <button type="button" onClick={() => setCallNotice(null)}>
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {pinnedMessages.length > 0 && (
              <div className="px-4 py-2 bg-white/90 dark:bg-[#1F2C34] border-b border-stone-200 dark:border-slate-700 text-xs text-[#075E54] dark:text-emerald-300 flex items-center gap-2">
                <Pin className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate font-semibold">
                  Pinned ({pinnedMessages[pinnedMessages.length - 1].senderName}):{' '}
                  {pinnedMessages[pinnedMessages.length - 1].text || '[Media]'}
                </span>
              </div>
            )}

            {/* Messages Feed (Sender = Right, Receiver = Left) */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-2.5">
              {roomMessages.map((msg) => {
                const isMine = msg.senderId === currentUser.id;
                const isSelected = selectedMessageId === msg.id;
                const canDelete = isMine || currentUser.role === 'admin';
                const isReadByRecipient = Boolean(
                  msg.readBy?.some((readerId) => readerId !== currentUser.id)
                );

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      onClick={() => setSelectedMessageId(isSelected ? null : msg.id)}
                      className={`max-w-[85%] sm:max-w-[70%] rounded-2xl px-3.5 py-2 cursor-pointer shadow-xs transition-all ${
                        isMine
                          ? 'bg-[#D9FDD3] dark:bg-[#005C4B] text-slate-900 dark:text-white rounded-tr-xs'
                          : 'bg-white dark:bg-[#202C33] text-slate-900 dark:text-slate-100 rounded-tl-xs'
                      }`}
                    >
                      {!isMine && (
                        <div className="text-[11px] font-bold text-[#075E54] dark:text-emerald-400 mb-0.5 flex items-center gap-1.5">
                          <span>{msg.senderName}</span>
                          {msg.senderRole === 'admin' && (
                            <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                              · Admin
                            </span>
                          )}
                        </div>
                      )}

                      {msg.replyPreview && !msg.deleted && (
                        <div className="mb-1.5 p-2 rounded-xl text-xs bg-black/5 dark:bg-black/25 border-l-2 border-[#075E54] dark:border-emerald-400 text-slate-700 dark:text-slate-200">
                          <div className="font-semibold text-[#075E54] dark:text-emerald-400">
                            {msg.replyPreview.senderName}
                          </div>
                          <div className="truncate">{msg.replyPreview.text}</div>
                        </div>
                      )}

                      {msg.deleted ? (
                        <p className="text-xs italic text-slate-500 dark:text-slate-400">
                          {tr('Ujumbe huu umefutwa', 'This message was deleted')}
                        </p>
                      ) : (
                        <>
                          {msg.mediaType === 'image' && msg.mediaUrl && (
                            <img
                              src={msg.mediaUrl}
                              alt="Picha"
                              referrerPolicy="no-referrer"
                              className="rounded-xl max-h-60 object-cover mb-1.5"
                            />
                          )}
                          {msg.mediaType === 'video' && msg.mediaUrl && (
                            <div className="relative mb-1.5 group">
                              <video
                                src={msg.mediaUrl}
                                controls
                                playsInline
                                preload="metadata"
                                className="rounded-xl max-h-64 w-full bg-black"
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setExpandedVideoUrl(msg.mediaUrl || null);
                                }}
                                className="mt-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/65 text-white text-[11px] font-semibold hover:bg-black/85"
                              >
                                <Maximize2 className="w-3 h-3" />
                                {tr('Kuza Video (Full Screen)', 'Expand Video')}
                              </button>
                            </div>
                          )}
                          {msg.mediaType === 'voice' && msg.mediaUrl && (
                            <audio src={msg.mediaUrl} controls className="max-w-full mb-1 h-9" />
                          )}
                          {msg.text && <p className="text-sm whitespace-pre-wrap break-words">{msg.text}</p>}
                        </>
                      )}

                      <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-500 dark:text-slate-300/80">
                        {msg.pinned && <Pin className="w-2.5 h-2.5 text-[#075E54] dark:text-emerald-400" />}
                        <span>{formatTimeShort(msg.createdAt)}</span>
                        {isMine && !msg.deleted && (
                          <CheckCheck
                            className={`w-3.5 h-3.5 ${
                              isReadByRecipient ? 'text-[#34B7F1]' : 'text-slate-400 dark:text-slate-400'
                            }`}
                          />
                        )}
                      </div>
                    </div>

                    {Object.keys(msg.reactions || {}).length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1 px-1">
                        {Object.entries(msg.reactions).map(([emoji, users]) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => handleMessageAction(msg, 'react', emoji)}
                            className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs inline-flex items-center gap-1 shadow-xs"
                          >
                            <span>{emoji}</span>
                            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                              {users.length}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {isSelected && !msg.deleted && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1 bg-white dark:bg-[#202C33] border border-stone-200 dark:border-slate-700 rounded-xl p-1.5 shadow-sm">
                        {QUICK_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => handleMessageAction(msg, 'react', em)}
                            className="w-8 h-8 rounded-lg hover:bg-stone-100 dark:hover:bg-slate-700 text-sm flex items-center justify-center"
                          >
                            {em}
                          </button>
                        ))}
                        <span className="w-px h-5 bg-stone-200 dark:bg-slate-700 mx-0.5" />
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTo(msg);
                            setSelectedMessageId(null);
                          }}
                          className="px-2.5 py-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                        >
                          <Reply className="w-3.5 h-3.5" /> {tr('Jibu', 'Reply')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMessageAction(msg, 'pin')}
                          className="px-2.5 py-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                        >
                          <Pin className="w-3.5 h-3.5" /> {msg.pinned ? tr('Bandua', 'Unpin') : 'Pin'}
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleMessageAction(msg, 'delete')}
                            className="px-2.5 py-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-semibold text-red-600 dark:text-red-400 inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> {tr('Futa', 'Delete')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {replyTo && (
              <div className="px-4 py-2 bg-white dark:bg-[#1F2C34] border-t border-stone-200 dark:border-slate-700 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <span className="font-bold text-[#075E54] dark:text-emerald-400">
                    {tr('Unajibu', 'Replying to')} {replyTo.senderName}:{' '}
                  </span>
                  <span className="text-slate-600 dark:text-slate-300 truncate">
                    {replyTo.text || `[${replyTo.mediaType}]`}
                  </span>
                </div>
                <button type="button" onClick={() => setReplyTo(null)}>
                  <X className="w-4 h-4 text-slate-500 dark:text-slate-300" />
                </button>
              </div>
            )}

            {uploadProgress !== null && (
              <div className="px-4 py-2 bg-white dark:bg-[#1F2C34] border-t border-stone-200 dark:border-slate-700 space-y-1">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-[#075E54] dark:text-emerald-400">
                    {uploadProgress >= 100
                      ? tr('Upakiaji umekamilika!', 'Upload complete!')
                      : tr('Inapakia faili...', 'Uploading media...')}
                  </span>
                  <span className="font-mono text-[#072540] dark:text-white">{uploadProgress}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-stone-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-150 ${
                      uploadProgress >= 100 ? 'bg-emerald-500' : 'bg-[#0070F3]'
                    }`}
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            {showComposerEmojis && (
              <div className="px-3 py-2.5 bg-white dark:bg-[#1F2C34] border-t border-stone-200 dark:border-slate-700 flex flex-wrap gap-1.5">
                {COMPOSER_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setText((prev) => prev + em)}
                    className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-lg flex items-center justify-center"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={handleSendText}
              className="p-2.5 sm:p-3 bg-[#F0F2F5] dark:bg-[#1F2C34] border-t border-stone-200 dark:border-slate-800 flex items-center gap-1.5 sm:gap-2"
            >
              <button
                type="button"
                onClick={() => setShowComposerEmojis((v) => !v)}
                title={tr('Emoji', 'Emojis')}
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                  showComposerEmojis
                    ? 'bg-[#075E54] text-white border-[#075E54]'
                    : 'bg-white dark:bg-slate-800 border-stone-200 dark:border-slate-700 text-slate-600 dark:text-slate-200'
                }`}
              >
                <Smile className="w-4 h-4" />
              </button>

              <label
                title={tr('Tuma Picha', 'Send Photo')}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white dark:bg-slate-800 border border-stone-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-200 cursor-pointer shrink-0"
              >
                <ImageIcon className="w-4 h-4" />
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleFileAttachment(e, 'image')}
                  className="hidden"
                />
              </label>

              <label
                title={tr('Tuma Video', 'Send Video')}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white dark:bg-slate-800 border border-stone-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-200 cursor-pointer shrink-0"
              >
                <Film className="w-4 h-4" />
                <input
                  type="file"
                  accept="video/mp4,video/webm"
                  onChange={(e) => handleFileAttachment(e, 'video')}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={recording ? stopVoiceRecording : startVoiceRecording}
                title={recording ? tr('Simamisha na Tuma Sauti', 'Stop & Send Voice') : tr('Rekodi Sauti', 'Record Voice')}
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  recording
                    ? 'bg-red-600 text-white'
                    : 'bg-white dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-slate-600 dark:text-slate-200'
                }`}
              >
                {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={recording ? tr('Inarekodi sauti...', 'Recording...') : tr('Andika ujumbe...', 'Message...')}
                disabled={recording}
                className="flex-1 px-3.5 sm:px-4 py-2.5 rounded-full bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#075E54] min-w-0"
              />

              <button
                type="submit"
                disabled={sending || !text.trim() || recording}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#075E54] text-white flex items-center justify-center hover:bg-[#064e46] disabled:opacity-50 shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </>
        )}
      </section>

      {/* Expandable Full-Screen Chat Video Modal */}
      {expandedVideoUrl && (
        <div
          onClick={() => setExpandedVideoUrl(null)}
          className="fixed inset-0 z-50 bg-black/92 backdrop-blur-sm flex flex-col items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setExpandedVideoUrl(null)}
            className="self-end mb-3 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
            aria-label={tr('Funga Video', 'Close Video')}
          >
            <X className="w-5 h-5" />
          </button>
          <video
            src={expandedVideoUrl}
            controls
            autoPlay
            playsInline
            onClick={(e) => e.stopPropagation()}
            className="max-h-[84vh] max-w-full rounded-2xl bg-black shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
