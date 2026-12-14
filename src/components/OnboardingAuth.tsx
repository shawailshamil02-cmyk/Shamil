import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bike,
  Building2,
  Camera,
  CheckCircle2,
  Globe,
  Grid3X3,
  Lock,
  Mail,
  MapPin,
  Moon,
  Phone,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Store,
  Sun,
  Trash2,
  User,
} from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import { useAppPreferences } from '../lib/appPreferences';
import {
  CURATED_WELCOME_PHOTOS,
  LipaAccount,
  MOBILE_MONEY_NETWORKS,
  PICTURE_PASSWORD_TILES,
  PRODUCT_CATEGORIES,
  UserAccount,
  VehicleType,
  VEHICLE_LABELS,
  ZANZIBAR_LOCATIONS,
  ZOM_LOGO_URL,
} from '../types';

interface OnboardingAuthProps {
  onAuthenticated: (user: UserAccount) => void;
}

type AuthScreen =
  | 'welcome'
  | 'register_choice'
  | 'register_customer'
  | 'register_merchant_role'
  | 'register_merchant'
  | 'register_driver'
  | 'login'
  | 'admin_login';

export function OnboardingAuth({ onAuthenticated }: OnboardingAuthProps) {
  const { theme, toggleTheme, lang, toggleLang, tr } = useAppPreferences();

  const [screen, setScreen] = useState<AuthScreen>('welcome');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adminClaimed, setAdminClaimed] = useState<boolean>(true);
  const [needsAdminClaim, setNeedsAdminClaim] = useState(false);
  const [adminHasPicturePass, setAdminHasPicturePass] = useState(false);

  // Customer registration state
  const [custFullName, setCustFullName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custUsername, setCustUsername] = useState('');
  const [custPassword, setCustPassword] = useState('');
  const [custLocation, setCustLocation] = useState<string>(ZANZIBAR_LOCATIONS[0]);

  // Merchant seller registration state (NO Leseni ya Biashara; multiple Lipa Namba)
  const [merchFullName, setMerchFullName] = useState('');
  const [merchBusinessName, setMerchBusinessName] = useState('');
  const [merchEmail, setMerchEmail] = useState('');
  const [merchTinOrZ, setMerchTinOrZ] = useState('');
  const [merchNida, setMerchNida] = useState('');
  const [merchLocation, setMerchLocation] = useState<string>(ZANZIBAR_LOCATIONS[0]);
  const [merchType, setMerchType] = useState<string>('');
  const [merchPhone, setMerchPhone] = useState('');
  const [merchPassword, setMerchPassword] = useState('');
  const [lipaRows, setLipaRows] = useState<LipaAccount[]>([
    { id: 'lipa_1', lipaNumber: '', accountName: '', network: MOBILE_MONEY_NETWORKS[0] },
  ]);

  // Driver registration state
  const [drvFullName, setDrvFullName] = useState('');
  const [drvPhone, setDrvPhone] = useState('');
  const [drvNida, setDrvNida] = useState('');
  const [drvVehicle, setDrvVehicle] = useState<VehicleType>('bodaboda');
  const [drvPlate, setDrvPlate] = useState('');
  const [drvLocation, setDrvLocation] = useState<string>(ZANZIBAR_LOCATIONS[0]);
  const [drvPassword, setDrvPassword] = useState('');
  const [drvAvatarUrl, setDrvAvatarUrl] = useState('');

  // Login state (Picture Password ONLY appears if that user has configured it inside their account)
  const [loginMode, setLoginMode] = useState<'password' | 'picture'>('password');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [userHasPicturePass, setUserHasPicturePass] = useState(false);
  const [loginPassword, setLoginPassword] = useState('');
  const [loginPicSequence, setLoginPicSequence] = useState<string[]>([]);

  // Admin login state — NEVER pre-filled for security
  const [adminLoginMode, setAdminLoginMode] = useState<'password' | 'picture'>('password');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminPicSequence, setAdminPicSequence] = useState<string[]>([]);

  useEffect(() => {
    if (screen === 'admin_login') {
      apiFetch<{ claimed: boolean; hasPicturePassword?: boolean }>('/api/auth/admin-status')
        .then((res) => {
          setAdminClaimed(res.claimed);
          setNeedsAdminClaim(!res.claimed);
          setAdminHasPicturePass(Boolean(res.hasPicturePassword));
          if (!res.hasPicturePassword) setAdminLoginMode('password');
        })
        .catch(() => {});
    }
  }, [screen]);

  useEffect(() => {
    if (screen !== 'login') return;
    const trimmed = loginIdentifier.trim();
    if (trimmed.length < 2) {
      setUserHasPicturePass(false);
      setLoginMode('password');
      return;
    }
    const timer = setTimeout(() => {
      apiFetch<{ hasPicturePassword: boolean }>(
        `/api/auth/login-methods?identifier=${encodeURIComponent(trimmed)}`
      )
        .then((res) => {
          setUserHasPicturePass(Boolean(res.hasPicturePassword));
          if (!res.hasPicturePassword) setLoginMode('password');
        })
        .catch(() => {
          setUserHasPicturePass(false);
          setLoginMode('password');
        });
    }, 120);
    return () => clearTimeout(timer);
  }, [loginIdentifier, screen]);

  const handleLipaChange = (idx: number, field: keyof LipaAccount, value: string) => {
    setLipaRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const handleCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ user: UserAccount; token: string }>('/api/auth/register-customer', {
        method: 'POST',
        body: JSON.stringify({
          fullName: custFullName,
          phone: custPhone,
          username: custUsername,
          password: custPassword,
          location: custLocation,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Usajili umeshindikana.');
    } finally {
      setLoading(false);
    }
  };

  const handleMerchantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const validLipas = lipaRows.filter((r) => r.lipaNumber.trim());
    if (validLipas.length === 0) {
      setError('Ongeza angalau Lipa Namba moja ya biashara.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ user: UserAccount; token: string }>('/api/auth/register-merchant', {
        method: 'POST',
        body: JSON.stringify({
          fullName: merchFullName,
          businessName: merchBusinessName,
          email: merchEmail,
          tinOrZNumber: merchTinOrZ,
          nidaNumber: merchNida,
          location: merchLocation,
          businessType: merchType.trim() || PRODUCT_CATEGORIES[0],
          lipaNumber: validLipas[0].lipaNumber,
          lipaAccounts: validLipas.map((r) => ({
            ...r,
            accountName: r.accountName.trim() || merchBusinessName.trim(),
          })),
          phone: merchPhone,
          password: merchPassword,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Usajili wa mfanyabiashara umeshindikana.');
    } finally {
      setLoading(false);
    }
  };

  const handleDriverAvatarPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const size = 240;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, size, size);
        setDrvAvatarUrl(canvas.toDataURL('image/jpeg', 0.85));
      }
      URL.revokeObjectURL(objUrl);
    };
    img.onerror = () => URL.revokeObjectURL(objUrl);
    img.src = objUrl;
  };

  const handleDriverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ user: UserAccount; token: string }>('/api/auth/register-driver', {
        method: 'POST',
        body: JSON.stringify({
          fullName: drvFullName,
          phone: drvPhone,
          nidaNumber: drvNida,
          vehicleType: drvVehicle,
          plateNumber: drvPlate,
          location: drvLocation,
          password: drvPassword,
          avatarUrl: drvAvatarUrl.startsWith('http') ? drvAvatarUrl : undefined,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Usajili wa dereva umeshindikana.');
    } finally {
      setLoading(false);
    }
  };

  const handleUserLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (loginMode === 'picture') {
        if (loginPicSequence.length < 3) {
          setError('Chagua angalau picha 3 za nenosiri lako.');
          setLoading(false);
          return;
        }
        const res = await apiFetch<{ user: UserAccount; token: string }>('/api/auth/picture-password/login', {
          method: 'POST',
          body: JSON.stringify({ identifier: loginIdentifier, sequence: loginPicSequence, adminMode: false }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      } else {
        const res = await apiFetch<{ user: UserAccount; token: string }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier: loginIdentifier, password: loginPassword }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindwa kuingia.');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (adminLoginMode === 'picture') {
        if (adminPicSequence.length < 3) {
          setError(tr('Chagua angalau picha 3 za nenosiri lako.', 'Select at least 3 tiles for your picture password.'));
          setLoading(false);
          return;
        }
        const res = await apiFetch<{ user: UserAccount; token: string }>('/api/auth/picture-password/login', {
          method: 'POST',
          body: JSON.stringify({
            identifier: adminUsername,
            email: adminEmail,
            sequence: adminPicSequence,
            adminMode: true,
          }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      } else {
        const endpoint = needsAdminClaim ? '/api/auth/admin-claim' : '/api/auth/admin-login';
        const res = await apiFetch<{ user: UserAccount; token: string }>(endpoint, {
          method: 'POST',
          body: JSON.stringify({
            username: adminUsername,
            email: adminEmail,
            passcode: adminPasscode,
          }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err) {
      const eObj = err as Error & { needsClaim?: boolean };
      if (eObj.needsClaim) setNeedsAdminClaim(true);
      setError(eObj.message || 'Kuingia kama Admin kumeshindikana.');
    } finally {
      setLoading(false);
    }
  };

  const togglePicTile = (
    tileId: string,
    seq: string[],
    setSeq: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    if (seq.length >= 6) return;
    setSeq([...seq, tileId]);
  };

  return (
    <div className="min-h-screen bg-[#FAF8F4] dark:bg-[#09111E] text-slate-900 dark:text-slate-100 flex flex-col overflow-x-hidden transition-colors">
      {/* Clean Zanzibar Top Bar (No Admin button visible here) */}
      <header className="bg-white/95 dark:bg-[#101B2D]/95 backdrop-blur-md border-b border-stone-200 dark:border-slate-800 px-4 sm:px-8 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setScreen('welcome');
              setError(null);
            }}
            className="flex items-center gap-2.5 text-left min-w-0"
          >
            <img
              src={ZOM_LOGO_URL}
              alt="Zanzibar Online Market"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-full object-cover border border-sky-200 dark:border-sky-800 shrink-0"
            />
            <span className="text-base sm:text-lg font-bold tracking-tight text-[#0A2540] dark:text-white truncate">
              Zanzibar Online Market
            </span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleLang}
              title={tr('Badili Lugha (Kiswahili / English)', 'Switch Language (SW / EN)')}
              className="px-2.5 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-800 text-xs font-bold text-[#0A2540] dark:text-slate-100 inline-flex items-center gap-1 min-h-[40px]"
            >
              <Globe className="w-3.5 h-3.5 text-[#0891B2]" />
              {lang === 'sw' ? 'SW' : 'EN'}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              title={tr('Badili Mwanga / Giza', 'Toggle Light / Dark Mode')}
              className="w-10 h-10 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-800 text-[#0A2540] dark:text-amber-300 flex items-center justify-center"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setScreen('login');
                setError(null);
              }}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0070F3] rounded-xl hover:bg-[#005ad1] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              {tr('Ingia', 'Sign In')}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-10">
        {/* Clean, Zanzibar Coastal Logo-First Welcome Screen */}
        {screen === 'welcome' && (
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-sm">
              {/* Atmospheric Zanzibar Waterfront Banner */}
              <div className="relative h-44 sm:h-56 w-full overflow-hidden">
                <img
                  src={CURATED_WELCOME_PHOTOS[0].src}
                  alt="Zanzibar Stone Town Coast"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#072540] via-[#072540]/40 to-transparent" />
                <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-4 text-white">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="p-1 rounded-full bg-white shadow-md shrink-0">
                      <img
                        src={ZOM_LOGO_URL}
                        alt="ZOM Logo"
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight truncate">
                        Zanzibar Online Market
                      </h1>
                      <p className="text-xs font-semibold tracking-widest text-sky-300">
                        SHOP · SELL · BUY SAFE
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-6 sm:p-8 text-center space-y-6">
                {/* Curated Zanzibar Scenes */}
                <div className="grid grid-cols-3 gap-2.5 sm:gap-4 max-w-2xl mx-auto">
                  {CURATED_WELCOME_PHOTOS.map((photo) => (
                    <div
                      key={photo.src}
                      className="relative aspect-[4/3] rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-stone-200 dark:border-slate-700"
                    >
                      <img
                        src={photo.src}
                        alt={photo.caption}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#072540]/90 to-transparent p-2 text-left">
                        <span className="text-[11px] sm:text-xs font-semibold text-white">
                          {photo.caption}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {error && (
                  <div className="max-w-md mx-auto p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg mx-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setScreen('login');
                      setError(null);
                    }}
                    className="w-full py-3.5 px-5 rounded-xl bg-[#0A2540] dark:bg-sky-600 text-white text-sm font-bold hover:bg-[#133b63] dark:hover:bg-sky-500 transition-colors min-h-[48px]"
                  >
                    {tr('Ingia (Log In)', 'Sign In')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setScreen('register_choice');
                      setError(null);
                    }}
                    className="w-full py-3.5 px-5 rounded-xl bg-[#0070F3] text-white text-sm font-bold hover:bg-[#005ad1] transition-colors min-h-[48px]"
                  >
                    {tr('Jisajili (Sign Up)', 'Create Account')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step 1 Sign Up Choice: Mteja vs Mfanyabiashara */}
        {screen === 'register_choice' && (
          <div className="max-w-2xl mx-auto space-y-5">
            <button
              type="button"
              onClick={() => setScreen('welcome')}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-[#0A2540] dark:hover:text-white"
            >
              <ArrowLeft className="w-4 h-4" />
              {tr('Rudi Nyuma', 'Go Back')}
            </button>

            <div className="space-y-1">
              <h2 className="text-2xl font-bold text-[#0A2540] dark:text-white">
                {tr('Chagua Aina ya Usajili', 'Choose Account Type')}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {tr('Chagua namna unavyotaka kutumia Zanzibar Online Market.', 'Select how you want to use Zanzibar Online Market.')}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4">
              <button
                type="button"
                onClick={() => {
                  setScreen('register_customer');
                  setError(null);
                }}
                className="text-left bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 hover:border-[#0070F3] rounded-2xl p-5 sm:p-6 transition-all flex items-start gap-4 min-h-[44px]"
              >
                <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-[#0070F3] flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-lg font-bold text-[#0A2540] dark:text-white">
                    {tr('1. Jisajili kama Mteja', '1. Register as Customer')}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    {tr(
                      'Nunua bidhaa, tazama video, agiza delivery, na chati na wauzaji.',
                      'Shop products, watch video reels, request delivery, and chat with merchants.'
                    )}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setScreen('register_merchant_role');
                  setError(null);
                }}
                className="text-left bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 hover:border-[#0A2540] dark:hover:border-sky-500 rounded-2xl p-5 sm:p-6 transition-all flex items-start gap-4 min-h-[44px]"
              >
                <div className="w-12 h-12 rounded-2xl bg-[#0A2540]/10 dark:bg-sky-900/40 text-[#0A2540] dark:text-sky-300 flex items-center justify-center shrink-0">
                  <Store className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-lg font-bold text-[#0A2540] dark:text-white">
                    {tr('2. Jisajili kama Mfanyabiashara / Dereva', '2. Register as Merchant / Driver')}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    {tr(
                      'Uza bidhaa dukani kwako au sajili chombo chako (Bodaboda, Bajaji, Guta) kwa delivery.',
                      'Sell items in your shop or register your vehicle (Bodaboda, Bajaji, Guta) for delivery.'
                    )}
                  </p>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Sub-choice under Merchant: Seller vs Driver */}
        {screen === 'register_merchant_role' && (
          <div className="max-w-2xl mx-auto space-y-5">
            <button
              type="button"
              onClick={() => setScreen('register_choice')}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-[#0A2540] dark:hover:text-white"
            >
              <ArrowLeft className="w-4 h-4" />
              {tr('Rudi Nyuma', 'Go Back')}
            </button>

            <div className="space-y-1">
              <h2 className="text-2xl font-bold text-[#0A2540] dark:text-white">{tr('Chagua Kazi Yako', 'Choose Your Role')}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {tr('Je, unauza bidhaa au unatoa huduma ya usafiri (Delivery)?', 'Are you selling products or providing delivery transport?')}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => {
                  setScreen('register_merchant');
                  setError(null);
                }}
                className="text-left bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 hover:border-[#0070F3] rounded-2xl p-5 space-y-3"
              >
                <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-[#0070F3] flex items-center justify-center">
                  <Store className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-[#0A2540] dark:text-white">{tr('Muuzaji wa Bidhaa', 'Merchant / Seller')}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {tr(
                    'Weka bidhaa, video za bidhaa, na Lipa Namba nyingi za kupokea malipo.',
                    'List products, reels, and multiple Lipa Namba payment accounts.'
                  )}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setScreen('register_driver');
                  setError(null);
                }}
                className="text-left bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 hover:border-[#0070F3] rounded-2xl p-5 space-y-3"
              >
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                  <Bike className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-[#0A2540] dark:text-white">{tr('Dereva wa Delivery', 'Delivery Driver')}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {tr(
                    'Bodaboda, Bajaji au Guta — pokea maombi ya mizigo na kupatana bei na wateja.',
                    'Bodaboda, Bajaji or Guta — receive delivery requests and negotiate fares.'
                  )}
                </p>
              </button>
            </div>
          </div>
        )}

        {/* Customer Registration */}
        {screen === 'register_customer' && (
          <div className="max-w-xl mx-auto bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl p-5 sm:p-8">
            <button
              type="button"
              onClick={() => setScreen('register_choice')}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-[#0A2540] dark:hover:text-white mb-5"
            >
              <ArrowLeft className="w-4 h-4" />
              {tr('Rudi Nyuma', 'Go Back')}
            </button>
            <h2 className="text-2xl font-bold text-[#0A2540] dark:text-white">{tr('Usajili wa Mteja', 'Customer Registration')}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 mb-6">
              {tr('Jaza taarifa zako ili kuanza kununua bidhaa Zanzibar Online Market.', 'Enter your details to start shopping on ZOM.')}
            </p>

            {error && (
              <div className="mb-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <form onSubmit={handleCustomerSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr('Jina Kamili', 'Full Name')}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    value={custFullName}
                    onChange={(e) => setCustFullName(e.target.value)}
                    placeholder="Hamisi Ali Juma"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Namba ya Simu', 'Phone Number')}
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type="tel"
                      required
                      value={custPhone}
                      onChange={(e) => setCustPhone(e.target.value)}
                      placeholder="0777 123 456"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Username</label>
                  <input
                    type="text"
                    required
                    value={custUsername}
                    onChange={(e) => setCustUsername(e.target.value)}
                    placeholder="hamisi_znz"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr('Mahali Unapoishi', 'Location')}
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <select
                    value={custLocation}
                    onChange={(e) => setCustLocation(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:border-[#0070F3]"
                  >
                    {ZANZIBAR_LOCATIONS.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr('Nenosiri (Password)', 'Password')}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={custPassword}
                    onChange={(e) => setCustPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#0070F3] text-white text-sm font-semibold hover:bg-[#005ad1] transition-colors disabled:opacity-50"
              >
                {loading ? tr('Inasajili...', 'Registering...') : tr('Kamilisha Usajili wa Mteja', 'Complete Customer Sign Up')}
              </button>
            </form>
          </div>
        )}

        {/* Merchant Registration */}
        {screen === 'register_merchant' && (
          <div className="max-w-2xl mx-auto bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl p-5 sm:p-8">
            <button
              type="button"
              onClick={() => setScreen('register_merchant_role')}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-[#0A2540] dark:hover:text-white mb-5"
            >
              <ArrowLeft className="w-4 h-4" />
              {tr('Rudi Nyuma', 'Go Back')}
            </button>
            <h2 className="text-2xl font-bold text-[#0A2540] dark:text-white">
              {tr('Usajili wa Mfanyabiashara (Muuzaji)', 'Merchant Registration')}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 mb-6">
              {tr('Jaza TIN/Z-Namba, NIDA na Lipa Namba zako. Admin atahakiki ndani ya dakika 2 hadi 5.', 'Enter TIN/Z-Number, NIDA and Lipa Namba. Admin approves within 2–5 mins.')}
            </p>

            {error && (
              <div className="mb-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <form onSubmit={handleMerchantSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Jina Kamili', 'Full Name')}
                  </label>
                  <input
                    type="text"
                    required
                    value={merchFullName}
                    onChange={(e) => setMerchFullName(e.target.value)}
                    placeholder={tr('Jina lako kamili', 'Your full name')}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Jina la Biashara', 'Business Name')}
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type="text"
                      required
                      value={merchBusinessName}
                      onChange={(e) => setMerchBusinessName(e.target.value)}
                      placeholder="Karafuu Trading Ltd"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Barua Pepe (Email)', 'Email')}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type="email"
                      required
                      value={merchEmail}
                      onChange={(e) => setMerchEmail(e.target.value)}
                      placeholder="biashara@email.com"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Namba ya Simu', 'Phone Number')}
                  </label>
                  <input
                    type="tel"
                    required
                    value={merchPhone}
                    onChange={(e) => setMerchPhone(e.target.value)}
                    placeholder="0777 000 111"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">TIN / Z-Namba</label>
                  <input
                    type="text"
                    required
                    value={merchTinOrZ}
                    onChange={(e) => setMerchTinOrZ(e.target.value)}
                    placeholder="Z-123456 / TIN"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Namba ya NIDA ya Mzanzibari', 'Zanzibar NIDA Number')}
                  </label>
                  <input
                    type="text"
                    required
                    value={merchNida}
                    onChange={(e) => setMerchNida(e.target.value)}
                    placeholder="19900101-71101-..."
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Mahali / Sehemu Ulipo', 'Location')}
                  </label>
                  <select
                    value={merchLocation}
                    onChange={(e) => setMerchLocation(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:border-[#0070F3]"
                  >
                    {ZANZIBAR_LOCATIONS.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Aina ya Biashara Zako', 'Business Type')}
                  </label>
                  <input
                    type="text"
                    required
                    list="zom-business-types"
                    value={merchType}
                    onChange={(e) => setMerchType(e.target.value)}
                    placeholder="Simu, Viatu, Chakula, Nguo..."
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
                  />
                  <datalist id="zom-business-types">
                    {PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Multiple Lipa Namba Section */}
              <div className="bg-stone-50 dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="text-xs font-bold text-[#0A2540] dark:text-white">
                      {tr('Lipa Namba za Biashara (Unaweza Kuweka Nyingi)', 'Merchant Lipa Namba Accounts')}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {tr('Weka Lipa Namba, jina linalotokea, na mtandao husika.', 'Add Lipa Namba, recipient name, and mobile network.')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setLipaRows((prev) => [
                        ...prev,
                        {
                          id: `lipa_${Date.now()}_${prev.length}`,
                          lipaNumber: '',
                          accountName: '',
                          network: MOBILE_MONEY_NETWORKS[1],
                        },
                      ])
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#0070F3] text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {tr('Ongeza Namba', 'Add Number')}
                  </button>
                </div>

                {lipaRows.map((row, idx) => (
                  <div
                    key={row.id}
                    className="bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-700 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end"
                  >
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Lipa Namba #{idx + 1}
                      </label>
                      <input
                        type="text"
                        required={idx === 0}
                        value={row.lipaNumber}
                        onChange={(e) => handleLipaChange(idx, 'lipaNumber', e.target.value)}
                        placeholder="5509888"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {tr('Jina la Lipa Namba', 'Account Name')}
                      </label>
                      <input
                        type="text"
                        required={idx === 0}
                        value={row.accountName}
                        onChange={(e) => handleLipaChange(idx, 'accountName', e.target.value)}
                        placeholder={tr('Jina la biashara', 'Business name')}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                      />
                    </div>
                    <div className="flex items-end gap-2">
                      <div className="flex-1 min-w-0">
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          {tr('Mtandao', 'Network')}
                        </label>
                        <select
                          value={row.network}
                          onChange={(e) => handleLipaChange(idx, 'network', e.target.value)}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                        >
                          {MOBILE_MONEY_NETWORKS.map((net) => (
                            <option key={net} value={net}>
                              {net}
                            </option>
                          ))}
                        </select>
                      </div>
                      {lipaRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setLipaRows((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-2 rounded-lg border border-red-200 dark:border-red-800 text-red-600 hover:bg-red-50 shrink-0"
                          title="Ondoa"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr('Nenosiri la Kuingia', 'Password')}
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={merchPassword}
                  onChange={(e) => setMerchPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#0A2540] dark:bg-sky-600 text-white text-sm font-semibold hover:bg-[#133b63] dark:hover:bg-sky-500 transition-colors disabled:opacity-50"
              >
                {loading ? tr('Inatuma Maombi...', 'Submitting...') : tr('Tuma Usajili Kwa Uhakiki wa Admin', 'Submit for Admin Approval')}
              </button>
            </form>
          </div>
        )}

        {/* Delivery Driver Registration */}
        {screen === 'register_driver' && (
          <div className="max-w-xl mx-auto bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl p-5 sm:p-8">
            <button
              type="button"
              onClick={() => setScreen('register_merchant_role')}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-[#0A2540] dark:hover:text-white mb-5"
            >
              <ArrowLeft className="w-4 h-4" />
              {tr('Rudi Nyuma', 'Go Back')}
            </button>
            <h2 className="text-2xl font-bold text-[#0A2540] dark:text-white">
              {tr('Usajili wa Dereva wa Delivery', 'Delivery Driver Registration')}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 mb-6">
              {tr('Sajili chombo chako cha Bodaboda, Bajaji au Guta ili upokee oda za kusafirisha mizigo Zanzibar.', 'Register your Bodaboda, Bajaji or Guta for Zanzibar deliveries.')}
            </p>

            {error && (
              <div className="mb-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <form onSubmit={handleDriverSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Jina Kamili la Dereva', 'Driver Full Name')}
                  </label>
                  <input
                    type="text"
                    required
                    value={drvFullName}
                    onChange={(e) => setDrvFullName(e.target.value)}
                    placeholder="Juma Ali Ramadhan"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Namba ya Simu', 'Phone')}
                  </label>
                  <input
                    type="tel"
                    required
                    value={drvPhone}
                    onChange={(e) => setDrvPhone(e.target.value)}
                    placeholder="0773 445 566"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Aina ya Chombo', 'Vehicle Type')}
                  </label>
                  <select
                    value={drvVehicle}
                    onChange={(e) => setDrvVehicle(e.target.value as VehicleType)}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    {(Object.keys(VEHICLE_LABELS) as VehicleType[]).map((vt) => (
                      <option key={vt} value={vt}>
                        {VEHICLE_LABELS[vt]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Namba ya Chombo (Plate)', 'Plate Number')}
                  </label>
                  <input
                    type="text"
                    required
                    value={drvPlate}
                    onChange={(e) => setDrvPlate(e.target.value)}
                    placeholder="ZNZ 442 B"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Namba ya NIDA', 'NIDA Number')}
                  </label>
                  <input
                    type="text"
                    required
                    value={drvNida}
                    onChange={(e) => setDrvNida(e.target.value)}
                    placeholder="19930510-71105-..."
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Kituo / Eneo Lako', 'Station / Area')}
                  </label>
                  <select
                    value={drvLocation}
                    onChange={(e) => setDrvLocation(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    {ZANZIBAR_LOCATIONS.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Nenosiri', 'Password')}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={drvPassword}
                    onChange={(e) => setDrvPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Picha Yako (Ukubwa Wowote)', 'Your Photo (Any Size)')}
                  </label>
                  <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                    <Camera className="w-4 h-4 text-[#0070F3]" />
                    <span>{drvAvatarUrl ? tr('Picha Imechaguliwa', 'Photo Selected') : tr('Chagua Picha', 'Pick Photo')}</span>
                    <input type="file" accept="image/*" className="hidden" onChange={handleDriverAvatarPick} />
                  </label>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors disabled:opacity-50"
              >
                {loading ? tr('Inasajili...', 'Submitting...') : tr('Tuma Usajili wa Dereva Kwa Admin', 'Submit Driver Application')}
              </button>
            </form>
          </div>
        )}

        {/* Standard Login (Picture Password ONLY appears if user set it inside their account!) */}
        {screen === 'login' && (
          <div className="max-w-md mx-auto bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl p-5 sm:p-8">
            <button
              type="button"
              onClick={() => setScreen('welcome')}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-[#0A2540] dark:hover:text-white mb-5"
            >
              <ArrowLeft className="w-4 h-4" />
              {tr('Rudi Nyuma', 'Go Back')}
            </button>
            <h2 className="text-2xl font-bold text-[#0A2540] dark:text-white">{tr('Ingia ZOM', 'Sign In to ZOM')}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 mb-5">
              {userHasPicturePass
                ? tr(
                    'Akaunti yako ina Picture Password. Chagua kuingia kwa Nenosiri au Picha.',
                    'Your account has Picture Password enabled. Choose Password or Picture login.'
                  )
                : tr(
                    'Ingiza Username au Namba ya Simu na Nenosiri lako kuingia moja kwa moja.',
                    'Enter your Username or Phone Number and Password to sign in.'
                  )}
            </p>

            {/* ONLY show Picture Password option if the entered account has configured it inside account settings */}
            {userHasPicturePass && (
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 mb-5">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode('password');
                    setError(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                    loginMode === 'password'
                      ? 'bg-white dark:bg-slate-900 text-[#0A2540] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tr('Nenosiri (Password)', 'Password')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode('picture');
                    setError(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    loginMode === 'picture'
                      ? 'bg-white dark:bg-slate-900 text-[#0070F3] shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Grid3X3 className="w-3.5 h-3.5" />
                  Picture Password
                </button>
              </div>
            )}

            {error && (
              <div className="mb-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <form onSubmit={handleUserLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr('Username au Namba ya Simu', 'Username or Phone Number')}
                </label>
                <input
                  type="text"
                  required
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  placeholder={tr('Ingiza username au namba ya simu', 'Enter username or phone number')}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
                />
              </div>

              {loginMode === 'password' || !userHasPicturePass ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr('Nenosiri (Password)', 'Password')}
                  </label>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
                  />
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {tr('Bonyeza Picha Zako 3–6 kwa Mpangilio', 'Tap 3–6 Tiles in Order')} ({loginPicSequence.length}/6)
                    </span>
                    {loginPicSequence.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setLoginPicSequence([])}
                        className="text-red-600 font-semibold"
                      >
                        {tr('Futa', 'Clear')}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {PICTURE_PASSWORD_TILES.map((tile) => {
                      const count = loginPicSequence.filter((id) => id === tile.id).length;
                      return (
                        <button
                          key={tile.id}
                          type="button"
                          onClick={() => togglePicTile(tile.id, loginPicSequence, setLoginPicSequence)}
                          className={`relative p-2.5 rounded-xl border text-center transition-all ${
                            count > 0
                              ? 'border-[#0070F3] bg-sky-50 dark:bg-sky-950/60'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <div className="text-2xl">{tile.emoji}</div>
                          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 mt-0.5">{tile.label}</div>
                          {count > 0 && (
                            <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#0070F3] text-white text-[10px] font-bold flex items-center justify-center">
                              {count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#0070F3] text-white text-sm font-semibold hover:bg-[#005ad1] transition-colors disabled:opacity-50"
              >
                {loading ? tr('Inaingia...', 'Signing in...') : tr('Ingia Sasa', 'Sign In Now')}
              </button>
            </form>
          </div>
        )}

        {/* Admin Login (Accessible via clicking DIBS in footer — NO pre-filled info for Admin security) */}
        {screen === 'admin_login' && (
          <div className="max-w-md mx-auto bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-3xl p-5 sm:p-8">
            <button
              type="button"
              onClick={() => setScreen('welcome')}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-[#0A2540] dark:hover:text-white mb-5"
            >
              <ArrowLeft className="w-4 h-4" />
              {tr('Rudi Nyuma', 'Go Back')}
            </button>
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-[#0A2540] text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-[#0A2540] dark:text-white">{tr('Kuingia kwa Admin', 'Admin Sign In')}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tr('Ingiza taarifa zako za siri za utawala wa ZOM', 'Enter your confidential ZOM admin credentials')}
                </p>
              </div>
            </div>

            {adminHasPicturePass && (
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 mb-4">
                <button
                  type="button"
                  onClick={() => setAdminLoginMode('password')}
                  className={`py-2 rounded-lg text-xs font-bold ${
                    adminLoginMode === 'password'
                      ? 'bg-white dark:bg-slate-900 text-[#0A2540] dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tr('Nenosiri', 'Password')}
                </button>
                <button
                  type="button"
                  onClick={() => setAdminLoginMode('picture')}
                  className={`py-2 rounded-lg text-xs font-bold ${
                    adminLoginMode === 'picture'
                      ? 'bg-white dark:bg-slate-900 text-[#0070F3]'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Picture Password
                </button>
              </div>
            )}

            {needsAdminClaim && !adminClaimed && (
              <div className="my-4 p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-xs text-slate-700 dark:text-slate-200 space-y-1">
                <div className="font-semibold text-[#0A2540] dark:text-sky-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#0070F3]" />
                  Usanidi wa Mara ya Kwanza wa Admin
                </div>
                <p>
                  Weka taarifa zako za Admin kulisajili nenosiri kwa usalama kwenye seva kwa mara ya kwanza.
                </p>
              </div>
            )}

            {error && (
              <div className="my-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <form onSubmit={handleAdminSubmit} className="space-y-4 mt-4" autoComplete="off">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Admin ID / Username
                </label>
                <input
                  type="text"
                  required
                  autoComplete="off"
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  placeholder={tr('Jaza Admin ID yako', 'Enter Admin ID')}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono focus:outline-none focus:border-[#0070F3]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr('Barua Pepe ya Admin', 'Admin Email')}
                </label>
                <input
                  type="email"
                  required
                  autoComplete="off"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder={tr('Jaza barua pepe yako ya Admin', 'Enter Admin email')}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
                />
              </div>

              {adminLoginMode === 'password' || !adminHasPicturePass ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {needsAdminClaim ? tr('Weka Nenosiri Jipya la Admin', 'Create Admin Password') : tr('Nenosiri la Admin', 'Admin Password')}
                  </label>
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    value={adminPasscode}
                    onChange={(e) => setAdminPasscode(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono focus:outline-none focus:border-[#0070F3]"
                  />
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Picture Password ya Admin ({adminPicSequence.length}/6)
                    </span>
                    {adminPicSequence.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAdminPicSequence([])}
                        className="text-red-600 font-semibold"
                      >
                        {tr('Futa', 'Clear')}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {PICTURE_PASSWORD_TILES.map((tile) => {
                      const count = adminPicSequence.filter((id) => id === tile.id).length;
                      return (
                        <button
                          key={tile.id}
                          type="button"
                          onClick={() => togglePicTile(tile.id, adminPicSequence, setAdminPicSequence)}
                          className={`relative p-2.5 rounded-xl border text-center ${
                            count > 0
                              ? 'border-[#0070F3] bg-sky-50 dark:bg-sky-950/60'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900'
                          }`}
                        >
                          <div className="text-xl">{tile.emoji}</div>
                          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">{tile.label}</div>
                          {count > 0 && (
                            <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#0070F3] text-white text-[10px] font-bold flex items-center justify-center">
                              {count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#0A2540] dark:bg-sky-600 text-white text-sm font-semibold hover:bg-[#133b63] dark:hover:bg-sky-500 transition-colors disabled:opacity-50"
              >
                {loading
                  ? tr('Inathibitisha...', 'Verifying...')
                  : needsAdminClaim
                    ? tr('Hifadhi Nenosiri na Ingia kama Admin', 'Save Password & Sign In')
                    : tr('Ingia Kwenye Utawala', 'Sign In to Admin')}
              </button>
            </form>
          </div>
        )}
      </main>

      {/* Footer with discreet Powered by DIBS Admin Trigger */}
      <footer className="py-4 px-4 text-center border-t border-stone-200 dark:border-slate-800 bg-white dark:bg-[#101B2D] text-xs text-slate-500 dark:text-slate-400">
        <span>Zanzibar Online Market · </span>
        <span>Powered by </span>
        <button
          type="button"
          onClick={() => {
            setAdminUsername('');
            setAdminEmail('');
            setAdminPasscode('');
            setAdminPicSequence([]);
            setScreen('admin_login');
            setError(null);
          }}
          className="font-bold text-[#0A2540] dark:text-sky-400 hover:text-[#0070F3] underline-offset-2 hover:underline transition-colors"
        >
          DIBS
        </button>
      </footer>
    </div>
  );
}
