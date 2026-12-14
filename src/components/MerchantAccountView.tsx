import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  Film,
  ImageOff,
  PackagePlus,
  Plus,
  Settings,
  SlidersHorizontal,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import { apiFetch, formatTimeShort, formatTzs, uploadMediaFile } from '../lib/api';
import { useAppPreferences } from '../lib/appPreferences';
import {
  LipaAccount,
  MOBILE_MONEY_NETWORKS,
  PRODUCT_CATEGORIES,
  Product,
  ProductVideo,
  SIZE_TYPE_LABELS,
  SizeType,
  UserAccount,
  WalletEntry,
  ZANZIBAR_LOCATIONS,
  ZOM_HERO_URL,
} from '../types';

interface MerchantAccountViewProps {
  currentUser: UserAccount;
  myProducts: Product[];
  walletEntries: WalletEntry[];
  onUserUpdated: (user: UserAccount) => void;
  onProductCreated: (product: Product) => void;
  onProductUpdated: (product: Product) => void;
  onProductDeleted: (productId: string) => void;
  onVideoCreated: (video: ProductVideo) => void;
  onOpenGeneralSettings: () => void;
}

type StudioTab = 'products' | 'add_product' | 'upload_video' | 'wallet' | 'settings';

export function MerchantAccountView({
  currentUser,
  myProducts,
  walletEntries,
  onUserUpdated,
  onProductCreated,
  onProductUpdated,
  onProductDeleted,
  onVideoCreated,
  onOpenGeneralSettings,
}: MerchantAccountViewProps) {
  const { tr } = useAppPreferences();
  const [tab, setTab] = useState<StudioTab>('products');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [imgUploadPct, setImgUploadPct] = useState<number | null>(null);
  const [vidUploadPct, setVidUploadPct] = useState<number | null>(null);

  // Add / Edit product state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState<string>(PRODUCT_CATEGORIES[0]);
  const [prodDesc, setProdDesc] = useState('');
  const [sizeType, setSizeType] = useState<SizeType>('kawaida');
  const [sizeValue, setSizeValue] = useState('');
  const [priceTzs, setPriceTzs] = useState('');
  const [profitTzs, setProfitTzs] = useState('');
  const [profitPeriod, setProfitPeriod] = useState('Kwa Kila Odaa');
  const [imageUrl, setImageUrl] = useState('/src/assets/images/prod_zanzibar_spices_1797259718716.jpg');

  // Upload video state
  const [vidProductId, setVidProductId] = useState(myProducts[0]?.id || '');
  const [vidTitle, setVidTitle] = useState('');
  const [vidUrl, setVidUrl] = useState('');

  // Business Settings & Multiple Lipa Namba state
  const [fullName, setFullName] = useState(currentUser.fullName);
  const [businessName, setBusinessName] = useState(currentUser.businessName || '');
  const [location, setLocation] = useState(currentUser.location);
  const [businessType, setBusinessType] = useState(currentUser.businessType || '');
  const [phone, setPhone] = useState(currentUser.phone);
  const [lipaRows, setLipaRows] = useState<LipaAccount[]>(
    currentUser.lipaAccounts && currentUser.lipaAccounts.length > 0
      ? currentUser.lipaAccounts
      : [
          {
            id: 'lipa_primary',
            lipaNumber: currentUser.lipaNumber || '',
            accountName: currentUser.businessName || '',
            network: MOBILE_MONEY_NETWORKS[0],
          },
        ]
  );

  // Wallet periodic stats
  const walletStats = useMemo(() => {
    const now = Date.now();
    const dayMs = 86400000;
    const sumSince = (ms: number) =>
      walletEntries
        .filter((w) => now - new Date(w.createdAt).getTime() <= ms)
        .reduce(
          (acc, w) => ({ amount: acc.amount + w.amountTzs, profit: acc.profit + w.profitTzs }),
          { amount: 0, profit: 0 }
        );
    return {
      daily: sumSince(dayMs),
      weekly: sumSince(dayMs * 7),
      monthly: sumSince(dayMs * 30),
      yearly: sumSince(dayMs * 365),
      total: walletEntries.reduce(
        (acc, w) => ({ amount: acc.amount + w.amountTzs, profit: acc.profit + w.profitTzs }),
        { amount: 0, profit: 0 }
      ),
    };
  }, [walletEntries]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    setImgUploadPct(1);
    try {
      const url = await uploadMediaFile(file, undefined, setImgUploadPct, tr('Picha ya Bidhaa', 'Product Photo'));
      setImageUrl(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Imeshindwa kupakia picha.', 'Failed to upload photo.'));
    } finally {
      setBusy(false);
      setTimeout(() => setImgUploadPct(null), 1500);
    }
  };

  const handleVideoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    setVidUploadPct(1);
    try {
      const url = await uploadMediaFile(file, undefined, setVidUploadPct, tr('Video ya Bidhaa', 'Product Video'));
      setVidUrl(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Imeshindwa kupakia video.', 'Failed to upload video.'));
    } finally {
      setBusy(false);
      setTimeout(() => setVidUploadPct(null), 1500);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const payload = {
        name: prodName,
        category: prodCategory,
        description: prodDesc,
        sizeType,
        sizeValue,
        priceTzs: Number(priceTzs),
        profitTzs: Number(profitTzs || 0),
        profitPeriod,
        imageUrl,
      };
      if (editingId) {
        const res = await apiFetch<{ product: Product }>(`/api/products/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onProductUpdated(res.product);
        setStatusMsg(tr('Bidhaa imesasishwa kikamilifu.', 'Product updated.'));
      } else {
        const res = await apiFetch<{ product: Product }>('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onProductCreated(res.product);
        setStatusMsg(tr('Bidhaa mpya imeongezwa sokoni!', 'New product added!'));
      }
      setEditingId(null);
      setProdName('');
      setProdDesc('');
      setSizeValue('');
      setPriceTzs('');
      setProfitTzs('');
      setTab('products');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Imeshindwa kuhifadhi bidhaa.', 'Failed to save product.'));
    } finally {
      setBusy(false);
    }
  };

  const startEditProduct = (p: Product) => {
    setEditingId(p.id);
    setProdName(p.name);
    setProdCategory(p.category);
    setProdDesc(p.description);
    setSizeType(p.sizeType);
    setSizeValue(p.sizeValue);
    setPriceTzs(String(p.priceTzs));
    setProfitTzs(String(p.profitTzs ?? 0));
    setProfitPeriod(p.profitPeriod || 'Kwa Kila Odaa');
    setImageUrl(p.imageUrl);
    setTab('add_product');
  };

  const handleDeleteProduct = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/products/${id}`, { method: 'DELETE' });
      onProductDeleted(id);
    } finally {
      setBusy(false);
    }
  };

  const handlePublishVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const targetProdId = vidProductId || myProducts[0]?.id;
      const targetProd = myProducts.find((p) => p.id === targetProdId);
      const res = await apiFetch<{ video: ProductVideo }>('/api/videos', {
        method: 'POST',
        body: JSON.stringify({
          productId: targetProdId,
          title: vidTitle,
          videoUrl: vidUrl || 'reel://showcase',
          posterUrl: targetProd?.imageUrl || ZOM_HERO_URL,
        }),
      });
      onVideoCreated(res.video);
      setVidTitle('');
      setVidUrl('');
      setStatusMsg(tr('Video imeunganishwa na bidhaa na kupakiwa sokoni!', 'Video published & linked to product!'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Imeshindwa kupakia video.', 'Failed to upload video.'));
    } finally {
      setBusy(false);
    }
  };

  const handleLipaChange = (idx: number, field: keyof LipaAccount, value: string) => {
    setLipaRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const validLipas = lipaRows.filter((r) => r.lipaNumber.trim());
      const res = await apiFetch<{ user: UserAccount }>('/api/merchant/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          businessName,
          location,
          businessType,
          lipaNumber: validLipas[0]?.lipaNumber || currentUser.lipaNumber,
          lipaAccounts: validLipas,
          phone,
        }),
      });
      onUserUpdated(res.user);
      setStatusMsg(tr('Taarifa za biashara yako na Lipa Namba zimehifadhiwa.', 'Shop & Lipa Namba details saved.'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Imeshindwa kuhifadhi taarifa.', 'Failed to save details.'));
    } finally {
      setBusy(false);
    }
  };

  const cardClass = 'bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-2xl';
  const inputClass =
    'w-full px-4 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#072540] dark:text-white">
            {tr('Akaunti ya Biashara', 'Merchant Studio')} ({currentUser.businessName})
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            {tr(
              'Dhibiti bidhaa, video, waleti ya mapato, na Lipa Namba za duka lako.',
              'Manage products, product videos, earnings wallet, and Lipa Namba accounts.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenGeneralSettings}
          className="self-start sm:self-auto px-4 py-2.5 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#101B2D] text-xs font-semibold text-[#072540] dark:text-white hover:bg-stone-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 min-h-[40px]"
        >
          <SlidersHorizontal className="w-4 h-4 text-[#0070F3]" />
          {tr('Mipangilio & Kushare App', 'Settings & Share App')}
        </button>
      </div>

      {currentUser.billingLocked && (
        <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 flex items-start gap-3 text-red-900 dark:text-red-200">
          <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm space-y-1">
            <div className="font-bold">{tr('Duka Limefungiwa kwa Muda (Malipo ya Mwezi)', 'Shop Temporarily Locked (Billing)')}</div>
            <p>
              {tr(
                'Admin amefunga duka lako kwa muda hadi ukamilishe malipo ya mwezi. Wasiliana na Admin ili kufunguliwa.',
                'Admin temporarily locked your store pending monthly billing. Contact Admin to unlock.'
              )}
            </p>
          </div>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setTab('products')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 min-h-[42px] ${
            tab === 'products'
              ? 'bg-[#072540] dark:bg-sky-600 text-white'
              : 'bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
          }`}
        >
          {tr('Bidhaa', 'Products')} ({myProducts.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setEditingId(null);
            setTab('add_product');
          }}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 min-h-[42px] ${
            tab === 'add_product'
              ? 'bg-[#0070F3] text-white'
              : 'bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
          }`}
        >
          <PackagePlus className="w-4 h-4" />
          {tr('Ongeza Bidhaa', 'Add Product')}
        </button>
        <button
          type="button"
          onClick={() => setTab('upload_video')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 min-h-[42px] ${
            tab === 'upload_video'
              ? 'bg-[#072540] dark:bg-sky-600 text-white'
              : 'bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
          }`}
        >
          <Film className="w-4 h-4" />
          {tr('Pakia Video', 'Upload Video')}
        </button>
        <button
          type="button"
          onClick={() => setTab('wallet')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 min-h-[42px] ${
            tab === 'wallet'
              ? 'bg-emerald-600 text-white'
              : 'bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
          }`}
        >
          <Wallet className="w-4 h-4" />
          {tr('Waleti', 'Wallet')} ({formatTzs(walletStats.total.amount)})
        </button>
        <button
          type="button"
          onClick={() => setTab('settings')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 min-h-[42px] ${
            tab === 'settings'
              ? 'bg-[#072540] dark:bg-sky-600 text-white'
              : 'bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
          }`}
        >
          <Settings className="w-4 h-4" />
          {tr('Hariri Duka & Lipa', 'Edit Shop & Lipa')}
        </button>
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

      {/* Tab: My Products */}
      {tab === 'products' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {myProducts.length === 0 ? (
            <div className={`col-span-full ${cardClass} p-8 text-center space-y-3`}>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {tr('Bado hujaweka bidhaa yoyote sokoni.', 'No products listed yet.')}
              </p>
              <button
                type="button"
                onClick={() => setTab('add_product')}
                className="px-4 py-2.5 rounded-xl bg-[#0070F3] text-white text-xs font-semibold"
              >
                {tr('Ongeza Bidhaa ya Kwanza', 'Add Your First Product')}
              </button>
            </div>
          ) : (
            myProducts.map((p) => (
              <div key={p.id} className={`${cardClass} overflow-hidden flex flex-col`}>
                <div className="aspect-[4/3] bg-stone-100 dark:bg-slate-900 flex items-center justify-center">
                  {p.imageUrl ? (
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageOff className="w-7 h-7 text-slate-400" />
                  )}
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {p.category} · {SIZE_TYPE_LABELS[p.sizeType]}: {p.sizeValue}
                    </div>
                    <h3 className="text-base font-bold text-[#072540] dark:text-white mt-0.5">{p.name}</h3>
                    <div className="mt-2 flex items-center justify-between text-xs bg-stone-50 dark:bg-slate-900 rounded-xl p-2.5 border border-stone-100 dark:border-slate-800">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">{tr('Bei:', 'Price:')} </span>
                        <span className="font-mono font-bold text-[#072540] dark:text-sky-300">
                          {formatTzs(p.priceTzs)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">{tr('Faida:', 'Profit:')} </span>
                        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          {formatTzs(p.profitTzs || 0)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-stone-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => startEditProduct(p)}
                      className="flex-1 py-2 rounded-xl border border-stone-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-stone-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> {tr('Hariri', 'Edit')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDeleteProduct(p.id)}
                      className="py-2 px-3 rounded-xl border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> {tr('Futa', 'Delete')}
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab: Wallet */}
      {tab === 'wallet' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {[
              { label: tr('Mapato ya Leo', 'Today'), s: walletStats.daily },
              { label: tr('Wiki Hii', 'This Week'), s: walletStats.weekly },
              { label: tr('Mwezi Huu', 'This Month'), s: walletStats.monthly },
              { label: tr('Mwaka Huu', 'This Year'), s: walletStats.yearly },
            ].map((item) => (
              <div key={item.label} className={`${cardClass} p-4`}>
                <div className="text-xs text-slate-500 dark:text-slate-400">{item.label}</div>
                <div className="text-lg font-bold font-mono text-[#072540] dark:text-white mt-1 tabular-nums">
                  {formatTzs(item.s.amount)}
                </div>
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                  {tr('Faida:', 'Profit:')} {formatTzs(item.s.profit)}
                </div>
              </div>
            ))}
          </div>

          <div className={`${cardClass} p-5 space-y-3`}>
            <h2 className="text-base font-bold text-[#072540] dark:text-white">
              {tr('Historia ya Mauzo Kwenye Waleti', 'Wallet History')} ({walletEntries.length})
            </h2>
            {walletEntries.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                {tr(
                  'Ukithibitisha malipo ya oda ya mteja, kiasi kitaingia kiotomatiki kwenye waleti yako hapa.',
                  'When you confirm a customer order payment, the earnings appear here.'
                )}
              </p>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-slate-800">
                {walletEntries.map((w) => (
                  <div key={w.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <div className="font-bold text-[#072540] dark:text-white truncate">
                        {w.productName} ({w.quantity}x)
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {w.receiptNumber} · {formatTimeShort(w.createdAt)}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        +{formatTzs(w.amountTzs)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        {tr('Faida:', 'Profit:')} {formatTzs(w.profitTzs)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab: Add / Edit Product */}
      {tab === 'add_product' && (
        <form onSubmit={handleSaveProduct} className={`max-w-2xl ${cardClass} rounded-3xl p-5 sm:p-6 space-y-4`}>
          <h2 className="text-lg font-bold text-[#072540] dark:text-white">
            {editingId ? tr('Hariri Taarifa za Bidhaa', 'Edit Product') : tr('Weka Bidhaa Mpya Sokoni', 'Post New Product')}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Jina la Bidhaa', 'Product Name')}
              </label>
              <input
                type="text"
                required
                value={prodName}
                onChange={(e) => setProdName(e.target.value)}
                placeholder="Mfano: Viatu vya Ngozi"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Aina ya Bidhaa', 'Category')}
              </label>
              <select value={prodCategory} onChange={(e) => setProdCategory(e.target.value)} className={inputClass}>
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {tr('Taarifa za Bidhaa', 'Description')}
            </label>
            <textarea
              required
              rows={3}
              value={prodDesc}
              onChange={(e) => setProdDesc(e.target.value)}
              placeholder={tr('Eleza ubora, rangi, na matumizi ya bidhaa...', 'Describe quality, color, details...')}
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Chaguo la Size / Kipimo', 'Size Type')}
              </label>
              <select
                value={sizeType}
                onChange={(e) => setSizeType(e.target.value as SizeType)}
                className={inputClass}
              >
                {(Object.keys(SIZE_TYPE_LABELS) as SizeType[]).map((key) => (
                  <option key={key} value={key}>{SIZE_TYPE_LABELS[key]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Thamani ya Size (Mfano: 42, 500g, 120mm)', 'Size Value')}
              </label>
              <input
                type="text"
                required
                value={sizeValue}
                onChange={(e) => setSizeValue(e.target.value)}
                placeholder="EU 42 / 250g / 150mm"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Bei ya Kuuzia (TZS)', 'Selling Price (TZS)')}
              </label>
              <input
                type="number"
                required
                min={100}
                value={priceTzs}
                onChange={(e) => setPriceTzs(e.target.value)}
                placeholder="35000"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Faida Yako (Siri Yako)', 'Your Profit (Private)')}
              </label>
              <input
                type="number"
                required
                min={0}
                value={profitTzs}
                onChange={(e) => setProfitTzs(e.target.value)}
                placeholder="8000"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Muda wa Kupata Faida', 'Profit Period')}
              </label>
              <select value={profitPeriod} onChange={(e) => setProfitPeriod(e.target.value)} className={inputClass}>
                <option value="Kwa Kila Odaa">Kwa Kila Odaa</option>
                <option value="Ndani ya Siku 1">Ndani ya Siku 1</option>
                <option value="Kwa Wiki">Kwa Wiki</option>
                <option value="Kwa Mwezi">Kwa Mwezi</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {tr('Picha ya Bidhaa (Inakubali Ukubwa Wowote — hata GB nyingi)', 'Product Photo (Supports Any File Size)')}
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <label className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-stone-50 dark:hover:bg-slate-800 cursor-pointer inline-flex items-center gap-2">
                <Upload className="w-4 h-4" />
                {tr('Pakia Picha Kutoka Kifaa', 'Upload Photo')}
                <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
              </label>
              {imageUrl && (
                <img
                  src={imageUrl}
                  alt="Preview"
                  referrerPolicy="no-referrer"
                  className="w-16 h-12 rounded-xl object-cover border border-stone-200 dark:border-slate-700"
                />
              )}
            </div>
            {imgUploadPct !== null && (
              <div className="mt-2 space-y-1">
                <div className="flex justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <span>{imgUploadPct >= 100 ? tr('Picha Imekamilika!', 'Photo Uploaded!') : tr('Inapakia Picha...', 'Uploading Photo...')}</span>
                  <span className="font-mono">{imgUploadPct}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-stone-200 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-[#0070F3]" style={{ width: `${imgUploadPct}%` }} />
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-xl bg-[#0070F3] text-white text-sm font-semibold hover:bg-[#005ad1] disabled:opacity-50"
          >
            {busy ? tr('Inahifadhi...', 'Saving...') : editingId ? tr('Sasisha Bidhaa', 'Update Product') : tr('Weka Bidhaa Sokoni', 'Publish Product')}
          </button>
        </form>
      )}

      {/* Tab: Upload Product Video */}
      {tab === 'upload_video' && (
        <form onSubmit={handlePublishVideo} className={`max-w-xl ${cardClass} rounded-3xl p-5 sm:p-6 space-y-4`}>
          <h2 className="text-lg font-bold text-[#072540] dark:text-white">
            {tr('Pakia Video ya Bidhaa', 'Upload Product Video')}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {tr(
              'Chagua bidhaa inayohusika na video hii. Watu wanaokufollow watapata taarifa mara moja.',
              'Select the product linked to this video. Your followers will be notified immediately.'
            )}
          </p>

          {myProducts.length === 0 ? (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
              {tr('Ongeza angalau bidhaa moja kwanza kabla ya kupakia video.', 'Add at least one product before uploading a video.')}
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr('Chagua Bidhaa Inayohusika na Video', 'Select Linked Product')}
                </label>
                <select
                  value={vidProductId || myProducts[0]?.id}
                  onChange={(e) => setVidProductId(e.target.value)}
                  className={inputClass}
                >
                  {myProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatTzs(p.priceTzs)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr('Kichwa / Maelezo ya Video', 'Video Title / Caption')}
                </label>
                <input
                  type="text"
                  required
                  value={vidTitle}
                  onChange={(e) => setVidTitle(e.target.value)}
                  placeholder="Mfano: Tazama ubora wa Kanzu mpya kutoka Mji Mkongwe"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr('Pakia Faili la Video (MP4 / WebM)', 'Upload Video File (MP4 / WebM)')}
                </label>
                <label className="px-4 py-3 rounded-xl border border-dashed border-stone-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-stone-50 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-center gap-2">
                  <Upload className="w-4 h-4" />
                  {vidUrl ? tr('Video Imepakiwa Tayari!', 'Video Uploaded!') : tr('Chagua Video Kutoka Simu / Kompyuta', 'Select Video File')}
                  <input type="file" accept="video/mp4,video/webm" onChange={handleVideoFileUpload} className="hidden" />
                </label>
                {vidUploadPct !== null && (
                  <div className="mt-2 space-y-1">
                    <div className="flex justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      <span>{vidUploadPct >= 100 ? tr('Video Imekamilika!', 'Video Uploaded!') : tr('Inapakia Video...', 'Uploading Video...')}</span>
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
                disabled={busy}
                className="w-full py-3 rounded-xl bg-[#072540] dark:bg-sky-600 text-white text-sm font-semibold hover:bg-[#103b64] dark:hover:bg-sky-500 disabled:opacity-50"
              >
                {busy ? tr('Inapakia...', 'Uploading...') : tr('Chapisha Video Kwenye Soko', 'Publish Reel')}
              </button>
            </>
          )}
        </form>
      )}

      {/* Tab: Business Settings */}
      {tab === 'settings' && (
        <form onSubmit={handleSaveSettings} className={`max-w-2xl ${cardClass} rounded-3xl p-5 sm:p-6 space-y-4`}>
          <h2 className="text-lg font-bold text-[#072540] dark:text-white">
            {tr('Hariri Taarifa za Duka & Lipa Namba', 'Edit Shop & Lipa Namba Details')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Jina Kamili', 'Full Name')}
              </label>
              <input type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Jina la Biashara', 'Business Name')}
              </label>
              <input type="text" required value={businessName} onChange={(e) => setBusinessName(e.target.value)} className={inputClass} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Namba ya Simu', 'Phone')}
              </label>
              <input type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Mahali / Sehemu', 'Location')}
              </label>
              <select value={location} onChange={(e) => setLocation(e.target.value)} className={inputClass}>
                {ZANZIBAR_LOCATIONS.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Aina ya Biashara', 'Business Type')}
              </label>
              <input type="text" required value={businessType} onChange={(e) => setBusinessType(e.target.value)} className={inputClass} />
            </div>
          </div>

          <div className="bg-stone-50 dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-xs font-bold text-[#072540] dark:text-white">
                {tr('Lipa Namba za Biashara & Mitandao', 'Merchant Lipa Namba Accounts')}
              </h3>
              <button
                type="button"
                onClick={() =>
                  setLipaRows((prev) => [
                    ...prev,
                    {
                      id: `lipa_${Date.now()}`,
                      lipaNumber: '',
                      accountName: businessName,
                      network: MOBILE_MONEY_NETWORKS[1],
                    },
                  ])
                }
                className="px-3 py-1.5 rounded-lg bg-[#0070F3] text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> {tr('Ongeza Lipa Namba', 'Add Lipa Namba')}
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
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-mono"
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
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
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
                      className="w-full px-2.5 py-2 rounded-lg border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                    >
                      {MOBILE_MONEY_NETWORKS.map((net) => (
                        <option key={net} value={net}>{net}</option>
                      ))}
                    </select>
                  </div>
                  {lipaRows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLipaRows((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-2 rounded-lg border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-xl bg-[#072540] dark:bg-sky-600 text-white text-sm font-semibold hover:bg-[#103b64] dark:hover:bg-sky-500 disabled:opacity-50"
          >
            {busy ? tr('Inahifadhi...', 'Saving...') : tr('Hifadhi Mabadiliko', 'Save Changes')}
          </button>
        </form>
      )}
    </div>
  );
}
