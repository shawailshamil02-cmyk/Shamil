import React, { useEffect, useState } from 'react';
import { Clock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAppPreferences } from '../lib/appPreferences';
import { UserAccount, VEHICLE_LABELS, ZOM_LOGO_URL } from '../types';

interface PendingMerchantViewProps {
  user: UserAccount;
  onRefreshStatus: () => Promise<void>;
  onLogout: () => void;
}

export function PendingMerchantView({ user, onRefreshStatus, onLogout }: PendingMerchantViewProps) {
  const { tr } = useAppPreferences();
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleManualCheck = async () => {
    setChecking(true);
    try {
      await onRefreshStatus();
    } finally {
      setChecking(false);
    }
  };

  const mins = Math.floor(elapsedSeconds / 60);
  const secs = elapsedSeconds % 60;
  const formattedTimer = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const isDriver = user.role === 'driver';

  return (
    <div className="min-h-screen bg-[#FAF8F4] dark:bg-[#09111E] flex flex-col justify-center items-center p-4 sm:p-8 overflow-x-hidden">
      <div className="max-w-xl w-full bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl p-5 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-3 border-b border-stone-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={ZOM_LOGO_URL}
              alt="ZOM"
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-full object-cover border border-stone-200 dark:border-slate-700 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-[#072540] dark:text-white truncate">
                Zanzibar Online Market
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {isDriver
                  ? tr('Uhakiki wa Akaunti ya Dereva', 'Driver Account Verification')
                  : tr('Uhakiki wa Akaunti ya Mfanyabiashara', 'Merchant Account Verification')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-stone-50 dark:hover:bg-slate-800 shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            {tr('Toka', 'Log out')}
          </button>
        </div>

        <div className="bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 text-[#072540] dark:text-white font-bold text-sm sm:text-base">
              <Clock className="w-5 h-5 text-[#0070F3] shrink-0" />
              {user.status === 'blocked'
                ? tr('Akaunti Imesitishwa kwa Muda', 'Account Suspended')
                : tr('Inasubiri Uthibitisho wa Admin (Dakika 2–5)', 'Awaiting Admin Approval (2–5 mins)')}
            </div>
            <span className="font-mono text-sm font-semibold text-[#0070F3] dark:text-sky-400 tabular-nums">
              {formattedTimer}
            </span>
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            {user.status === 'blocked'
              ? tr(
                  'Akaunti yako imefungiwa na Admin. Wasiliana na msimamizi wa ZOM kwa maelezo zaidi.',
                  'Your account has been blocked by Admin. Please contact ZOM administration.'
                )
              : isDriver
                ? tr(
                    'Admin anakagua taarifa zako za NIDA na chombo cha usafiri. Mara tu atakapokubali, ukurasa huu utafunguka moja kwa moja.',
                    'Admin is verifying your NIDA and vehicle details. Once approved, this screen will unlock automatically.'
                  )
                : tr(
                    'Admin anakagua taarifa za TIN/Z-Namba, NIDA na Lipa Namba zako. Mara tu atakapokubali, duka lako litafunguka moja kwa moja.',
                    'Admin is verifying your TIN/Z-Number, NIDA, and Lipa Namba. Once approved, your shop opens automatically.'
                  )}
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-sm font-bold text-[#072540] dark:text-white">
            {tr('Taarifa Ulizotuma kwa Uhakiki', 'Submitted Verification Details')}
          </h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-stone-50 dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-2xl p-4">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">{tr('Jina Kamili', 'Full Name')}</dt>
              <dd className="font-semibold text-slate-900 dark:text-white">{user.fullName}</dd>
            </div>
            {isDriver ? (
              <>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">{tr('Chombo & Namba', 'Vehicle & Plate')}</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white">
                    {user.vehicleType ? VEHICLE_LABELS[user.vehicleType] : 'Usafiri'} · {user.plateNumber}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">NIDA</dt>
                  <dd className="font-mono text-slate-900 dark:text-white">{user.nidaNumber}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">{tr('Simu & Mahali', 'Phone & Location')}</dt>
                  <dd className="text-slate-900 dark:text-white">
                    {user.phone} · {user.location}
                  </dd>
                </div>
              </>
            ) : (
              <>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">{tr('Jina la Biashara', 'Business Name')}</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white">{user.businessName}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">TIN / Z-Namba</dt>
                  <dd className="font-mono text-slate-900 dark:text-white">{user.tinOrZNumber}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">NIDA</dt>
                  <dd className="font-mono text-slate-900 dark:text-white">{user.nidaNumber}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Lipa Namba · Simu</dt>
                  <dd className="font-mono text-slate-900 dark:text-white">
                    {user.lipaNumber} · {user.phone}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">{tr('Aina ya Biashara', 'Category')}</dt>
                  <dd className="font-medium text-slate-900 dark:text-white">{user.businessType}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">{tr('Sehemu / Mahali', 'Location')}</dt>
                  <dd className="font-medium text-slate-900 dark:text-white">{user.location}</dd>
                </div>
              </>
            )}
          </dl>
        </div>

        {user.status === 'blocked' ? (
          <div className="flex items-center gap-2 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-xl p-3.5">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            {tr('Usajili huu umezuiwa na Admin.', 'Registration has been blocked by Admin.')}
          </div>
        ) : (
          <button
            type="button"
            disabled={checking}
            onClick={handleManualCheck}
            className="w-full py-3 rounded-xl bg-[#072540] dark:bg-sky-600 text-white text-sm font-semibold hover:bg-[#103b64] dark:hover:bg-sky-500 transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            {checking ? tr('Inakagua...', 'Checking...') : tr('Kagua Hali ya Uthibitisho Sasa', 'Check Approval Status')}
          </button>
        )}
      </div>
    </div>
  );
}
