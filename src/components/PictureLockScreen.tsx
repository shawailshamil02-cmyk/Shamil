import React, { useState } from 'react';
import { Grid3X3, LogOut, ShieldCheck, User } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppPreferences } from '../lib/appPreferences';
import { PICTURE_PASSWORD_TILES, UserAccount, ZOM_LOGO_URL } from '../types';

interface PictureLockScreenProps {
  user: UserAccount;
  onUnlocked: (user: UserAccount) => void;
  onLogout: () => void;
}

export function PictureLockScreen({ user, onUnlocked, onLogout }: PictureLockScreenProps) {
  const { tr } = useAppPreferences();
  const [sequence, setSequence] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleTile = (tileId: string) => {
    if (sequence.length >= 6 || busy) return;
    setError(null);
    setSequence((prev) => [...prev, tileId]);
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sequence.length < 3) {
      setError(tr('Chagua picha 3 hadi 6 za kufungua akaunti yako.', 'Select 3 to 6 picture tiles to unlock.'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ user: UserAccount }>('/api/auth/picture-password/unlock', {
        method: 'POST',
        body: JSON.stringify({ sequence }),
      });
      onUnlocked(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Mpangilio wa picha si sahihi.', 'Incorrect picture sequence.'));
      setSequence([]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F4] dark:bg-[#09111E] text-slate-900 dark:text-white flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-lg space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <img src={ZOM_LOGO_URL} alt="ZOM" className="w-8 h-8 rounded-full object-cover" />
            <span className="text-xs font-extrabold text-[#072540] dark:text-sky-300">
              Zanzibar Online Market
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0070F3]">
            <ShieldCheck className="w-3.5 h-3.5" /> Picture Lock
          </span>
        </div>

        <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-stone-50 dark:bg-slate-900 border border-stone-200 dark:border-slate-800">
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.fullName}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full object-cover border border-stone-300 dark:border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-full bg-[#072540] text-white flex items-center justify-center shrink-0">
              <User className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-base font-extrabold text-[#072540] dark:text-white truncate">
              {user.businessName || user.fullName}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              @{user.username} · {tr('Fungua kwa Picture Lock yako', 'Unlock with your Picture Lock')}
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleUnlock} className="space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
              <Grid3X3 className="w-3.5 h-3.5 text-[#0070F3]" />
              {tr('Gusa Picha 3–6 kwa Mpangilio', 'Tap 3–6 Tiles in Order')} ({sequence.length}/6)
            </span>
            {sequence.length > 0 && (
              <button
                type="button"
                onClick={() => setSequence([])}
                className="text-red-600 font-semibold"
              >
                {tr('Futa', 'Clear')}
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {PICTURE_PASSWORD_TILES.map((tile) => {
              const count = sequence.filter((id) => id === tile.id).length;
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={() => toggleTile(tile.id)}
                  className={`relative p-3 rounded-2xl border text-center transition-all active:scale-95 ${
                    count > 0
                      ? 'border-[#0070F3] bg-sky-50 dark:bg-sky-950/60 shadow-xs'
                      : 'border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 hover:bg-stone-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="text-2xl">{tile.emoji}</div>
                  <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 mt-1">
                    {tile.label}
                  </div>
                  {count > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#0070F3] text-white text-[10px] font-bold flex items-center justify-center">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="submit"
            disabled={busy || sequence.length < 3}
            className="w-full py-3 rounded-xl bg-[#0070F3] text-white text-sm font-bold hover:bg-[#005ad1] transition-colors disabled:opacity-50"
          >
            {busy ? tr('Inafungua...', 'Unlocking...') : tr('Fungua Akaunti', 'Unlock Account')}
          </button>
        </form>

        <button
          type="button"
          onClick={onLogout}
          className="w-full py-2.5 rounded-xl border border-stone-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
        >
          <LogOut className="w-3.5 h-3.5" />
          {tr('Toka / Ingia Kwa Akaunti Nyingine', 'Sign Out / Switch Account')}
        </button>
      </div>
    </div>
  );
}
