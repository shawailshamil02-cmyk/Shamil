import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  BarChart3,
  Bike,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Edit3,
  ExternalLink,
  Film,
  Flame,
  ImageOff,
  Lock,
  Megaphone,
  Package,
  PackagePlus,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, formatTimeShort, formatTzs, uploadMediaFile } from '../lib/api';
import { useAppPreferences } from '../lib/appPreferences';
import {
  DeliveryItem,
  DriverPublic,
  MerchantPublic,
  PRODUCT_CATEGORIES,
  Product,
  ProductVideo,
  PromoAd,
  ReportItem,
  SizeType,
  SIZE_TYPE_LABELS,
  UserAccount,
  WalletEntry,
  ZOM_HERO_URL,
} from '../types';

interface AdminDashboardViewProps {
  users: UserAccount[];
  merchants: MerchantPublic[];
  drivers: DriverPublic[];
  products: Product[];
  videos: ProductVideo[];
  deliveries: DeliveryItem[];
  promoAds: PromoAd[];
  walletEntries: WalletEntry[];
  reports: ReportItem[];
  onRefreshData: () => Promise<void>;
}

type AdminTab =
  | 'approvals'
  | 'merchants'
  | 'customers'
  | 'drivers'
  | 'products'
  | 'videos'
  | 'promos'
  | 'analytics'
  | 'broadcast'
  | 'sheets';

export function AdminDashboardView({
  users,
  merchants,
  drivers,
  products,
  videos,
  deliveries,
  promoAds,
  walletEntries,
  reports,
  onRefreshData,
}: AdminDashboardViewProps) {
  const { tr } = useAppPreferences();
  const [tab, setTab] = useState<AdminTab>('approvals');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmBulkKey, setConfirmBulkKey] = useState<string | null>(null);

  // Edit user modal
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [editForm, setEditForm] = useState<Partial<UserAccount>>({});

  // Admin post new product (notifies everyone)
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [prodName, setProdName] = useState('');
  const [prodCat, setProdCat] = useState<string>(PRODUCT_CATEGORIES[0]);
  const [prodDesc, setProdDesc] = useState('');
  const [prodSizeType, setProdSizeType] = useState<SizeType>('kawaida');
  const [prodSizeVal, setProdSizeVal] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodImg, setProdImg] = useState(ZOM_HERO_URL);
  const [prodUploadPct, setProdUploadPct] = useState<number | null>(null);

  // Admin post new video (notifies everyone)
  const [showAddVideo, setShowAddVideo] = useState(false);
  const [vidProductId, setVidProductId] = useState('');
  const [vidTitle, setVidTitle] = useState('');
  const [vidUrl, setVidUrl] = useState('');
  const [vidUploadPct, setVidUploadPct] = useState<number | null>(null);

  // Promo Ads form (image for Homepage slide, video for Reels)
  const [adTitle, setAdTitle] = useState('');
  const [adSubtitle, setAdSubtitle] = useState('');
  const [adKind, setAdKind] = useState<'image' | 'video'>('image');
  const [adMediaUrl, setAdMediaUrl] = useState(ZOM_HERO_URL);
  const [adLinkedProductId, setAdLinkedProductId] = useState('');
  const [adExternalUrl, setAdExternalUrl] = useState('');
  const [adCtaLabel, setAdCtaLabel] = useState('');
  const [promoUploadPct, setPromoUploadPct] = useState<number | null>(null);

  // Broadcast form
  const [bcTitle, setBcTitle] = useState('');
  const [bcBody, setBcBody] = useState('');
  const [bcAudience, setBcAudience] = useState<'all' | 'merchants' | 'customers' | 'drivers'>('all');
  const [bcChannel, setBcChannel] = useState<'sms' | 'notification'>('sms');

  // Google Sheets & Reset Store state
  const [sheetsExecUrl, setSheetsExecUrl] = useState('');
  const [sheetsSyncKey, setSheetsSyncKey] = useState('');
  const [sheetsConfigured, setSheetsConfigured] = useState(false);
  const [sheetsLastSyncedAt, setSheetsLastSyncedAt] = useState<string | null>(null);
  const [sheetsLastError, setSheetsLastError] = useState<string | null>(null);
  const [sheetsSpreadsheetUrl, setSheetsSpreadsheetUrl] = useState(
    'https://docs.google.com/spreadsheets/d/1i33eJ5ft2IVd7N5vG_DDZff3LsLvjvuN0C7bth3Zf6A/edit'
  );
  const [sheetsCodeText, setSheetsCodeText] = useState('');
  const [showCodePreview, setShowCodePreview] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [confirmResetStore, setConfirmResetStore] = useState(false);

  useEffect(() => {
    apiFetch<{
      configured: boolean;
      execUrl: string;
      hasSyncKey: boolean;
      lastSyncedAt: string | null;
      lastError: string | null;
      spreadsheetUrl: string;
    }>('/api/admin/sheets-config')
      .then((cfg) => {
        setSheetsConfigured(Boolean(cfg.configured));
        setSheetsExecUrl(cfg.execUrl || '');
        setSheetsLastSyncedAt(cfg.lastSyncedAt || null);
        setSheetsLastError(cfg.lastError || null);
        if (cfg.spreadsheetUrl) setSheetsSpreadsheetUrl(cfg.spreadsheetUrl);
      })
      .catch(() => {});
  }, []);

  const pendingMerchants = merchants.filter((m) => m.status === 'pending');
  const pendingDrivers = drivers.filter((d) => d.status === 'pending');
  const customers = users.filter((u) => u.role === 'customer');
  const openReports = reports.filter((r) => r.status === 'open');

  // Sales & profit reports (Daily, Weekly, Monthly, Yearly + per merchant)
  const analytics = useMemo(() => {
    const now = Date.now();
    const dayMs = 86400000;
    const calc = (ms: number) =>
      walletEntries
        .filter((w) => now - new Date(w.createdAt).getTime() <= ms)
        .reduce(
          (acc, w) => ({
            count: acc.count + 1,
            amount: acc.amount + w.amountTzs,
            profit: acc.profit + w.profitTzs,
          }),
          { count: 0, amount: 0, profit: 0 }
        );

    const perMerchant = merchants.map((m) => {
      const mEntries = walletEntries.filter((w) => w.merchantId === m.id);
      const totalAmount = mEntries.reduce((s, w) => s + w.amountTzs, 0);
      const totalProfit = mEntries.reduce((s, w) => s + w.profitTzs, 0);
      const monthAmount = mEntries
        .filter((w) => now - new Date(w.createdAt).getTime() <= dayMs * 30)
        .reduce((s, w) => s + w.amountTzs, 0);
      return {
        merchant: m,
        salesCount: mEntries.length,
        totalAmount,
        totalProfit,
        monthAmount,
      };
    });

    return {
      daily: calc(dayMs),
      weekly: calc(dayMs * 7),
      monthly: calc(dayMs * 30),
      yearly: calc(dayMs * 365),
      perMerchant,
    };
  }, [walletEntries, merchants]);

  const handleMerchantStatus = async (merchantId: string, status: 'approved' | 'blocked' | 'pending') => {
    setBusyId(merchantId);
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/merchants/${merchantId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await onRefreshData();
      setFeedback(tr('Hali ya mfanyabiashara imesasishwa.', 'Merchant status updated.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleMerchantControls = async (
    merchantId: string,
    payload: { featuredByAdmin?: boolean; billingLocked?: boolean }
  ) => {
    setBusyId(merchantId);
    try {
      await apiFetch(`/api/admin/merchants/${merchantId}/controls`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await onRefreshData();
      setFeedback(tr('Mipangilio ya duka imesasishwa na kutekelezwa mara moja.', 'Merchant controls updated.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDriverStatus = async (driverId: string, status: 'active' | 'blocked' | 'pending') => {
    setBusyId(driverId);
    try {
      await apiFetch(`/api/admin/drivers/${driverId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await onRefreshData();
      setFeedback(tr('Hali ya dereva imesasishwa.', 'Driver status updated.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteDelivery = async (deliveryId: string) => {
    setBusyId(deliveryId);
    try {
      await apiFetch(`/api/admin/deliveries/${deliveryId}`, { method: 'DELETE' });
      await onRefreshData();
      setFeedback(tr('Safari ya delivery imefutwa.', 'Delivery deleted.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleBlockUser = async (user: UserAccount) => {
    setBusyId(user.id);
    try {
      const nextStatus = user.status === 'blocked' ? 'active' : 'blocked';
      await apiFetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await onRefreshData();
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    setBusyId(userId);
    try {
      await apiFetch(`/api/admin/users/${userId}`, { method: 'DELETE' });
      await onRefreshData();
      setFeedback(tr('Usajili umefutwa kabisa.', 'Account deleted permanently.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setBusyId(editingUser.id);
    try {
      await apiFetch(`/api/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify(editForm),
      });
      await onRefreshData();
      setEditingUser(null);
      setFeedback(tr('Taarifa za mtumiaji zimesasishwa na Admin.', 'User details updated by Admin.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveProductPhoto = async (productId: string) => {
    setBusyId(productId);
    try {
      await apiFetch(`/api/products/${productId}`, {
        method: 'PATCH',
        body: JSON.stringify({ imageUrl: '' }),
      });
      await onRefreshData();
      setFeedback(tr('Picha ya bidhaa imeondolewa na Admin.', 'Product photo removed by Admin.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    setBusyId(productId);
    try {
      await apiFetch(`/api/products/${productId}`, { method: 'DELETE' });
      await onRefreshData();
      setFeedback(tr('Bidhaa imefutwa.', 'Product deleted.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleBoostVideo = async (video: ProductVideo) => {
    setBusyId(video.id);
    try {
      await apiFetch(`/api/admin/videos/${video.id}/boost`, {
        method: 'PATCH',
        body: JSON.stringify({ boosted: !video.boostedByAdmin }),
      });
      await onRefreshData();
      setFeedback(
        !video.boostedByAdmin
          ? tr('Video imetangazwa kwa watumiaji wote!', 'Video boosted to everyone!')
          : tr('Boost ya video imeondolewa.', 'Video boost removed.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteVideo = async (videoId: string) => {
    setBusyId(videoId);
    try {
      await apiFetch(`/api/videos/${videoId}`, { method: 'DELETE' });
      await onRefreshData();
      setFeedback(tr('Video imefutwa kabisa.', 'Video deleted permanently.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleAdminCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('admin_prod');
    try {
      await apiFetch('/api/products', {
        method: 'POST',
        body: JSON.stringify({
          name: prodName,
          category: prodCat,
          description: prodDesc,
          sizeType: prodSizeType,
          sizeValue: prodSizeVal,
          priceTzs: Number(prodPrice),
          imageUrl: prodImg,
        }),
      });
      await onRefreshData();
      setShowAddProduct(false);
      setProdName('');
      setProdDesc('');
      setProdSizeVal('');
      setProdPrice('');
      setFeedback(tr('Bidhaa ya Admin imewekwa sokoni na watumiaji wote wamearifiwa!', 'Admin product posted & everyone notified!'));
    } finally {
      setBusyId(null);
    }
  };

  const handleAdminCreateVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('admin_vid');
    try {
      const targetId = vidProductId || '';
      const prod = targetId ? products.find((p) => p.id === targetId) : undefined;
      await apiFetch('/api/videos', {
        method: 'POST',
        body: JSON.stringify({
          productId: targetId || undefined,
          title: vidTitle,
          videoUrl: vidUrl || 'reel://showcase',
          posterUrl: prod?.imageUrl || ZOM_HERO_URL,
        }),
      });
      await onRefreshData();
      setShowAddVideo(false);
      setVidTitle('');
      setVidUrl('');
      setFeedback(tr('Video ya Admin imewekwa na watumiaji wote wamearifiwa!', 'Admin video published & everyone notified!'));
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkDeleteMerchantContent = async (
    merchantId: string,
    scope: 'products' | 'videos' | 'all'
  ) => {
    const key = `${merchantId}:${scope}`;
    if (confirmBulkKey !== key) {
      setConfirmBulkKey(key);
      return;
    }
    setConfirmBulkKey(null);
    setBusyId(key);
    setFeedback(null);
    try {
      const res = await apiFetch<{ deletedProducts: number; deletedVideos: number }>(
        `/api/admin/merchants/${merchantId}/content?scope=${scope}`,
        { method: 'DELETE' }
      );
      await onRefreshData();
      setFeedback(
        tr(
          `Zimefutwa: Bidhaa ${res.deletedProducts} na Video ${res.deletedVideos}.`,
          `Deleted: ${res.deletedProducts} products and ${res.deletedVideos} videos.`
        )
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSheetsConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('sheets_save');
    setFeedback(null);
    try {
      const res = await apiFetch<{
        configured: boolean;
        execUrl: string;
        lastSyncedAt: string | null;
        lastError: string | null;
      }>('/api/admin/sheets-config', {
        method: 'POST',
        body: JSON.stringify({
          execUrl: sheetsExecUrl.trim(),
          syncKey: sheetsSyncKey.trim() || undefined,
        }),
      });
      setSheetsConfigured(Boolean(res.configured));
      setSheetsLastSyncedAt(res.lastSyncedAt || null);
      setSheetsLastError(res.lastError || null);
      setFeedback(
        tr(
          'Google Sheets Web App URL imehifadhiwa na kuunganishwa!',
          'Google Sheets Web App URL saved & connected!'
        )
      );
    } catch (err) {
      setSheetsLastError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleTriggerSheetsSync = async (direction: 'push' | 'pull') => {
    setBusyId(`sheets_${direction}`);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        lastSyncedAt?: string;
        lastError?: string | null;
        updated?: boolean;
      }>('/api/admin/sheets-sync', {
        method: 'POST',
        body: JSON.stringify({ direction }),
      });
      setSheetsLastSyncedAt(res.lastSyncedAt || new Date().toISOString());
      setSheetsLastError(res.lastError || null);
      if (direction === 'pull') {
        await onRefreshData();
      }
      setFeedback(
        direction === 'push'
          ? tr('Data zote zimetumwa kwenda Google Sheet!', 'All store data pushed to Google Sheet!')
          : tr('Data zimesawazishwa kutoka Google Sheet!', 'Synced data from Google Sheet!')
      );
    } catch (err) {
      setSheetsLastError(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopySheetsCode = async () => {
    setBusyId('sheets_code');
    try {
      let code = sheetsCodeText;
      if (!code) {
        const res = await apiFetch<{ code: string }>('/api/admin/sheets-code');
        code = res.code;
        setSheetsCodeText(code);
      }
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
      setFeedback(tr('Kodi ya Code.gs imenakiliwa! Iweke kwenye Apps Script.', 'Code.gs copied to clipboard!'));
    } finally {
      setBusyId(null);
    }
  };

  const handleResetStore = async () => {
    if (!confirmResetStore) {
      setConfirmResetStore(true);
      return;
    }
    setConfirmResetStore(false);
    setBusyId('reset_store');
    try {
      await apiFetch('/api/admin/reset-store', { method: 'POST' });
      await onRefreshData();
      setFeedback(tr('Soko limefutwa na kuanza upya likiwa tupu kabisa.', 'Marketplace reset to completely empty.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleCreatePromoAd = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('promo');
    try {
      await apiFetch('/api/admin/promo-ads', {
        method: 'POST',
        body: JSON.stringify({
          title: adTitle,
          subtitle: adSubtitle,
          kind: adKind,
          mediaUrl: adMediaUrl,
          linkedProductId: adLinkedProductId || undefined,
          externalUrl: adExternalUrl || undefined,
          ctaLabel: adCtaLabel || undefined,
        }),
      });
      await onRefreshData();
      setAdTitle('');
      setAdSubtitle('');
      setAdExternalUrl('');
      setAdCtaLabel('');
      setFeedback(tr('Tangazo jipya limewekwa kwenye Homepage na watumiaji wamearifiwa!', 'Promo published to Homepage & users notified!'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeletePromo = async (id: string) => {
    setBusyId(id);
    try {
      await apiFetch(`/api/admin/promo-ads/${id}`, { method: 'DELETE' });
      await onRefreshData();
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveReport = async (reportId: string) => {
    setBusyId(reportId);
    try {
      await apiFetch(`/api/admin/reports/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'resolved', adminNote: 'Imeshughulikiwa na Admin wa ZOM.' }),
      });
      await onRefreshData();
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    setBusyId(reportId);
    try {
      await apiFetch(`/api/admin/reports/${reportId}`, { method: 'DELETE' });
      await onRefreshData();
      setFeedback(tr('Ripoti imefutwa.', 'Report deleted.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('broadcast');
    try {
      const res = await apiFetch<{ sentCount: number }>('/api/admin/broadcast', {
        method: 'POST',
        body: JSON.stringify({
          title: bcTitle,
          body: bcBody,
          audience: bcAudience,
          channel: bcChannel,
        }),
      });
      setBcTitle('');
      setBcBody('');
      setFeedback(tr(`Tangazo limetumwa kwa watumiaji ${res.sentCount}!`, `Broadcast sent to ${res.sentCount} users!`));
    } finally {
      setBusyId(null);
    }
  };

  const cardClass =
    'bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-2xl';
  const inputClass =
    'px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#072540] dark:text-white">
          {tr('Utawala wa Zanzibar Online Market (Admin)', 'ZOM Admin Command Center')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          {tr(
            'Simamia kila kitu: hakiki wafanyabiashara na madereva, futa/tangaza video, ondoa picha, dhibiti bidhaa, matangazo na ripoti.',
            'Full marketplace leadership: approve users, boost/delete videos, remove product photos, control ads, and handle reports.'
          )}
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className={`${cardClass} p-4`}>
          <div className="text-xs text-slate-500 dark:text-slate-400">{tr('Maombi Mapya', 'Pending Approvals')}</div>
          <div className="text-2xl font-bold font-mono text-[#0070F3] mt-1 tabular-nums">
            {pendingMerchants.length + pendingDrivers.length}
          </div>
        </div>
        <div className={`${cardClass} p-4`}>
          <div className="text-xs text-slate-500 dark:text-slate-400">{tr('Wauzaji · Madereva', 'Merchants · Drivers')}</div>
          <div className="text-2xl font-bold font-mono text-[#072540] dark:text-white mt-1 tabular-nums">
            {merchants.length} · {drivers.length}
          </div>
        </div>
        <div className={`${cardClass} p-4`}>
          <div className="text-xs text-slate-500 dark:text-slate-400">{tr('Bidhaa · Video', 'Products · Reels')}</div>
          <div className="text-2xl font-bold font-mono text-[#072540] dark:text-white mt-1 tabular-nums">
            {products.length} · {videos.length}
          </div>
        </div>
        <div className={`${cardClass} p-4`}>
          <div className="text-xs text-slate-500 dark:text-slate-400">{tr('Ripoti Wazi', 'Open Reports')}</div>
          <div className="text-2xl font-bold font-mono text-red-600 dark:text-red-400 mt-1 tabular-nums">
            {openReports.length}
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'approvals' as AdminTab, label: `${tr('Uthibitisho', 'Approvals')} (${pendingMerchants.length + pendingDrivers.length})`, icon: ShieldCheck },
          { id: 'merchants' as AdminTab, label: `${tr('Wafanyabiashara', 'Merchants')} (${merchants.length})`, icon: Store },
          { id: 'customers' as AdminTab, label: `${tr('Wateja', 'Customers')} (${customers.length})`, icon: Users },
          { id: 'drivers' as AdminTab, label: `${tr('Madereva', 'Drivers')} (${drivers.length})`, icon: Bike },
          { id: 'products' as AdminTab, label: `${tr('Bidhaa', 'Products')} (${products.length})`, icon: Package },
          { id: 'videos' as AdminTab, label: `${tr('Video & Reels', 'Videos & Boost')} (${videos.length})`, icon: Film },
          { id: 'promos' as AdminTab, label: `${tr('Matangazo', 'Promos')} (${promoAds.length})`, icon: Sparkles },
          { id: 'analytics' as AdminTab, label: `${tr('Ripoti & Fedha', 'Analytics')} (${openReports.length})`, icon: BarChart3 },
          { id: 'broadcast' as AdminTab, label: tr('Tuma SMS', 'Broadcast'), icon: Megaphone },
          { id: 'sheets' as AdminTab, label: 'Google Sheets DB', icon: Database },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 min-h-[42px] ${
                tab === item.id
                  ? 'bg-[#072540] dark:bg-sky-600 text-white'
                  : 'bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-800 dark:text-emerald-200">
          {feedback}
        </div>
      )}

      {/* Pending Merchants & Drivers */}
      {tab === 'approvals' && (
        <div className="space-y-6">
          <div className="space-y-3">
            <h2 className="text-base font-bold text-[#072540] dark:text-white">
              {tr('Wafanyabiashara Wanaosubiri', 'Pending Merchants')} ({pendingMerchants.length})
            </h2>
            {pendingMerchants.length === 0 ? (
              <div className={`${cardClass} p-6 text-center text-sm text-slate-500 dark:text-slate-400`}>
                {tr('Hakuna mfanyabiashara anayesubiri uthibitisho.', 'No pending merchant approvals.')}
              </div>
            ) : (
              pendingMerchants.map((m) => (
                <div key={m.id} className={`${cardClass} p-5 space-y-3`}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-bold text-[#072540] dark:text-white">{m.businessName}</h3>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {m.fullName} · {m.businessType} · {m.location}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => handleMerchantStatus(m.id, 'approved')}
                        className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 min-h-[40px]"
                      >
                        <CheckCircle2 className="w-4 h-4" /> {tr('Kubali & Fungua', 'Approve & Open')}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => handleMerchantStatus(m.id, 'blocked')}
                        className="px-4 py-2 rounded-xl border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 text-xs font-semibold min-h-[40px]"
                      >
                        {tr('Kataa / Block', 'Reject / Block')}
                      </button>
                    </div>
                  </div>
                  <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-stone-50 dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-xl p-3.5">
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">TIN / Z-Namba</dt>
                      <dd className="font-mono font-semibold text-slate-900 dark:text-white">{m.tinOrZNumber}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">NIDA</dt>
                      <dd className="font-mono font-semibold text-slate-900 dark:text-white">{m.nidaNumber}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Lipa Namba · Simu</dt>
                      <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                        {m.lipaNumber} · {m.phone}
                      </dd>
                    </div>
                  </dl>
                </div>
              ))
            )}
          </div>

          <div className="space-y-3">
            <h2 className="text-base font-bold text-[#072540] dark:text-white">
              {tr('Madereva wa Delivery Wanaosubiri', 'Pending Drivers')} ({pendingDrivers.length})
            </h2>
            {pendingDrivers.length === 0 ? (
              <div className={`${cardClass} p-6 text-center text-sm text-slate-500 dark:text-slate-400`}>
                {tr('Hakuna dereva anayesubiri uthibitisho.', 'No pending driver approvals.')}
              </div>
            ) : (
              pendingDrivers.map((d) => (
                <div key={d.id} className={`${cardClass} p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
                  <div>
                    <h3 className="text-base font-bold text-[#072540] dark:text-white">
                      {d.fullName} ({d.vehicleType.toUpperCase()} · {d.plateNumber})
                    </h3>
                    <div className="text-xs text-slate-600 dark:text-slate-400 font-mono">
                      {d.phone} · NIDA: {d.nidaNumber} · {d.location}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => handleDriverStatus(d.id, 'active')}
                      className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold min-h-[40px]"
                    >
                      {tr('Kubali Dereva', 'Approve Driver')}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => handleDriverStatus(d.id, 'blocked')}
                      className="px-4 py-2 rounded-xl border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 text-xs font-semibold min-h-[40px]"
                    >
                      {tr('Kataa', 'Reject')}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Merchants Tab */}
      {tab === 'merchants' && (
        <div className="space-y-3">
          {merchants.map((m) => {
            const ownerUser = users.find((u) => u.id === m.ownerId);
            return (
              <div key={m.id} className={`${cardClass} p-4 sm:p-5 space-y-3`}>
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-[#072540] dark:text-white">{m.businessName}</span>
                      <span className="text-slate-500 dark:text-slate-400">({m.fullName})</span>
                      {m.featuredByAdmin && (
                        <span className="px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-900 text-[#0070F3] dark:text-sky-300 font-bold">
                          Featured
                        </span>
                      )}
                      {m.billingLocked && (
                        <span className="px-2 py-0.5 rounded-md bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 font-bold">
                          {tr('Duka Limefungwa', 'Billing Locked')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 font-mono">
                      {m.phone} · {m.location} · Lipa: {m.lipaNumber} · TIN: {m.tinOrZNumber}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === m.id}
                      onClick={() => handleMerchantControls(m.id, { featuredByAdmin: !m.featuredByAdmin })}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1 min-h-[38px] ${
                        m.featuredByAdmin
                          ? 'bg-[#0070F3] text-white'
                          : 'border border-stone-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {m.featuredByAdmin ? tr('Ondoa Featured', 'Unfeature') : tr('Weka Featured', 'Feature')}
                    </button>

                    <button
                      type="button"
                      disabled={busyId === m.id}
                      onClick={() => handleMerchantControls(m.id, { billingLocked: !m.billingLocked })}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1 min-h-[38px] ${
                        m.billingLocked
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                      }`}
                    >
                      {m.billingLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                      {m.billingLocked ? tr('Fungua Duka', 'Unlock Store') : tr('Funga Duka', 'Lock Store')}
                    </button>

                    {ownerUser && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUser(ownerUser);
                            setEditForm({ ...ownerUser });
                          }}
                          className="px-3 py-2 rounded-xl border border-stone-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1 min-h-[38px]"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> {tr('Hariri', 'Edit')}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === ownerUser.id}
                          onClick={() => handleDeleteUser(ownerUser.id)}
                          className="px-3 py-2 rounded-xl border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-400 inline-flex items-center gap-1 min-h-[38px]"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> {tr('Futa Akaunti', 'Delete User')}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Admin Bulk Delete Merchant Content Controls */}
                <div className="pt-2 border-t border-stone-100 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-500 dark:text-slate-400 font-semibold">
                    {tr('Futa kwa Pamoja:', 'Bulk Delete:')}
                  </span>
                  {(
                    [
                      { scope: 'products' as const, label: tr('Futa Bidhaa Zote', 'Delete All Products') },
                      { scope: 'videos' as const, label: tr('Futa Video Zote', 'Delete All Videos') },
                      { scope: 'all' as const, label: tr('Futa Bidhaa + Video', 'Delete All Content') },
                    ]
                  ).map((item) => {
                    const key = `${m.id}:${item.scope}`;
                    const armed = confirmBulkKey === key;
                    return (
                      <button
                        key={item.scope}
                        type="button"
                        disabled={busyId === key}
                        onClick={() => handleBulkDeleteMerchantContent(m.id, item.scope)}
                        className={`px-2.5 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1 transition-colors ${
                          armed
                            ? 'bg-red-600 text-white'
                            : 'border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40'
                        }`}
                      >
                        <Trash2 className="w-3 h-3" />
                        {armed ? tr('Bonyeza Tena Kuthibitisha', 'Confirm Delete?') : item.label}
                      </button>
                    );
                  })}
                  {confirmBulkKey?.startsWith(`${m.id}:`) && (
                    <button
                      type="button"
                      onClick={() => setConfirmBulkKey(null)}
                      className="text-slate-500 hover:text-slate-700 dark:text-slate-400 font-semibold px-2"
                    >
                      {tr('Ghairi', 'Cancel')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Customers Tab */}
      {tab === 'customers' && (
        <div className="space-y-3">
          {customers.map((u) => (
            <div
              key={u.id}
              className={`${cardClass} p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3`}
            >
              <div>
                <div className="text-base font-bold text-[#072540] dark:text-white">
                  {u.fullName} <span className="text-xs font-mono text-slate-500">@{u.username}</span>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 font-mono">
                  {u.phone} · {u.location} · {u.status}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingUser(u);
                    setEditForm({ ...u });
                  }}
                  className="px-3 py-2 rounded-xl border border-stone-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1 min-h-[38px]"
                >
                  <Edit3 className="w-3.5 h-3.5" /> {tr('Hariri', 'Edit')}
                </button>
                <button
                  type="button"
                  disabled={busyId === u.id}
                  onClick={() => handleToggleBlockUser(u)}
                  className="px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 text-xs font-semibold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1 min-h-[38px]"
                >
                  <Ban className="w-3.5 h-3.5" />
                  {u.status === 'blocked' ? tr('Fungua', 'Unblock') : 'Block'}
                </button>
                <button
                  type="button"
                  disabled={busyId === u.id}
                  onClick={() => handleDeleteUser(u.id)}
                  className="px-3 py-2 rounded-xl border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-400 inline-flex items-center gap-1 min-h-[38px]"
                >
                  <Trash2 className="w-3.5 h-3.5" /> {tr('Futa', 'Delete')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Drivers Tab */}
      {tab === 'drivers' && (
        <div className="space-y-4">
          <div className="space-y-3">
            {drivers.map((d) => {
              const drvUser = users.find((u) => u.id === d.id);
              return (
                <div
                  key={d.id}
                  className={`${cardClass} p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3`}
                >
                  <div className="flex items-center gap-3">
                    {d.avatarUrl && (
                      <img
                        src={d.avatarUrl}
                        alt={d.fullName}
                        className="w-12 h-12 rounded-full object-cover border border-stone-200 dark:border-slate-700"
                      />
                    )}
                    <div>
                      <div className="text-base font-bold text-[#072540] dark:text-white">
                        {d.fullName} · {d.vehicleType.toUpperCase()} ({d.plateNumber})
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 font-mono">
                        {d.phone} · {d.location} · NIDA: {d.nidaNumber || '-'} · {d.status}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => handleDriverStatus(d.id, d.status === 'blocked' ? 'active' : 'blocked')}
                      className="px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 text-xs font-semibold text-amber-800 dark:text-amber-300 min-h-[38px]"
                    >
                      {d.status === 'blocked' ? tr('Fungua Dereva', 'Unblock Driver') : tr('Block Dereva', 'Block Driver')}
                    </button>
                    {drvUser && (
                      <button
                        type="button"
                        disabled={busyId === drvUser.id}
                        onClick={() => handleDeleteUser(drvUser.id)}
                        className="px-3 py-2 rounded-xl border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-400 min-h-[38px]"
                      >
                        {tr('Futa', 'Delete')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className={`${cardClass} p-5 space-y-3`}>
            <h3 className="text-base font-bold text-[#072540] dark:text-white">
              {tr('Safari za Delivery', 'Active Deliveries')} ({deliveries.length})
            </h3>
            {deliveries.map((del) => (
              <div
                key={del.id}
                className="p-3 rounded-xl bg-stone-50 dark:bg-slate-900 border border-stone-200 dark:border-slate-800 text-xs flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-mono font-bold text-[#072540] dark:text-white">{del.deliveryCode}</span> ·{' '}
                  {del.cargoSummary} ({del.pickupLocation} → {del.dropoffLocation})
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#0070F3] dark:text-sky-400">
                    {del.driverSnapshot.fullName} · {del.agreedFeeTzs ? formatTzs(del.agreedFeeTzs) : del.status}
                  </span>
                  <button
                    type="button"
                    disabled={busyId === del.id}
                    onClick={() => handleDeleteDelivery(del.id)}
                    className="px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 font-semibold"
                  >
                    {tr('Futa', 'Delete')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Products Tab (Admin Full Control: Create, Remove Photo, Delete Product) */}
      {tab === 'products' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowAddProduct((v) => !v)}
              className="px-4 py-2.5 rounded-xl bg-[#0070F3] text-white text-xs font-semibold inline-flex items-center gap-1.5 min-h-[40px]"
            >
              <PackagePlus className="w-4 h-4" />
              {tr('Admin Weka Bidhaa Mpya (Arifu Wote)', 'Admin Add Product (Notify All)')}
            </button>
          </div>

          {showAddProduct && (
            <form onSubmit={handleAdminCreateProduct} className={`${cardClass} p-5 space-y-3 max-w-xl`}>
              <h3 className="text-base font-bold text-[#072540] dark:text-white">
                {tr('Admin Weka Bidhaa Sokoni', 'Admin Post Product')}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder={tr('Jina la bidhaa', 'Product name')}
                  className={inputClass}
                />
                <select value={prodCat} onChange={(e) => setProdCat(e.target.value)} className={inputClass}>
                  {PRODUCT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <textarea
                required
                rows={2}
                value={prodDesc}
                onChange={(e) => setProdDesc(e.target.value)}
                placeholder={tr('Maelezo ya bidhaa...', 'Product description...')}
                className={`w-full ${inputClass}`}
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={prodSizeType}
                  onChange={(e) => setProdSizeType(e.target.value as SizeType)}
                  className={inputClass}
                >
                  {(Object.keys(SIZE_TYPE_LABELS) as SizeType[]).map((k) => (
                    <option key={k} value={k}>{SIZE_TYPE_LABELS[k]}</option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={prodSizeVal}
                  onChange={(e) => setProdSizeVal(e.target.value)}
                  placeholder="Size (mf. 42)"
                  className={inputClass}
                />
                <input
                  type="number"
                  required
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  placeholder="Bei (TZS)"
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div className="space-y-2">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-stone-300 dark:border-slate-700 text-xs font-semibold cursor-pointer">
                  <Upload className="w-4 h-4" />
                  {tr('Pakia Picha (Ukubwa Wowote)', 'Upload Photo (Any Size)')}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setProdUploadPct(1);
                      try {
                        const url = await uploadMediaFile(f, undefined, setProdUploadPct, 'Picha ya Bidhaa');
                        setProdImg(url);
                      } finally {
                        setTimeout(() => setProdUploadPct(null), 1500);
                      }
                    }}
                  />
                </label>
                {prodUploadPct !== null && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-semibold">
                      <span>{prodUploadPct >= 100 ? tr('Kimekamilika!', 'Complete!') : tr('Inapakia...', 'Uploading...')}</span>
                      <span className="font-mono">{prodUploadPct}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-stone-200 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-[#0070F3]" style={{ width: `${prodUploadPct}%` }} />
                    </div>
                  </div>
                )}
              </div>
              <button
                type="submit"
                disabled={busyId === 'admin_prod'}
                className="w-full py-2.5 rounded-xl bg-[#0070F3] text-white text-sm font-semibold"
              >
                {tr('Chapisha Bidhaa kwa Wote', 'Publish Product to Everyone')}
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {products.map((p) => (
              <div key={p.id} className={`${cardClass} p-4 flex flex-col justify-between gap-3`}>
                <div className="flex items-start gap-3">
                  {p.imageUrl ? (
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-xl object-cover shrink-0 bg-stone-100 dark:bg-slate-900"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-stone-100 dark:bg-slate-900 flex items-center justify-center shrink-0 text-slate-400">
                      <ImageOff className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-400">{formatTimeShort(p.createdAt)}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{p.merchantName}</div>
                    <div className="text-sm font-bold text-[#072540] dark:text-white truncate">{p.name}</div>
                    <div className="text-xs font-mono font-bold text-[#0070F3] dark:text-sky-400 mt-0.5">
                      {formatTzs(p.priceTzs)}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {p.imageUrl && (
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => handleRemoveProductPhoto(p.id)}
                      className="py-2 rounded-xl border border-amber-300 dark:border-amber-700 text-xs font-semibold text-amber-800 dark:text-amber-300 inline-flex items-center justify-center gap-1"
                    >
                      <ImageOff className="w-3.5 h-3.5" /> {tr('Ondoa Picha', 'Remove Photo')}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => handleDeleteProduct(p.id)}
                    className={`py-2 rounded-xl border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-400 inline-flex items-center justify-center gap-1 ${
                      !p.imageUrl ? 'col-span-2' : ''
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" /> {tr('Futa Bidhaa', 'Delete Product')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Dedicated Videos & Reels Tab (Boost Merchant Videos + Delete Any Video + Upload Admin Video) */}
      {tab === 'videos' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#072540] dark:text-white">
                {tr('Usimamizi wa Video & Reels (Tangaza kwa Watu Wengi)', 'Video & Reels Control (Boost & Moderate)')}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {tr(
                  'Bonyeza "Tangaza Kwa Wote" ili video ya mfanyabiashara ionekane juu kwa watu wengi zaidi au "Futa" kuiondoa.',
                  'Click "Boost to Everyone" to promote any merchant video prominently or "Delete" to remove it.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddVideo((v) => !v)}
              className="px-4 py-2.5 rounded-xl bg-[#072540] dark:bg-sky-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 min-h-[40px]"
            >
              <Film className="w-4 h-4" />
              {tr('Admin Weka Video Mpya', 'Admin Post Video')}
            </button>
          </div>

          {showAddVideo && (
            <form onSubmit={handleAdminCreateVideo} className={`${cardClass} p-5 space-y-3 max-w-xl`}>
              <h3 className="text-base font-bold text-[#072540] dark:text-white">
                {tr('Admin Weka Video (Kila Mtu Ataona)', 'Admin Publish Video (Everyone Sees)')}
              </h3>
              <select
                value={vidProductId}
                onChange={(e) => setVidProductId(e.target.value)}
                className={`w-full ${inputClass}`}
              >
                <option value="">-- {tr('Video ya Tangazo Bila Bidhaa', 'Promo Video Without Product')} --</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.merchantName})</option>
                ))}
              </select>
              <input
                type="text"
                required
                value={vidTitle}
                onChange={(e) => setVidTitle(e.target.value)}
                placeholder={tr('Kichwa cha video...', 'Video title...')}
                className={`w-full ${inputClass}`}
              />
              <div className="space-y-2">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-stone-300 dark:border-slate-700 text-xs font-semibold cursor-pointer">
                  <Upload className="w-4 h-4" />
                  {vidUrl ? tr('Video Imepakiwa', 'Video Uploaded') : tr('Pakia Video (MP4/WebM)', 'Upload Video (MP4/WebM)')}
                  <input
                    type="file"
                    accept="video/mp4,video/webm"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setVidUploadPct(1);
                      try {
                        const url = await uploadMediaFile(f, undefined, setVidUploadPct, 'Video ya Admin');
                        setVidUrl(url);
                      } finally {
                        setTimeout(() => setVidUploadPct(null), 1500);
                      }
                    }}
                  />
                </label>
                {vidUploadPct !== null && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-semibold">
                      <span>{vidUploadPct >= 100 ? tr('Kimekamilika!', 'Complete!') : tr('Inapakia...', 'Uploading...')}</span>
                      <span className="font-mono">{vidUploadPct}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-stone-200 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-[#0070F3]" style={{ width: `${vidUploadPct}%` }} />
                    </div>
                  </div>
                )}
              </div>
              <button
                type="submit"
                disabled={busyId === 'admin_vid'}
                className="w-full py-2.5 rounded-xl bg-[#0070F3] text-white text-sm font-semibold"
              >
                {tr('Chapisha Video kwa Wote', 'Publish Video to Everyone')}
              </button>
            </form>
          )}

          {videos.length === 0 ? (
            <div className={`${cardClass} p-8 text-center text-sm text-slate-500 dark:text-slate-400`}>
              {tr('Hakuna video zilizopandishwa bado.', 'No videos uploaded yet.')}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {videos.map((v) => (
                <div key={v.id} className={`${cardClass} p-4 flex flex-col justify-between gap-3`}>
                  <div className="flex items-start gap-3">
                    <img
                      src={v.posterUrl || ZOM_HERO_URL}
                      alt={v.title}
                      referrerPolicy="no-referrer"
                      className="w-16 h-20 rounded-xl object-cover bg-slate-900 shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {v.boostedByAdmin && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-bold">
                            <Flame className="w-3 h-3" /> Boosted
                          </span>
                        )}
                        <span className="text-[11px] text-slate-400">{formatTimeShort(v.createdAt)}</span>
                      </div>
                      <div className="text-xs font-bold text-[#0891B2] dark:text-sky-400 truncate">
                        {v.merchantName}
                      </div>
                      <div className="text-sm font-bold text-[#072540] dark:text-white line-clamp-2">
                        {v.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {v.productName} · Likes: {v.likesCount} · Views: {v.viewsCount || 0}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-stone-100 dark:border-slate-800">
                    <button
                      type="button"
                      disabled={busyId === v.id}
                      onClick={() => handleBoostVideo(v)}
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1 ${
                        v.boostedByAdmin
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-[#0070F3] text-white'
                      }`}
                    >
                      <Flame className="w-3.5 h-3.5" />
                      {v.boostedByAdmin ? tr('Ondoa Boost', 'Unboost') : tr('Tangaza Kwa Wote', 'Boost Video')}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === v.id}
                      onClick={() => handleDeleteVideo(v.id)}
                      className="py-2 px-2.5 rounded-xl border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-400 inline-flex items-center justify-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> {tr('Futa Video', 'Delete Video')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Promo Ads Manager */}
      {tab === 'promos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleCreatePromoAd} className={`lg:col-span-5 ${cardClass} p-5 space-y-4`}>
            <h2 className="text-base font-bold text-[#072540] dark:text-white">
              {tr('Ongeza Tangazo (Picha -> Slide, Video -> Sehemu ya Video)', 'Add Promo (Image -> Slide, Video -> Reels)')}
            </h2>
            <div className="grid grid-cols-2 gap-2">
              {(['image', 'video'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setAdKind(k)}
                  className={`py-2 rounded-xl border text-xs font-semibold ${
                    adKind === k
                      ? 'border-[#0070F3] bg-sky-50 dark:bg-sky-950/60 text-[#072540] dark:text-sky-300'
                      : 'border-stone-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {k === 'image' ? tr('Picha Slide (Homepage)', 'Image Slide (Home)') : tr('Video (Sehemu ya Video)', 'Video (Reels)')}
                </button>
              ))}
            </div>
            <input
              type="text"
              required
              value={adTitle}
              onChange={(e) => setAdTitle(e.target.value)}
              placeholder={tr('Kichwa cha tangazo', 'Ad headline')}
              className={`w-full ${inputClass}`}
            />
            <textarea
              required
              rows={2}
              value={adSubtitle}
              onChange={(e) => setAdSubtitle(e.target.value)}
              placeholder={tr('Maelezo mafupi ya tangazo...', 'Ad description...')}
              className={`w-full ${inputClass}`}
            />
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {tr('Unganisha na Bidhaa (Hiari)', 'Link to Product (Optional)')}
              </label>
              <select
                value={adLinkedProductId}
                onChange={(e) => setAdLinkedProductId(e.target.value)}
                className={`w-full ${inputClass}`}
              >
                <option value="">-- {tr('Bila Bidhaa', 'No Product')} --</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.merchantName})</option>
                ))}
              </select>
            </div>
            <input
              type="url"
              value={adExternalUrl}
              onChange={(e) => setAdExternalUrl(e.target.value)}
              placeholder="https://... (Hiari)"
              className={`w-full ${inputClass}`}
            />
            <input
              type="text"
              value={adCtaLabel}
              onChange={(e) => setAdCtaLabel(e.target.value)}
              placeholder={tr('Jina la kitufe (Mfano: Nunua Sasa)', 'CTA Label')}
              className={`w-full ${inputClass}`}
            />
            <div className="space-y-2">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-stone-300 dark:border-slate-700 text-xs font-semibold cursor-pointer">
                <Upload className="w-4 h-4" />
                {adKind === 'video' ? tr('Pakia Video ya Tangazo', 'Upload Promo Video') : tr('Pakia Picha ya Tangazo', 'Upload Promo Photo')}
                <input
                  type="file"
                  accept={adKind === 'video' ? 'video/mp4,video/webm' : 'image/*'}
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setPromoUploadPct(1);
                    try {
                      const url = await uploadMediaFile(
                        f,
                        undefined,
                        setPromoUploadPct,
                        adKind === 'video' ? 'Video ya Tangazo' : 'Picha ya Tangazo'
                      );
                      setAdMediaUrl(url);
                    } finally {
                      setTimeout(() => setPromoUploadPct(null), 1500);
                    }
                  }}
                />
              </label>
              {promoUploadPct !== null && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-semibold">
                    <span>{promoUploadPct >= 100 ? tr('Kimekamilika!', 'Complete!') : tr('Inapakia...', 'Uploading...')}</span>
                    <span className="font-mono">{promoUploadPct}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-stone-200 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-[#0070F3]" style={{ width: `${promoUploadPct}%` }} />
                  </div>
                </div>
              )}
            </div>
            <button
              type="submit"
              disabled={busyId === 'promo'}
              className="w-full py-3 rounded-xl bg-[#0070F3] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> {tr('Weka Tangazo Sokoni', 'Publish Promo')}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {promoAds.map((ad) => (
              <div key={ad.id} className={`${cardClass} p-4 flex items-center justify-between gap-3`}>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase text-[#0070F3] dark:text-sky-400">{ad.kind}</div>
                  <div className="text-sm font-bold text-[#072540] dark:text-white truncate">{ad.title}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">{ad.subtitle}</div>
                </div>
                <button
                  type="button"
                  disabled={busyId === ad.id}
                  onClick={() => handleDeletePromo(ad.id)}
                  className="px-3 py-2 rounded-xl border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 text-xs font-semibold shrink-0"
                >
                  {tr('Futa', 'Delete')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sales Reports & Customer Reports */}
      {tab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {[
              { label: tr('Mauzo ya Leo', 'Today'), d: analytics.daily },
              { label: tr('Mauzo ya Wiki', 'This Week'), d: analytics.weekly },
              { label: tr('Mauzo ya Mwezi', 'This Month'), d: analytics.monthly },
              { label: tr('Mauzo ya Mwaka', 'This Year'), d: analytics.yearly },
            ].map((card) => (
              <div key={card.label} className={`${cardClass} p-4`}>
                <div className="text-xs text-slate-500 dark:text-slate-400">{card.label} ({card.d.count})</div>
                <div className="text-lg font-bold font-mono text-[#072540] dark:text-white mt-1 tabular-nums">
                  {formatTzs(card.d.amount)}
                </div>
                <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  {tr('Faida:', 'Profit:')} {formatTzs(card.d.profit)}
                </div>
              </div>
            ))}
          </div>

          <div className={`${cardClass} p-5 space-y-3`}>
            <h3 className="text-base font-bold text-[#072540] dark:text-white">
              {tr('Ripoti ya Mapato Kwa Kila Mfanyabiashara', 'Revenue by Merchant')}
            </h3>
            <div className="divide-y divide-stone-100 dark:divide-slate-800">
              {analytics.perMerchant.map((row) => (
                <div key={row.merchant.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <div>
                    <div className="font-bold text-[#072540] dark:text-white">{row.merchant.businessName}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {row.salesCount} mauzo · {formatTzs(row.monthAmount)}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="font-mono font-bold text-[#072540] dark:text-sky-300">{formatTzs(row.totalAmount)}</div>
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-400">{formatTzs(row.totalProfit)}</div>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === row.merchant.id}
                      onClick={() =>
                        handleMerchantControls(row.merchant.id, {
                          billingLocked: !row.merchant.billingLocked,
                        })
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                        row.merchant.billingLocked
                          ? 'bg-emerald-600 text-white'
                          : 'border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {row.merchant.billingLocked ? tr('Fungua Duka', 'Unlock') : tr('Funga Duka', 'Lock')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-base font-bold text-[#072540] dark:text-white">
              {tr('Ripoti za Changamoto Kutoka kwa Wateja', 'Customer Reports')}
            </h3>
            {reports.length === 0 ? (
              <div className={`${cardClass} p-6 text-center text-sm text-slate-500 dark:text-slate-400`}>
                {tr('Hakuna ripoti yoyote kutoka kwa wateja.', 'No customer reports yet.')}
              </div>
            ) : (
              reports.map((r) => (
                <div key={r.id} className={`${cardClass} p-4 space-y-2`}>
                  <div className="flex flex-wrap justify-between gap-2">
                    <div className="text-sm font-bold text-[#072540] dark:text-white">
                      {r.merchantName} — {r.reason}
                    </div>
                    <span className={`text-xs font-semibold ${r.status === 'open' ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                      {r.status === 'open' ? tr('Wazi', 'Open') : tr('Imeshughulikiwa', 'Resolved')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{r.details}</p>
                  <div className="flex flex-wrap gap-2">
                    {r.status === 'open' && (
                      <button
                        type="button"
                        onClick={() => handleResolveReport(r.id)}
                        className="px-3 py-1.5 rounded-xl bg-[#072540] dark:bg-sky-600 text-white text-xs font-semibold"
                      >
                        {tr('Weka Imeshughulikiwa', 'Mark Resolved')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleMerchantStatus(r.merchantId, 'blocked')}
                      className="px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 text-xs font-semibold"
                    >
                      Block Merchant
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => handleDeleteReport(r.id)}
                      className="px-3 py-1.5 rounded-xl border border-stone-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-semibold"
                    >
                      {tr('Futa Ripoti', 'Delete Report')}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Broadcast SMS / Notification */}
      {tab === 'broadcast' && (
        <form onSubmit={handleSendBroadcast} className={`max-w-xl ${cardClass} p-6 space-y-4`}>
          <h2 className="text-lg font-bold text-[#072540] dark:text-white">
            {tr('Tuma SMS au Taarifa kwa Watumiaji', 'Broadcast SMS or Alert')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {tr('Walengwa', 'Audience')}
              </label>
              <select
                value={bcAudience}
                onChange={(e) => setBcAudience(e.target.value as 'all' | 'merchants' | 'customers' | 'drivers')}
                className={`w-full ${inputClass}`}
              >
                <option value="all">{tr('Wote (Wateja, Wauzaji & Madereva)', 'Everyone')}</option>
                <option value="merchants">{tr('Wafanyabiashara Pekee', 'Merchants Only')}</option>
                <option value="customers">{tr('Wateja Pekee', 'Customers Only')}</option>
                <option value="drivers">{tr('Madereva Pekee', 'Drivers Only')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {tr('Njia', 'Channel')}
              </label>
              <select
                value={bcChannel}
                onChange={(e) => setBcChannel(e.target.value as 'sms' | 'notification')}
                className={`w-full ${inputClass}`}
              >
                <option value="sms">SMS Alert</option>
                <option value="notification">App Notification</option>
              </select>
            </div>
          </div>
          <input
            type="text"
            required
            value={bcTitle}
            onChange={(e) => setBcTitle(e.target.value)}
            placeholder={tr('Kichwa cha ujumbe...', 'Message headline...')}
            className={`w-full ${inputClass}`}
          />
          <textarea
            required
            rows={4}
            value={bcBody}
            onChange={(e) => setBcBody(e.target.value)}
            placeholder={tr('Andika taarifa au sasisho la soko...', 'Write announcement...')}
            className={`w-full ${inputClass}`}
          />
          <button
            type="submit"
            disabled={busyId === 'broadcast'}
            className="w-full py-3 rounded-xl bg-[#0070F3] text-white text-sm font-semibold hover:bg-[#005ad1]"
          >
            {tr('Tuma Tangazo Sasa', 'Send Broadcast Now')}
          </button>
        </form>
      )}

      {/* Google Sheets Database & Store Reset Tab */}
      {tab === 'sheets' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSaveSheetsConfig} className={`lg:col-span-7 ${cardClass} p-5 sm:p-6 space-y-4`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#072540] dark:text-white flex items-center gap-2">
                  <Database className="w-5 h-5 text-[#0070F3]" />
                  {tr('Muunganisho wa Google Sheets Database', 'Google Sheets Live Database')}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  {tr(
                    'Unganisha Web App (/exec) URL kutoka Google Apps Script ili data na faili zote zihifadhiwe na kusawazishwa chini ya sekunde 5.',
                    'Connect your Google Apps Script Web App (/exec) URL for sub-5-second real-time sync and Drive media backup.'
                  )}
                </p>
              </div>
              <a
                href={sheetsSpreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold inline-flex items-center gap-1 shrink-0"
              >
                Google Sheet <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-900 border border-stone-200 dark:border-slate-800 text-xs space-y-1">
              <div>
                <span className="text-slate-500 dark:text-slate-400">{tr('Hali:', 'Status:')} </span>
                <span className={`font-bold ${sheetsConfigured ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {sheetsConfigured ? tr('Imeunganishwa (Live Sync 4s)', 'Connected (4s Live Sync)') : tr('Bado Haijawekwa /exec URL', 'Awaiting /exec URL')}
                </span>
              </div>
              {sheetsLastSyncedAt && (
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{tr('Usawazishaji wa Mwisho:', 'Last Synced:')} </span>
                  <span className="font-mono font-semibold">{formatTimeShort(sheetsLastSyncedAt)}</span>
                </div>
              )}
              {sheetsLastError && (
                <div className="text-red-600 dark:text-red-400 font-semibold">{sheetsLastError}</div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Web App URL (/exec)
              </label>
              <input
                type="url"
                required
                value={sheetsExecUrl}
                onChange={(e) => setSheetsExecUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className={`w-full font-mono ${inputClass}`}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Sync Secret Key (Hiari — kama umeiweka kwenye Code.gs)', 'Sync Secret Key (Optional)')}
              </label>
              <input
                type="password"
                value={sheetsSyncKey}
                onChange={(e) => setSheetsSyncKey(e.target.value)}
                placeholder="ZOM_SYNC_KEY..."
                className={`w-full font-mono ${inputClass}`}
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={busyId === 'sheets_save'}
                className="px-4 py-2.5 rounded-xl bg-[#0070F3] text-white text-xs font-bold hover:bg-[#005ad1] min-h-[40px]"
              >
                {busyId === 'sheets_save' ? tr('Inaunganisha...', 'Connecting...') : tr('Hifadhi & Unganisha', 'Save & Connect')}
              </button>
              <button
                type="button"
                disabled={!sheetsConfigured || busyId === 'sheets_push'}
                onClick={() => handleTriggerSheetsSync('push')}
                className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 min-h-[40px]"
              >
                <Upload className="w-3.5 h-3.5" />
                {tr('Tuma Data Kwenda Sheet', 'Push to Sheet')}
              </button>
              <button
                type="button"
                disabled={!sheetsConfigured || busyId === 'sheets_pull'}
                onClick={() => handleTriggerSheetsSync('pull')}
                className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 min-h-[40px]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {tr('Vuta Data Kutoka Sheet', 'Pull from Sheet')}
              </button>
            </div>
          </form>

          <div className="lg:col-span-5 space-y-4">
            <div className={`${cardClass} p-5 space-y-3`}>
              <h3 className="text-sm font-bold text-[#072540] dark:text-white">
                {tr('Kodi ya Google Apps Script (Code.gs)', 'Apps Script Code (Code.gs)')}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {tr(
                  'Kopi kodi hii, fungua Google Sheet -> Extensions -> Apps Script, paste, kisha Deploy kama Web App (Anyone) upate link ya /exec.',
                  'Copy this script, open Google Sheet -> Extensions -> Apps Script, paste, and deploy as Web App (Anyone).'
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopySheetsCode}
                  className="px-4 py-2 rounded-xl bg-[#072540] dark:bg-sky-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCode ? tr('Imenakiliwa!', 'Copied!') : tr('Kopi Code.gs', 'Copy Code.gs')}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!sheetsCodeText) {
                      const res = await apiFetch<{ code: string }>('/api/admin/sheets-code');
                      setSheetsCodeText(res.code);
                    }
                    setShowCodePreview((v) => !v);
                  }}
                  className="px-3 py-2 rounded-xl border border-stone-300 dark:border-slate-700 text-xs font-semibold"
                >
                  {showCodePreview ? tr('Ficha Kodi', 'Hide Code') : tr('Soma Code.gs', 'View Code.gs')}
                </button>
              </div>
              {showCodePreview && sheetsCodeText && (
                <pre className="p-3 rounded-xl bg-slate-950 text-sky-200 text-[10px] overflow-x-auto max-h-60 font-mono">
                  {sheetsCodeText}
                </pre>
              )}
            </div>

            <div className={`${cardClass} border-red-200 dark:border-red-900 p-5 space-y-3`}>
              <h3 className="text-sm font-bold text-red-700 dark:text-red-400">
                {tr('Futa Data Zote za Soko (Empty Reset)', 'Reset Entire Store to Empty')}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {tr(
                  'Hii itafuta wafanyabiashara, wateja, bidhaa, video, matangazo, oda, delivery na chat zote ili uanze upya ukiwa na soko tupu (Admin atabaki).',
                  'Clears all merchants, customers, products, videos, promos, orders, deliveries, and chat messages (keeps Admin).'
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyId === 'reset_store'}
                  onClick={handleResetStore}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
                    confirmResetStore
                      ? 'bg-red-600 text-white'
                      : 'border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {confirmResetStore
                    ? tr('Bonyeza Tena Kufuta Kila Kitu!', 'Click Again to Confirm Reset!')
                    : tr('Futa Data Zote (Reset Soko)', 'Reset Store Data')}
                </button>
                {confirmResetStore && (
                  <button
                    type="button"
                    onClick={() => setConfirmResetStore(false)}
                    className="px-3 py-2 text-xs font-semibold text-slate-500"
                  >
                    {tr('Ghairi', 'Cancel')}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Admin Edit Any User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#101B2D] w-full max-w-lg rounded-3xl border border-stone-200 dark:border-slate-800 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#072540] dark:text-white">
                {tr('Hariri Taarifa', 'Edit User')} ({editingUser.fullName})
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveUserEdit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={editForm.fullName || ''}
                  onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                  placeholder={tr('Jina Kamili', 'Full Name')}
                  className={inputClass}
                />
                <input
                  type="text"
                  value={editForm.phone || ''}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  placeholder={tr('Namba ya Simu', 'Phone')}
                  className={inputClass}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={editForm.username || ''}
                  onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                  placeholder="Username"
                  className={inputClass}
                />
                <input
                  type="text"
                  value={editForm.location || ''}
                  onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                  placeholder={tr('Mahali', 'Location')}
                  className={inputClass}
                />
              </div>
              {editingUser.role === 'merchant' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={editForm.businessName || ''}
                    onChange={(e) => setEditForm({ ...editForm, businessName: e.target.value })}
                    placeholder={tr('Jina la Biashara', 'Business Name')}
                    className={inputClass}
                  />
                  <input
                    type="text"
                    value={editForm.lipaNumber || ''}
                    onChange={(e) => setEditForm({ ...editForm, lipaNumber: e.target.value })}
                    placeholder="Lipa Namba"
                    className={`${inputClass} font-mono`}
                  />
                  <input
                    type="text"
                    value={editForm.tinOrZNumber || ''}
                    onChange={(e) => setEditForm({ ...editForm, tinOrZNumber: e.target.value })}
                    placeholder="TIN / Z-Namba"
                    className={`${inputClass} font-mono`}
                  />
                  <input
                    type="text"
                    value={editForm.nidaNumber || ''}
                    onChange={(e) => setEditForm({ ...editForm, nidaNumber: e.target.value })}
                    placeholder="NIDA"
                    className={`${inputClass} font-mono`}
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={busyId === editingUser.id}
                className="w-full py-3 rounded-xl bg-[#072540] dark:bg-sky-600 text-white text-sm font-semibold"
              >
                {tr('Hifadhi Mabadiliko', 'Save Changes')}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
