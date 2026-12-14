import React, { useState } from 'react';
import { Download, ExternalLink, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useAppPreferences } from '../lib/appPreferences';
import { ZOM_LOGO_URL } from '../types';

export function InstallAppNotificationBanner() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { tr } = useAppPreferences();
  const [dismissed, setDismissed] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled || dismissed) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <div className="bg-gradient-to-r from-[#072540] via-[#0A355C] to-[#0891B2] text-white px-3 sm:px-6 py-2.5 shadow-md border-b border-sky-400/30 z-50">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={ZOM_LOGO_URL}
              alt="ZOM"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover border border-white/30 shrink-0 bg-white"
            />
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold truncate flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span className="truncate">
                  {tr('Pakua App ya ZOM Kwenye Simu Yako', 'Download Zanzibar Online Market App')}
                </span>
              </div>
              <p className="text-[11px] text-sky-100 truncate">
                {tr(
                  'Ingia haraka kwa kugusa mara moja, pokea taarifa za oda & video papo hapo.',
                  'One-tap fast access, instant order alerts & offline-ready shopping.'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleInstallClick}
              className="px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl bg-white text-[#072540] text-xs font-extrabold hover:bg-sky-50 transition-colors inline-flex items-center gap-1.5 shadow-xs whitespace-nowrap min-h-[34px]"
            >
              <Download className="w-3.5 h-3.5 text-[#0070F3]" />
              {tr('Pakua App', 'Install App')}
            </button>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label={tr('Funga tangazo', 'Dismiss')}
              className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {showGuideModal && (
        <div
          onClick={() => setShowGuideModal(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-700 p-6 shadow-2xl space-y-4 text-slate-900 dark:text-white"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <img
                  src={ZOM_LOGO_URL}
                  alt="ZOM"
                  className="w-10 h-10 rounded-xl object-cover border border-stone-200"
                />
                <div>
                  <h3 className="text-base font-extrabold text-[#072540] dark:text-white">
                    {tr('Weka ZOM Kwenye Simu', 'Install ZOM App')}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Zanzibar Online Market</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 dark:bg-slate-800 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-2.5 text-xs text-slate-700 dark:text-slate-200 bg-stone-50 dark:bg-slate-900 p-4 rounded-2xl border border-stone-200 dark:border-slate-800">
                <p className="font-bold text-[#072540] dark:text-sky-300">
                  {tr('Kwenye iPhone / iPad (Safari):', 'On iPhone / iPad (Safari):')}
                </p>
                <p className="flex items-center gap-1.5">
                  1. {tr('Bonyeza kitufe cha', 'Tap the')} <Share className="w-3.5 h-3.5 text-[#0070F3] inline" />{' '}
                  <strong>Share</strong> {tr('chini kwenye Safari.', 'button in Safari.')}
                </p>
                <p>
                  2. {tr('Shuka chini kisha bonyeza', 'Scroll down and tap')}{' '}
                  <strong>Add to Home Screen</strong>.
                </p>
                <p>
                  3. {tr('Bonyeza', 'Tap')} <strong>Add</strong> —{' '}
                  {tr('App itakaa kwenye simu yako moja kwa moja!', 'the ZOM icon is now on your home screen!')}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs text-slate-700 dark:text-slate-200 bg-stone-50 dark:bg-slate-900 p-4 rounded-2xl border border-stone-200 dark:border-slate-800">
                <p className="font-bold text-[#072540] dark:text-sky-300">
                  {tr('Hatua 2 za Kuweka App:', '2 Quick Steps to Install:')}
                </p>
                <p>
                  1. {tr('Bonyeza nukta tatu', 'Tap the menu icon')} <strong>⋮</strong>{' '}
                  {tr('juu kulia mwa kivinjari (au ikoni ya Install kwenye URL bar).', 'at the top right of your browser (or the Install icon in the address bar).')}
                </p>
                <p>
                  2. {tr('Chagua', 'Select')} <strong>Install App</strong> {tr('au', 'or')}{' '}
                  <strong>Add to Home screen</strong>.
                </p>
                {typeof window !== 'undefined' && window.self !== window.top && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1.5 text-[#0070F3] font-bold hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    {tr('Fungua kwenye Browser Nje ya Dirisha Ili Kuinstall', 'Open in Full Browser Tab to Install')}
                  </a>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full py-2.5 rounded-xl bg-[#072540] dark:bg-sky-600 text-white text-xs font-bold"
            >
              {tr('Sawa, Nimeelewa', 'Got It')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
