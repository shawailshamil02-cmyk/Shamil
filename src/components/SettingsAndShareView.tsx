import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  BellRing,
  Camera,
  Check,
  Copy,
  Download,
  Globe,
  Grid3X3,
  Moon,
  Share2,
  ShieldCheck,
  Smartphone,
  Sun,
  User,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { apiFetch, uploadMediaFile } from '../lib/api';
import { useAppPreferences } from '../lib/appPreferences';
import { playNotificationChime, requestOutsideNotifications } from '../lib/notifications';
import {
  PICTURE_PASSWORD_TILES,
  UserAccount,
  VEHICLE_LABELS,
  VehicleType,
  ZANZIBAR_LOCATIONS,
} from '../types';

interface SettingsAndShareViewProps {
  currentUser: UserAccount;
  onUserUpdated: (user: UserAccount) => void;
}

export function SettingsAndShareView({
  currentUser,
  onUserUpdated,
}: SettingsAndShareViewProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { theme, setTheme, lang, setLang, tr } = useAppPreferences();

  // Profile fields
  const [fullName, setFullName] = useState(currentUser.fullName);
  const [phone, setPhone] = useState(currentUser.phone);
  const [location, setLocation] = useState(currentUser.location);
  const [avatarUrl, setAvatarUrl] = useState(currentUser.avatarUrl || '');
  const [vehicleType, setVehicleType] = useState<VehicleType>(currentUser.vehicleType || 'bodaboda');
  const [plateNumber, setPlateNumber] = useState(currentUser.plateNumber || '');

  // Picture password setup (ONLY configured inside logged-in account)
  const [picSequence, setPicSequence] = useState<string[]>([]);

  // Share & Notifications
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [notifPerm, setNotifPerm] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  const [busy, setBusy] = useState(false);
  const [avatarUploadPct, setAvatarUploadPct] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const shareUrl = typeof window !== 'undefined' ? window.location.origin : '';

  useEffect(() => {
    if (!shareUrl) return;
    QRCode.toDataURL(shareUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#072540', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [shareUrl]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    setAvatarUploadPct(1);
    try {
      const url = await uploadMediaFile(file, undefined, setAvatarUploadPct, tr('Picha ya Wasifu', 'Profile Photo'));
      setAvatarUrl(url);
      const res = await apiFetch<{ user: UserAccount }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: url }),
      });
      onUserUpdated(res.user);
      setStatusMsg(tr('Picha yako ya wasifu imehifadhiwa!', 'Profile photo saved!'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Imeshindwa kupakia picha.', 'Failed to upload photo.'));
    } finally {
      setBusy(false);
      setTimeout(() => setAvatarUploadPct(null), 1500);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ user: UserAccount }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          phone,
          location,
          avatarUrl: avatarUrl || undefined,
          vehicleType: currentUser.role === 'driver' ? vehicleType : undefined,
          plateNumber: currentUser.role === 'driver' ? plateNumber : undefined,
        }),
      });
      onUserUpdated(res.user);
      setStatusMsg(tr('Mipangilio ya akaunti yako imehifadhiwa.', 'Account profile saved.'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Imeshindwa kuhifadhi.', 'Failed to save.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSavePicturePassword = async () => {
    if (picSequence.length < 3) {
      setErrorMsg(tr('Chagua picha 3 hadi 6 kwa mpangilio wako wa siri.', 'Pick 3 to 6 picture tiles in order.'));
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ user: UserAccount }>('/api/auth/picture-password/set', {
        method: 'POST',
        body: JSON.stringify({ sequence: picSequence }),
      });
      onUserUpdated(res.user);
      try {
        sessionStorage.setItem(`zom_pic_unlocked_${res.user.id}`, '1');
      } catch {
        // Ignore storage error
      }
      setPicSequence([]);
      setStatusMsg(
        tr(
          'Picture Password yako imewekwa kwa usalama! Sasa itaonekana unapoingia.',
          'Picture Password saved securely! It will now appear on your sign-in screen.'
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Imeshindwa kuhifadhi Picture Password.', 'Failed to save Picture Password.'));
    } finally {
      setBusy(false);
    }
  };

  const handleEnableNotifications = async () => {
    const res = await requestOutsideNotifications();
    setNotifPerm(res);
    playNotificationChime();
    if (res === 'granted') {
      setStatusMsg(tr('Taarifa za nje ya app (Notifications & Sauti) zimewashwa!', 'Outside-app notifications and sound enabled!'));
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Zanzibar Online Market (ZOM)',
          text: tr('Karibu Zanzibar Online Market — Soko la Mtandaoni la Zanzibar!', 'Welcome to Zanzibar Online Market (ZOM)!'),
          url: shareUrl,
        });
      } catch {
        // User cancelled share
      }
    } else {
      handleCopyLink();
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold text-[#072540] dark:text-white">
          {tr('Mipangilio, Usalama & Kushare App', 'Settings, Security & Share App')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          {tr(
            'Chagua muonekano (Dark/Light), badili lugha, hariri wasifu, weka Picture Password au share app.',
            'Switch dark/light theme, language, edit profile, set Picture Password, or share the app.'
          )}
        </p>
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-800 dark:text-emerald-200">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Theme & Language Preferences Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            {theme === 'dark' ? <Moon className="w-5 h-5 text-amber-400" /> : <Sun className="w-5 h-5 text-[#D97706]" />}
            <h2 className="text-base font-bold text-[#072540] dark:text-white">
              {tr('Muonekano (Dark / Light Mode)', 'Appearance (Dark / Light)')}
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`py-2.5 px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 min-h-[42px] ${
                theme === 'light'
                  ? 'border-[#0891B2] bg-sky-50 text-[#072540]'
                  : 'border-stone-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Sun className="w-4 h-4" />
              {tr('Mwanga (Light)', 'Light Mode')}
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`py-2.5 px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 min-h-[42px] ${
                theme === 'dark'
                  ? 'border-sky-500 bg-sky-950/70 text-sky-300'
                  : 'border-stone-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Moon className="w-4 h-4" />
              {tr('Giza (Dark Mode)', 'Dark Mode')}
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Globe className="w-5 h-5 text-[#0891B2] dark:text-sky-400" />
            <h2 className="text-base font-bold text-[#072540] dark:text-white">
              {tr('Lugha ya Programu (Language)', 'App Language')}
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setLang('sw')}
              className={`py-2.5 px-3 rounded-xl border text-xs font-bold min-h-[42px] ${
                lang === 'sw'
                  ? 'border-[#0891B2] bg-sky-50 dark:bg-sky-950/70 text-[#072540] dark:text-sky-300'
                  : 'border-stone-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              🇹🇿 Kiswahili
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`py-2.5 px-3 rounded-xl border text-xs font-bold min-h-[42px] ${
                lang === 'en'
                  ? 'border-[#0891B2] bg-sky-50 dark:bg-sky-950/70 text-[#072540] dark:text-sky-300'
                  : 'border-stone-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              🇬🇧 English
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Profile Settings */}
        <form
          onSubmit={handleSaveProfile}
          className="bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-4">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={currentUser.fullName}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full object-cover border border-stone-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-[#072540] text-white flex items-center justify-center shrink-0">
                <User className="w-7 h-7" />
              </div>
            )}
            <div className="space-y-1.5 min-w-0">
              <div className="font-bold text-[#072540] dark:text-white truncate">{currentUser.fullName}</div>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-xs font-semibold text-[#0070F3] dark:text-sky-300 cursor-pointer">
                <Camera className="w-3.5 h-3.5" />
                {tr('Badili Picha ya Wasifu (Ukubwa Wowote)', 'Change Profile Photo (Any Size)')}
                <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
              </label>
              {avatarUploadPct !== null && (
                <div className="space-y-1 max-w-xs">
                  <div className="flex justify-between text-[11px] font-semibold">
                    <span>{avatarUploadPct >= 100 ? tr('Imekamilika!', 'Complete!') : tr('Inapakia...', 'Uploading...')}</span>
                    <span className="font-mono">{avatarUploadPct}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-stone-200 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-[#0070F3]" style={{ width: `${avatarUploadPct}%` }} />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {tr('Jina Kamili', 'Full Name')}
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {tr('Namba ya Simu', 'Phone Number')}
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {tr('Mahali / Eneo', 'Location')}
              </label>
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
              >
                {ZANZIBAR_LOCATIONS.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
          </div>

          {currentUser.role === 'driver' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tr('Chombo', 'Vehicle')}
                </label>
                <select
                  value={vehicleType}
                  onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                  className="w-full px-4 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                >
                  {(Object.keys(VEHICLE_LABELS) as VehicleType[]).map((vt) => (
                    <option key={vt} value={vt}>{VEHICLE_LABELS[vt]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tr('Plate Namba', 'Plate Number')}
                </label>
                <input
                  type="text"
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono uppercase"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-xl bg-[#072540] dark:bg-sky-600 text-white text-sm font-semibold hover:bg-[#103b64] dark:hover:bg-sky-500 disabled:opacity-50"
          >
            {tr('Hifadhi Taarifa za Wasifu', 'Save Profile')}
          </button>
        </form>

        {/* Picture Password Setup (Inside Account Only) */}
        <div className="bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Grid3X3 className="w-5 h-5 text-[#0070F3]" />
              <h2 className="text-base font-bold text-[#072540] dark:text-white">
                Picture Password ({tr('Ndani ya Akaunti', 'Account Security')})
              </h2>
            </div>
            {currentUser.hasPicturePassword && (
              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                <ShieldCheck className="w-4 h-4" /> {tr('Imewekwa', 'Active')}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {tr(
              'Weka picha 3 hadi 6 ukiwa ndani ya akaunti yako. Kama hujaweka, chaguo hili halitaonekana nje wakati wa kuingia.',
              'Configure 3 to 6 picture tiles here inside your account. Until set, Picture Password stays hidden on the login screen.'
            )}
          </p>

          <div className="grid grid-cols-3 gap-2">
            {PICTURE_PASSWORD_TILES.map((tile) => {
              const count = picSequence.filter((id) => id === tile.id).length;
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={() => picSequence.length < 6 && setPicSequence([...picSequence, tile.id])}
                  className={`relative p-2.5 rounded-xl border text-center transition-colors ${
                    count > 0
                      ? 'border-[#0070F3] bg-sky-50 dark:bg-sky-950/60'
                      : 'border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900'
                  }`}
                >
                  <div className="text-xl">{tile.emoji}</div>
                  <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">{tile.label}</div>
                  {count > 0 && (
                    <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#0070F3] text-white text-[10px] font-bold flex items-center justify-center">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-600 dark:text-slate-400">
              {tr('Zilizochaguliwa:', 'Selected:')} {picSequence.length}/6
            </span>
            {picSequence.length > 0 && (
              <button
                type="button"
                onClick={() => setPicSequence([])}
                className="text-red-600 font-semibold"
              >
                {tr('Anza Upya', 'Reset')}
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={busy || picSequence.length < 3}
            onClick={handleSavePicturePassword}
            className="w-full py-3 rounded-xl bg-[#0070F3] text-white text-sm font-semibold hover:bg-[#005ad1] disabled:opacity-50"
          >
            {currentUser.hasPicturePassword
              ? tr('Badilisha Picture Password', 'Update Picture Password')
              : tr('Washa Picture Password', 'Enable Picture Password')}
          </button>
        </div>

        {/* Outside-App Notifications + Install App (PWA) */}
        <div className="bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <BellRing className="w-5 h-5 text-[#0070F3]" />
            <h2 className="text-base font-bold text-[#072540] dark:text-white">
              {tr('Taarifa za Nje ya App & Sauti', 'Push Alerts & Sound')}
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {tr(
              'Ruhusu taarifa ili usikie mlio na uone ujumbe wa oda, malipo, video mpya na matangazo ya Admin hata ukiwa nje ya app.',
              'Allow notifications to receive alerts and chime for orders, payments, followed shop videos, and Admin announcements.'
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleEnableNotifications}
              className="px-4 py-2.5 rounded-xl bg-[#072540] dark:bg-sky-600 text-white text-xs font-semibold min-h-[42px]"
            >
              {notifPerm === 'granted'
                ? tr('Taarifa Zimewashwa (Jaribu Sauti)', 'Alerts Enabled (Test Sound)')
                : tr('Washa Taarifa za Nje ya App', 'Enable Outside Alerts')}
            </button>
            {(isInstallable || isIOS) && !isInstalled && (
              <button
                type="button"
                onClick={install}
                className="px-4 py-2.5 rounded-xl bg-[#0070F3] text-white text-xs font-semibold inline-flex items-center gap-1.5 min-h-[42px]"
              >
                <Download className="w-4 h-4" />
                {isIOS
                  ? tr('Weka Kwenye iPhone (Share -> Add to Home Screen)', 'Install on iPhone')
                  : tr('Weka App Kwenye Simu (Install)', 'Install App')}
              </button>
            )}
            {isInstalled && (
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                <Smartphone className="w-4 h-4" /> {tr('App Imewekwa Kwenye Kifaa', 'App Installed')}
              </span>
            )}
          </div>
        </div>

        {/* Share App via QR Code, Copy Link, WhatsApp */}
        <div className="bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Share2 className="w-5 h-5 text-[#0070F3]" />
            <h2 className="text-base font-bold text-[#072540] dark:text-white">
              {tr('Share App ya ZOM', 'Share ZOM App')}
            </h2>
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-4">
            {qrDataUrl && (
              <div className="p-2 bg-white border border-stone-200 rounded-2xl shrink-0">
                <img src={qrDataUrl} alt="ZOM QR Code" className="w-32 h-32" />
              </div>
            )}
            <div className="flex-1 space-y-2.5 w-full min-w-0">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {tr(
                  'Scan QR Code hii au kopi link utume WhatsApp na mitandao mingine kuwaalika wateja na wafanyabiashara.',
                  'Scan this QR Code or copy the link to share via WhatsApp or social media.'
                )}
              </p>
              <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs font-mono text-slate-700 dark:text-slate-300 truncate">
                {shareUrl}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="px-3.5 py-2 rounded-xl border border-stone-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 min-h-[40px]"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedLink ? tr('Imenakiliwa!', 'Copied!') : tr('Kopi Link', 'Copy Link')}
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(`Karibu Zanzibar Online Market (ZOM)! Tumia soko hapa: ${shareUrl}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 min-h-[40px]"
                >
                  WhatsApp
                </a>
                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="px-3.5 py-2 rounded-xl bg-[#0070F3] text-white text-xs font-semibold inline-flex items-center gap-1.5 min-h-[40px]"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  {tr('Share Zaidi', 'Share More')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
