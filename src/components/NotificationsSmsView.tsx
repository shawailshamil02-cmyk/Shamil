import React, { useState } from 'react';
import { Bell, BellRing, CheckCheck, ChevronRight, MessageSquareText, Trash2, Volume2 } from 'lucide-react';
import { apiFetch, formatTimeShort } from '../lib/api';
import { useAppPreferences } from '../lib/appPreferences';
import { playNotificationChime, requestOutsideNotifications } from '../lib/notifications';
import { NotificationItem } from '../types';

interface NotificationsSmsViewProps {
  notifications: NotificationItem[];
  onNotificationRead: (id: string) => void;
  onNotificationDeleted: (id: string) => void;
  onNavigateTarget: (targetTab: string) => void;
}

export function NotificationsSmsView({
  notifications,
  onNotificationRead,
  onNotificationDeleted,
  onNavigateTarget,
}: NotificationsSmsViewProps) {
  const { tr } = useAppPreferences();
  const [filter, setFilter] = useState<'all' | 'notification' | 'sms'>('all');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [permStatus, setPermStatus] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [permFeedback, setPermFeedback] = useState<string | null>(null);

  const filtered = notifications.filter((n) => (filter === 'all' ? true : n.channel === filter));

  const handleRequestNotifications = async () => {
    const res = await requestOutsideNotifications();
    setPermStatus(res);
    playNotificationChime();
    if (res === 'granted') {
      setPermFeedback(
        tr(
          'Taarifa zimekubaliwa! Utapokea notification hata ukiwa nje ya app.',
          'Notifications enabled! You will receive alerts outside the app.'
        )
      );
    } else if (res === 'denied') {
      setPermFeedback(
        tr(
          'Umekataa ruhusa kwenye kivinjari. Fungua Settings za kivinjari kuruhusu Notifications.',
          'Browser permission denied. Allow Notifications in your browser site settings.'
        )
      );
    } else if (res === 'unsupported') {
      setPermFeedback(
        tr(
          'Kifaa au kivinjari hiki hakitumii Notification za nje, lakini utapata taarifa na sauti ndani ya app.',
          'Outside notifications are unsupported in this browser; in-app alerts and chime remain active.'
        )
      );
    }
  };

  const handleOpenNotification = async (item: NotificationItem) => {
    if (!item.read) {
      await apiFetch(`/api/notifications/${item.id}/read`, { method: 'PATCH' }).catch(() => {});
      onNotificationRead(item.id);
    }
    if (item.targetTab) {
      onNavigateTarget(item.targetTab);
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setDeletingId(id);
    try {
      await apiFetch(`/api/notifications/${id}`, { method: 'DELETE' });
      onNotificationDeleted(id);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#072540] dark:text-white">
            {tr('Taarifa & Ujumbe wa SMS', 'Notifications & SMS')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {tr(
              'Kubali notification za kifaa ili upokee taarifa mpya muda wote, au bonyeza ujumbe kufungua sehemu husika.',
              'Accept device notifications to receive instant updates, or tap an alert to open its section.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-slate-800 rounded-xl w-fit">
          {(['all', 'sms', 'notification'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                filter === f
                  ? 'bg-white dark:bg-slate-900 text-[#072540] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {f === 'all' ? tr('Zote', 'All') : f === 'sms' ? 'SMS' : 'Notifications'}
            </button>
          ))}
        </div>
      </div>

      {/* Explicit Notification Opt-In Card */}
      <div className="bg-white dark:bg-[#101B2D] border border-sky-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              permStatus === 'granted'
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600'
                : 'bg-sky-50 dark:bg-sky-950/60 text-[#0070F3]'
            }`}
          >
            <BellRing className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-[#072540] dark:text-white">
              {permStatus === 'granted'
                ? tr('Notification Zimewashwa Kwenye Kifaa Chako', 'Device Notifications Enabled')
                : tr('Kubali Notification za ZOM', 'Allow ZOM Notifications')}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {tr(
                'Pata mlio na taarifa za oda, malipo, bidhaa mpya za Admin na ujumbe hata ukiwa nje ya app.',
                'Get real-time sound and alerts for orders, payments, Admin updates, and chats.'
              )}
            </p>
            {permFeedback && (
              <p className="text-xs font-semibold text-[#0070F3] dark:text-sky-400">{permFeedback}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {permStatus === 'granted' ? (
            <button
              type="button"
              onClick={handleRequestNotifications}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 min-h-[40px]"
            >
              <Volume2 className="w-4 h-4" />
              {tr('Jaribu Mlio wa Notification', 'Test Alert Sound')}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRequestNotifications}
              className="px-4 py-2.5 rounded-xl bg-[#0070F3] hover:bg-[#005ad1] text-white text-xs font-bold inline-flex items-center gap-1.5 min-h-[40px]"
            >
              <BellRing className="w-4 h-4" />
              {tr('Kubali Notification', 'Accept Notifications')}
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl p-10 text-center space-y-2">
          <Bell className="w-9 h-9 text-slate-400 mx-auto" />
          <h2 className="text-lg font-bold text-[#072540] dark:text-white">
            {tr('Hakuna Taarifa Bado', 'No Notifications Yet')}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {tr(
              'Ujumbe wa SMS na taarifa mpya zitaonekana hapa pindi tu utakaponunua au kupokea sasisho.',
              'SMS alerts and marketplace updates will appear here.'
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <div
              key={item.id}
              onClick={() => handleOpenNotification(item)}
              className={`bg-white dark:bg-[#101B2D] border rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-3 cursor-pointer transition-colors hover:border-[#0070F3] ${
                item.read
                  ? 'border-stone-200 dark:border-slate-800'
                  : 'border-[#0070F3] bg-sky-50/40 dark:bg-sky-950/30'
              }`}
            >
              <div className="flex items-start gap-3.5 min-w-0 flex-1">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    item.channel === 'sms'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                      : 'bg-sky-50 dark:bg-sky-950/60 text-[#0070F3] dark:text-sky-400'
                  }`}
                >
                  {item.channel === 'sms' ? (
                    <MessageSquareText className="w-5 h-5" />
                  ) : (
                    <Bell className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {item.channel === 'sms' ? 'SMS Alert' : 'Notification'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTimeShort(item.createdAt)}</span>
                  </div>
                  <h3 className="text-sm font-bold text-[#072540] dark:text-white mt-0.5">{item.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{item.body}</p>
                  {item.targetTab && (
                    <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0070F3] dark:text-sky-400">
                      <span>{tr('Fungua sehemu husika', 'Open section')}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col items-end gap-2 shrink-0">
                {item.read ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCheck className="w-4 h-4" />
                    {tr('Imesomwa', 'Read')}
                  </span>
                ) : (
                  <span className="text-xs font-bold text-[#0070F3] dark:text-sky-400">{tr('Mpya', 'New')}</span>
                )}

                {item.read && (
                  <button
                    type="button"
                    disabled={deletingId === item.id}
                    onClick={(e) => handleDelete(e, item.id)}
                    title={tr('Futa ujumbe huu', 'Delete notification')}
                    className="px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {tr('Futa', 'Delete')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
