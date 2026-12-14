import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Link2, Radio, RefreshCw, Send, StopCircle, Video } from 'lucide-react';
import { apiFetch, formatTimeShort } from '../lib/api';
import { useAppPreferences } from '../lib/appPreferences';
import { LiveSession, UserAccount } from '../types';

interface LiveStreamViewProps {
  currentUser: UserAccount;
  liveSession: LiveSession | null;
  onLiveUpdated: (session: LiveSession | null) => void;
  onLiveComment: (comment: LiveSession['comments'][number]) => void;
}

export function LiveStreamView({
  currentUser,
  liveSession,
  onLiveUpdated,
  onLiveComment,
}: LiveStreamViewProps) {
  const { tr } = useAppPreferences();
  const [mode, setMode] = useState<'device' | 'link'>('device');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [externalUrl, setExternalUrl] = useState('');
  const [title, setTitle] = useState('Zanzibar Online Market Live');
  const [description, setDescription] = useState('Matangazo ya moja kwa moja kutoka kwa Admin wa ZOM.');
  const [commentText, setCommentText] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const startDeviceCamera = async (camMode: 'user' | 'environment') => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: camMode },
        audio: true,
      });
      streamRef.current = stream;
      if (previewVideoRef.current) {
        previewVideoRef.current.srcObject = stream;
      }
    } catch {
      // Fallback gracefully if device lacks requested camera
    }
  };

  const handleSwitchCamera = async () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    await startDeviceCamera(next);
  };

  const handleStartLive = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      if (mode === 'device') {
        await startDeviceCamera(facingMode);
      }
      const res = await apiFetch<{ liveSession: LiveSession }>('/api/live/start', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          mode,
          externalUrl: mode === 'link' ? externalUrl.trim() : undefined,
        }),
      });
      onLiveUpdated(res.liveSession);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Imeshindwa kuanzisha Live.', 'Failed to start live.'));
    } finally {
      setBusy(false);
    }
  };

  const handleStopLive = async () => {
    setBusy(true);
    try {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      const res = await apiFetch<{ liveSession: LiveSession | null }>('/api/live/stop', {
        method: 'POST',
      });
      onLiveUpdated(res.liveSession);
    } finally {
      setBusy(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    const res = await apiFetch<{ comment: LiveSession['comments'][number] }>('/api/live/comment', {
      method: 'POST',
      body: JSON.stringify({ text: commentText.trim() }),
    });
    onLiveComment(res.comment);
    setCommentText('');
  };

  const isLiveActive = Boolean(liveSession && liveSession.active);
  const cardClass = 'bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl';
  const inputClass =
    'w-full px-4 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#072540] dark:text-white">ZOM Live Broadcast</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {tr(
              'Matangazo ya moja kwa moja kwa Wafanyabiashara, Madereva na Wateja wote (Admin pekee ndiye anaanzisha).',
              'Live broadcast for merchants, drivers, and customers (started by Admin).'
            )}
          </p>
        </div>
        {currentUser.role === 'admin' && isLiveActive && (
          <div className="flex flex-wrap items-center gap-2">
            {liveSession?.mode === 'device' && (
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-[#101B2D] text-slate-800 dark:text-white text-xs font-semibold inline-flex items-center gap-2 min-h-[40px]"
              >
                <RefreshCw className="w-4 h-4 text-[#0070F3]" />
                {tr('Badili Kamera', 'Switch Camera')} ({facingMode === 'environment' ? tr('Nyuma', 'Back') : tr('Mbele', 'Front')})
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={handleStopLive}
              className="px-4 py-2.5 rounded-xl bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-2 hover:bg-red-700 min-h-[40px]"
            >
              <StopCircle className="w-4 h-4" />
              {tr('Simamisha Live', 'End Live')}
            </button>
          </div>
        )}
      </div>

      {currentUser.role === 'admin' && !isLiveActive && (
        <form onSubmit={handleStartLive} className={`max-w-xl ${cardClass} p-5 sm:p-6 space-y-4`}>
          <div className="flex items-center gap-2 text-[#072540] dark:text-white font-bold">
            <Radio className="w-5 h-5 text-red-600" />
            {tr('Anzisha Matangazo ya Live (Admin)', 'Start Live Broadcast (Admin)')}
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-stone-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setMode('device')}
              className={`py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
                mode === 'device'
                  ? 'bg-white dark:bg-slate-900 text-[#072540] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              {tr('Kamera ya Kifaa', 'Device Camera')}
            </button>
            <button
              type="button"
              onClick={() => setMode('link')}
              className={`py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
                mode === 'link'
                  ? 'bg-white dark:bg-slate-900 text-[#0070F3] shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              {tr('Weka Link ya Live', 'Stream Link')}
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {mode === 'device' ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Chagua Kamera ya Kutumia', 'Select Camera')}
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setFacingMode('user')}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-semibold ${
                    facingMode === 'user'
                      ? 'border-[#0070F3] bg-sky-50 dark:bg-sky-950/60 text-[#072540] dark:text-sky-300'
                      : 'border-stone-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tr('Kamera ya Mbele (Selfie)', 'Front Camera')}
                </button>
                <button
                  type="button"
                  onClick={() => setFacingMode('environment')}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-semibold ${
                    facingMode === 'environment'
                      ? 'border-[#0070F3] bg-sky-50 dark:bg-sky-950/60 text-[#072540] dark:text-sky-300'
                      : 'border-stone-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tr('Kamera ya Nyuma', 'Rear Camera')}
                </button>
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Link ya Live Stream (https://...)', 'Live Stream Link')}
              </label>
              <input
                type="url"
                required
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="https://youtube.com/live/..."
                className={inputClass}
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {tr('Kichwa cha Live', 'Live Title')}
            </label>
            <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {tr('Maelezo', 'Description')}
            </label>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 inline-flex items-center justify-center gap-2 min-h-[44px]"
          >
            <Video className="w-4 h-4" />
            {busy ? tr('Inaanzisha...', 'Starting...') : tr('Anzisha Live Sasa kwa Wote', 'Go Live Now')}
          </button>
        </form>
      )}

      {isLiveActive && liveSession ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-slate-950 rounded-3xl overflow-hidden border border-stone-200 dark:border-slate-800">
            <div className="relative aspect-video bg-slate-900 flex items-center justify-center">
              {liveSession.mode === 'link' && liveSession.externalUrl ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-white p-6 text-center space-y-4">
                  <Radio className="w-12 h-12 text-red-500" />
                  <div className="text-lg font-bold">{liveSession.title}</div>
                  <p className="text-xs text-slate-300 max-w-md">{liveSession.description}</p>
                  <a
                    href={liveSession.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-5 py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold inline-flex items-center gap-2"
                  >
                    {tr('Fungua Matangazo ya Live', 'Open Live Broadcast')}
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              ) : (
                <>
                  <video
                    ref={previewVideoRef}
                    autoPlay
                    muted={currentUser.role === 'admin'}
                    playsInline
                    className="w-full h-full object-cover"
                  />
                  {!streamRef.current && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-white p-6 text-center space-y-2">
                      <Radio className="w-10 h-10 text-red-500" />
                      <div className="text-lg font-bold">{liveSession.title}</div>
                      <p className="text-xs text-slate-300 max-w-md">{liveSession.description}</p>
                    </div>
                  )}
                </>
              )}
              <div className="absolute top-4 left-4 bg-red-600 text-white px-3 py-1 rounded-lg text-xs font-bold tracking-wide">
                LIVE · {liveSession.hostName}
              </div>
            </div>
            <div className="p-5 bg-white dark:bg-[#101B2D] border-t border-stone-200 dark:border-slate-800">
              <h2 className="text-lg font-bold text-[#072540] dark:text-white">{liveSession.title}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{liveSession.description}</p>
            </div>
          </div>

          <div className={`lg:col-span-4 ${cardClass} flex flex-col h-[460px] overflow-hidden`}>
            <div className="p-4 border-b border-stone-100 dark:border-slate-800 font-bold text-sm text-[#072540] dark:text-white">
              {tr('Maoni ya Moja kwa Moja', 'Live Comments')} ({liveSession.comments.length})
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-stone-50 dark:bg-slate-900">
              {liveSession.comments.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8">
                  {tr('Kuwa wa kwanza kuandika maoni...', 'Be the first to comment...')}
                </p>
              ) : (
                liveSession.comments.map((c) => (
                  <div
                    key={c.id}
                    className="bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-xl p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#072540] dark:text-white">{c.userName}</span>
                      <span className="text-[10px] text-slate-400">{formatTimeShort(c.createdAt)}</span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-200 mt-1">{c.text}</p>
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={handlePostComment}
              className="p-3 border-t border-stone-200 dark:border-slate-800 flex items-center gap-2"
            >
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={tr('Andika maoni kwenye Live...', 'Comment on live...')}
                className="flex-1 px-3.5 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs focus:outline-none focus:border-[#0070F3]"
              />
              <button
                type="submit"
                className="w-9 h-9 rounded-xl bg-[#0070F3] text-white flex items-center justify-center shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      ) : (
        currentUser.role !== 'admin' && (
          <div className={`${cardClass} p-10 text-center space-y-2`}>
            <Radio className="w-9 h-9 text-slate-400 mx-auto" />
            <h2 className="text-lg font-bold text-[#072540] dark:text-white">
              {tr('Hakuna Live Inayoendelea Sasa', 'No Live Stream Active')}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {tr(
                'Admin atakapoanzisha matangazo ya Live utapokea taarifa na kuweza kutazama moja kwa moja hapa.',
                'When Admin starts a Live stream, you will be notified and can watch right here.'
              )}
            </p>
          </div>
        )
      )}
    </div>
  );
}
