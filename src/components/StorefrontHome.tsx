import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Columns3,
  Download,
  ExternalLink,
  ImageOff,
  MessageSquare,
  Phone,
  Search,
  ShoppingBag,
  Square,
  Store,
  Video,
  X,
} from 'lucide-react';
import { apiFetch, formatTzs } from '../lib/api';
import { useAppPreferences } from '../lib/appPreferences';
import { downloadImageWithZomWatermark } from '../lib/notifications';
import {
  CallKind,
  MerchantPublic,
  Order,
  Product,
  PRODUCT_CATEGORIES,
  PromoAd,
  SIZE_TYPE_LABELS,
  UserAccount,
  ZOM_HERO_URL,
  ZOM_LOGO_URL,
} from '../types';

interface StorefrontHomeProps {
  currentUser: UserAccount;
  products: Product[];
  merchants: MerchantPublic[];
  promoAds: PromoAd[];
  followedMerchantIds: string[];
  selectedProductFromVideo: Product | null;
  onClearSelectedFromVideo: () => void;
  onOrderCreated: (order: Order) => void;
  onStartDirectChat: (targetUserId: string) => void;
  onStartDirectCall: (targetUserId: string, targetName: string, kind: CallKind) => void;
  onGoToOrders: () => void;
}

type GridCols = 1 | 2 | 3;

export function StorefrontHome({
  currentUser,
  products,
  merchants,
  promoAds,
  followedMerchantIds,
  selectedProductFromVideo,
  onClearSelectedFromVideo,
  onOrderCreated,
  onStartDirectChat,
  onStartDirectCall,
  onGoToOrders,
}: StorefrontHomeProps) {
  const { tr } = useAppPreferences();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('Wote');
  const [selectedMerchantFilter, setSelectedMerchantFilter] = useState<string | null>(null);
  const [gridCols, setGridCols] = useState<GridCols>(() => {
    try {
      const saved = Number(localStorage.getItem('zom_grid_cols'));
      if (saved === 1 || saved === 2 || saved === 3) return saved;
    } catch {
      // ignore storage errors
    }
    return 2;
  });

  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [selectedLipaId, setSelectedLipaId] = useState<string>('');
  const [paymentNote, setPaymentNote] = useState('');
  const [ordering, setOrdering] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState<Order | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [promoIndex, setPromoIndex] = useState(0);

  const inspectingProduct = selectedProductFromVideo || activeProduct;

  const activePromos = useMemo(
    () => promoAds.filter((a) => a.active && a.kind === 'image'),
    [promoAds]
  );

  useEffect(() => {
    try {
      localStorage.setItem('zom_grid_cols', String(gridCols));
    } catch {
      // ignore
    }
  }, [gridCols]);

  useEffect(() => {
    if (activePromos.length <= 1) return;
    const timer = setInterval(() => {
      setPromoIndex((i) => (i + 1) % activePromos.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [activePromos.length]);

  useEffect(() => {
    if (inspectingProduct) {
      setSelectedLipaId(inspectingProduct.merchantLipaAccounts?.[0]?.id || '');
    }
  }, [inspectingProduct?.id]);

  // Matching business names when user searches
  const matchingBusinesses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return merchants.filter(
      (m) =>
        m.status === 'approved' &&
        !m.billingLocked &&
        m.businessName.toLowerCase().includes(q)
    );
  }, [merchants, searchQuery]);

  // Sort products: Featured by Admin first, followed merchants second, newest next
  const filteredProducts = useMemo(() => {
    const followedSet = new Set(followedMerchantIds);
    const list = products.filter((p) => {
      if (!p.active) return false;
      if (selectedMerchantFilter && p.merchantId !== selectedMerchantFilter) return false;
      if (activeCategory !== 'Wote' && p.category !== activeCategory) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.merchantName.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.merchantLocation.toLowerCase().includes(q)
        );
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const featDiff = (b.featuredByAdmin ? 1 : 0) - (a.featuredByAdmin ? 1 : 0);
      if (featDiff !== 0) return featDiff;
      const folDiff = (followedSet.has(b.merchantId) ? 1 : 0) - (followedSet.has(a.merchantId) ? 1 : 0);
      if (folDiff !== 0) return folDiff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [products, activeCategory, searchQuery, selectedMerchantFilter, followedMerchantIds]);

  const closeProductModal = () => {
    setActiveProduct(null);
    onClearSelectedFromVideo();
    setOrderSuccess(null);
    setOrderError(null);
    setQuantity(1);
    setPaymentNote('');
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectingProduct) return;
    setOrdering(true);
    setOrderError(null);
    try {
      const res = await apiFetch<{ order: Order }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          productId: inspectingProduct.id,
          quantity,
          selectedSize: inspectingProduct.sizeValue,
          paymentNote,
          lipaAccountId: selectedLipaId || undefined,
        }),
      });
      setOrderSuccess(res.order);
      onOrderCreated(res.order);
    } catch (err) {
      setOrderError(err instanceof Error ? err.message : tr('Imeshindwa kutuma oda.', 'Failed to send order.'));
    } finally {
      setOrdering(false);
    }
  };

  const currentPromo = activePromos[promoIndex % Math.max(1, activePromos.length)];

  const handlePromoClick = (ad: PromoAd) => {
    if (ad.linkedProductId) {
      const prod = products.find((p) => p.id === ad.linkedProductId);
      if (prod) {
        setActiveProduct(prod);
      }
    }
  };

  const gridClass =
    gridCols === 1
      ? 'grid-cols-1 gap-5'
      : gridCols === 2
        ? 'grid-cols-2 gap-3 sm:gap-5'
        : 'grid-cols-3 gap-2 sm:gap-4';

  const isCompact3 = gridCols === 3;

  return (
    <div className="space-y-6">
      {/* Search Bar for Products & Merchant Business Name */}
      <div className="bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSelectedMerchantFilter(null);
            }}
            placeholder={tr(
              'Tafuta jina la biashara, bidhaa, au eneo Zanzibar...',
              'Search business name, product, or Zanzibar location...'
            )}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0891B2]"
          />
        </div>

        {/* Business Name Quick Filter Chips */}
        {matchingBusinesses.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {tr('Biashara Zilizopatikana:', 'Matching Shops:')}
            </span>
            {matchingBusinesses.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() =>
                  setSelectedMerchantFilter((prev) => (prev === m.id ? null : m.id))
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                  selectedMerchantFilter === m.id
                    ? 'bg-[#0070F3] text-white'
                    : 'bg-sky-50 dark:bg-sky-950/60 text-[#072540] dark:text-sky-200 border border-sky-200 dark:border-sky-800'
                }`}
              >
                <Store className="w-3.5 h-3.5" />
                {m.businessName}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Admin Promo Carousel (Zanzibar Waterfront & Spice Coast Hero Styling) */}
      {currentPromo ? (
        <section className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#072540] via-[#0B3759] to-[#085E7A] border border-stone-200 dark:border-slate-800">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-6 p-5 sm:p-8 flex flex-col justify-center space-y-3 text-white">
              <div className="text-[11px] font-bold tracking-wider text-amber-300 uppercase">
                {tr('TANGAZO LA ZOM', 'ZOM FEATURED')} · {currentUser.location}
              </div>
              <h1 className="text-xl sm:text-3xl font-bold leading-tight text-balance">
                {currentPromo.title}
              </h1>
              <p className="text-xs sm:text-sm text-sky-100 leading-relaxed">
                {currentPromo.subtitle}
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                {currentPromo.linkedProductId && (
                  <button
                    type="button"
                    onClick={() => handlePromoClick(currentPromo)}
                    className="px-4 py-2.5 rounded-xl bg-[#0070F3] text-white text-xs sm:text-sm font-semibold hover:bg-[#005ad1] min-h-[42px]"
                  >
                    {currentPromo.ctaLabel || tr('Fungua Bidhaa', 'View Product')}
                  </button>
                )}
                {currentPromo.externalUrl && (
                  <a
                    href={currentPromo.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 rounded-xl bg-white text-[#072540] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 min-h-[42px]"
                  >
                    {currentPromo.ctaLabel || tr('Tembelea Huduma', 'Visit Service')}
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                {activePromos.length > 1 && (
                  <div className="flex items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={() =>
                        setPromoIndex((i) => (i - 1 + activePromos.length) % activePromos.length)
                      }
                      className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center text-white"
                      aria-label="Tangazo lililopita"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPromoIndex((i) => (i + 1) % activePromos.length)}
                      className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center text-white"
                      aria-label="Tangazo linalofuata"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div
              onClick={() => handlePromoClick(currentPromo)}
              className="lg:col-span-6 relative h-52 sm:h-64 lg:h-72 bg-slate-900 cursor-pointer overflow-hidden"
            >
              <img
                src={currentPromo.mediaUrl || ZOM_HERO_URL}
                alt={currentPromo.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </section>
      ) : (
        <section className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#072540] to-[#085E7A] text-white p-6">
          <h1 className="text-2xl font-bold">Zanzibar Online Market</h1>
          <p className="text-sm text-sky-100 mt-1">
            {tr('Nunua bidhaa halisi kote Unguja na Pemba.', 'Shop authentic Zanzibar goods across Unguja and Pemba.')}
          </p>
        </section>
      )}

      {/* Category Filter Tabs + 1/2/3 Column Grid Layout Selector */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 flex-1 min-w-0">
            {['Wote', ...PRODUCT_CATEGORIES].map((cat) => {
              const active = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors min-h-[40px] ${
                    active
                      ? 'bg-[#072540] dark:bg-sky-600 text-white'
                      : 'bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  {cat === 'Wote' ? tr('Wote', 'All') : cat}
                </button>
              );
            })}
          </div>

          {/* 1 / 2 / 3 Columns Per Row Switcher */}
          <div
            className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 shrink-0"
            title={tr('Chagua idadi ya picha kwa mstari', 'Choose products per row')}
          >
            <span className="hidden sm:inline text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-1.5">
              {tr('Mpangilio:', 'Grid:')}
            </span>
            {(
              [
                { cols: 1 as GridCols, icon: Square, label: '1' },
                { cols: 2 as GridCols, icon: Columns2, label: '2' },
                { cols: 3 as GridCols, icon: Columns3, label: '3' },
              ]
            ).map((opt) => {
              const Icon = opt.icon;
              const active = gridCols === opt.cols;
              return (
                <button
                  key={opt.cols}
                  type="button"
                  onClick={() => setGridCols(opt.cols)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-colors min-h-[34px] ${
                    active
                      ? 'bg-[#072540] dark:bg-sky-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Product Grid */}
        {filteredProducts.length === 0 ? (
          <div className="bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-2">
            <ShoppingBag className="w-8 h-8 text-slate-400 mx-auto" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {tr('Hakuna bidhaa zilizopatikana', 'No products found')}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {tr(
                'Jaribu kubadilisha neno la utafutaji au chagua aina nyingine ya bidhaa.',
                'Try changing your search keyword or picking another category.'
              )}
            </p>
          </div>
        ) : (
          <div className={`grid ${gridClass}`}>
            {filteredProducts.map((product) => (
              <article
                key={product.id}
                className="group bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col hover:border-[#0891B2]/70 transition-all"
              >
                <div
                  className={`relative w-full bg-stone-100 dark:bg-slate-900 overflow-hidden flex items-center justify-center ${
                    gridCols === 1 ? 'aspect-[16/10] sm:aspect-[16/9]' : 'aspect-[4/3]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveProduct(product)}
                    className="w-full h-full flex items-center justify-center text-left"
                  >
                    {product.imageUrl ? (
                      <img
                        src={product.imageUrl}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-slate-400">
                        <ImageOff className="w-6 h-6" />
                        <span className="text-[10px]">{tr('Haina picha', 'No image')}</span>
                      </div>
                    )}
                  </button>
                  {product.imageUrl && (
                    <button
                      type="button"
                      onClick={() => downloadImageWithZomWatermark(product.imageUrl, product.name)}
                      title={tr('Pakua Picha yenye Logo ya ZOM', 'Download Photo with ZOM Logo')}
                      className={`absolute top-2 right-2 rounded-xl bg-white/90 dark:bg-slate-900/90 text-[#072540] dark:text-white flex items-center justify-center shadow-sm ${
                        isCompact3 ? 'w-7 h-7 sm:w-9 sm:h-9' : 'w-9 h-9'
                      }`}
                    >
                      <Download className={isCompact3 ? 'w-3.5 h-3.5 sm:w-4 sm:h-4' : 'w-4 h-4'} />
                    </button>
                  )}
                </div>

                <div
                  className={`flex-1 flex flex-col justify-between ${
                    isCompact3 ? 'p-2 sm:p-3.5 space-y-2' : 'p-3.5 sm:p-5 space-y-3'
                  }`}
                >
                  <div className="space-y-1">
                    {!isCompact3 && (
                      <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                        <span className="truncate">{product.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{product.merchantLocation}</span>
                      </div>
                    )}
                    <h3
                      className={`font-bold text-[#072540] dark:text-white line-clamp-2 ${
                        isCompact3 ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'
                      }`}
                    >
                      {product.name}
                    </h3>
                    {gridCols === 1 && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {product.description}
                      </p>
                    )}
                    {!isCompact3 && (
                      <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                        {SIZE_TYPE_LABELS[product.sizeType]}:{' '}
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {product.sizeValue}
                        </span>
                      </div>
                    )}
                  </div>

                  <div
                    className={`pt-2 border-t border-stone-100 dark:border-slate-800 flex ${
                      isCompact3
                        ? 'flex-col gap-1.5'
                        : 'flex-col sm:flex-row sm:items-center justify-between gap-2'
                    }`}
                  >
                    <div className="min-w-0">
                      <div
                        className={`font-bold text-[#072540] dark:text-sky-300 font-mono tabular-nums ${
                          isCompact3 ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'
                        }`}
                      >
                        {formatTzs(product.priceTzs)}
                      </div>
                      <div className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                        {product.merchantName}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveProduct(product)}
                      className={`rounded-xl bg-[#0070F3] text-white font-semibold hover:bg-[#005ad1] transition-colors whitespace-nowrap shrink-0 ${
                        isCompact3
                          ? 'w-full py-1.5 px-2 text-[11px] sm:text-xs min-h-[34px]'
                          : 'px-3.5 py-2 text-xs min-h-[38px]'
                      }`}
                    >
                      {isCompact3 ? tr('Nunua', 'Buy') : tr('Nunua Bidhaa', 'Buy Item')}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Product Checkout & Post-Order Communication Modal */}
      {inspectingProduct && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-[#101B2D] w-full max-w-2xl rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto">
            <div className="sticky top-0 bg-white dark:bg-[#101B2D] border-b border-stone-100 dark:border-slate-800 px-5 py-4 flex items-center justify-between z-10">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={ZOM_LOGO_URL}
                  alt="ZOM"
                  className="w-7 h-7 rounded-full object-cover shrink-0"
                />
                <h3 className="text-base sm:text-lg font-bold text-[#072540] dark:text-white truncate">
                  {orderSuccess ? tr('Oda Imetumwa — Lipa Sasa', 'Order Sent — Pay Now') : inspectingProduct.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeProductModal}
                className="w-10 h-10 rounded-xl bg-stone-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              {orderSuccess ? (
                <div className="space-y-5">
                  <div className="p-4 sm:p-5 rounded-2xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 space-y-2.5">
                    <div className="flex items-center gap-2 text-[#072540] dark:text-white font-bold">
                      <CheckCircle2 className="w-5 h-5 text-[#0070F3]" />
                      {tr('Oda Namba', 'Order #')} {orderSuccess.receiptNumber} {tr('Imepokelewa!', 'Received!')}
                    </div>
                    <p className="text-sm text-slate-700 dark:text-slate-200">
                      {tr('Fanya malipo ya', 'Pay')}{' '}
                      <span className="font-mono font-bold">{formatTzs(orderSuccess.totalTzs)}</span>{' '}
                      {tr('kwenda kwa', 'to')}{' '}
                      <span className="font-semibold">{orderSuccess.merchantName}</span>:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-sky-200 dark:border-slate-700">
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          Lipa Namba ({orderSuccess.lipaNetwork || 'Biashara'})
                        </div>
                        <div className="text-lg font-bold font-mono text-[#072540] dark:text-sky-300">
                          {orderSuccess.lipaNumber}
                        </div>
                      </div>
                      <div className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-sky-200 dark:border-slate-700">
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {tr('Simu ya Mfanyabiashara', 'Merchant Phone')}
                        </div>
                        <div className="text-lg font-bold font-mono text-[#072540] dark:text-sky-300">
                          {orderSuccess.merchantPhone}
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {tr(
                      'Baada ya kukamilisha oda, sasa unaweza kuchati au kupiga simu/video na mfanyabiashara huyu kuhusu malipo au mzigo wako.',
                      'Now that your order is placed, you can chat or start a voice/video call with the merchant.'
                    )}
                  </p>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        closeProductModal();
                        onStartDirectChat(orderSuccess.merchantOwnerId);
                      }}
                      className="py-2.5 px-3 rounded-xl border border-stone-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 min-h-[44px]"
                    >
                      <MessageSquare className="w-4 h-4" /> {tr('Chati', 'Chat')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = orderSuccess.merchantOwnerId;
                        const targetName = orderSuccess.merchantName;
                        closeProductModal();
                        onStartDirectCall(targetId, targetName, 'voice');
                      }}
                      className="py-2.5 px-3 rounded-xl border border-stone-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 min-h-[44px]"
                    >
                      <Phone className="w-4 h-4" /> Voice Call
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = orderSuccess.merchantOwnerId;
                        const targetName = orderSuccess.merchantName;
                        closeProductModal();
                        onStartDirectCall(targetId, targetName, 'video');
                      }}
                      className="py-2.5 px-3 rounded-xl border border-stone-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 min-h-[44px]"
                    >
                      <Video className="w-4 h-4" /> Video Call
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        closeProductModal();
                        onGoToOrders();
                      }}
                      className="py-2.5 px-3 rounded-xl bg-[#072540] dark:bg-sky-600 text-white text-xs font-semibold min-h-[44px]"
                    >
                      {tr('My Oda & Risiti', 'Orders & Receipts')}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div className="relative aspect-[4/3] rounded-2xl overflow-hidden bg-stone-100 dark:bg-slate-900 border border-stone-200 dark:border-slate-700 flex items-center justify-center">
                      {inspectingProduct.imageUrl ? (
                        <>
                          <img
                            src={inspectingProduct.imageUrl}
                            alt={inspectingProduct.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              downloadImageWithZomWatermark(
                                inspectingProduct.imageUrl,
                                inspectingProduct.name
                              )
                            }
                            className="absolute bottom-2.5 right-2.5 px-3 py-1.5 rounded-xl bg-[#072540]/85 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {tr('Pakua (ZOM)', 'Save (ZOM)')}
                          </button>
                        </>
                      ) : (
                        <ImageOff className="w-8 h-8 text-slate-400" />
                      )}
                    </div>
                    <div className="space-y-3">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {inspectingProduct.category} · {inspectingProduct.merchantLocation}
                      </div>
                      <div className="text-2xl font-bold font-mono text-[#072540] dark:text-sky-300 tabular-nums">
                        {formatTzs(inspectingProduct.priceTzs)}
                      </div>
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        {inspectingProduct.description}
                      </p>
                      <div className="text-xs bg-stone-50 dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-xl p-3 space-y-1">
                        <div>
                          <span className="text-slate-500 dark:text-slate-400">
                            {tr('Kipimo', 'Size')} ({SIZE_TYPE_LABELS[inspectingProduct.sizeType]}):{' '}
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {inspectingProduct.sizeValue}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 dark:text-slate-400">
                            {tr('Biashara:', 'Shop:')}{' '}
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {inspectingProduct.merchantName}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {orderError && (
                    <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
                      {orderError}
                    </div>
                  )}

                  <form onSubmit={handlePlaceOrder} className="space-y-4 pt-2 border-t border-stone-100 dark:border-slate-800">
                    {inspectingProduct.merchantLipaAccounts &&
                      inspectingProduct.merchantLipaAccounts.length > 0 && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                            {tr('Chagua Lipa Namba ya Malipo', 'Choose Lipa Namba')}
                          </label>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {inspectingProduct.merchantLipaAccounts.map((acc) => {
                              const picked =
                                (selectedLipaId || inspectingProduct.merchantLipaAccounts?.[0]?.id) === acc.id;
                              return (
                                <button
                                  key={acc.id}
                                  type="button"
                                  onClick={() => setSelectedLipaId(acc.id)}
                                  className={`p-3 rounded-xl border text-left text-xs transition-colors ${
                                    picked
                                      ? 'border-[#0070F3] bg-sky-50 dark:bg-sky-950/60'
                                      : 'border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                                  }`}
                                >
                                  <div className="font-bold text-[#072540] dark:text-white">{acc.network}</div>
                                  <div className="font-mono font-bold text-[#0070F3] dark:text-sky-400 text-sm">
                                    {acc.lipaNumber}
                                  </div>
                                  <div className="text-slate-500 dark:text-slate-400 truncate">
                                    {acc.accountName}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          {tr('Idadi (Quantity)', 'Quantity')}
                        </label>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                            className="w-10 h-10 rounded-xl border border-stone-300 dark:border-slate-700 font-bold text-slate-800 dark:text-white"
                          >
                            -
                          </button>
                          <span className="font-mono font-bold text-base w-8 text-center tabular-nums">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => setQuantity((q) => q + 1)}
                            className="w-10 h-10 rounded-xl border border-stone-300 dark:border-slate-700 font-bold text-slate-800 dark:text-white"
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          {tr('Jumla ya Malipo', 'Total Payment')}
                        </label>
                        <div className="h-10 flex items-center text-lg font-bold font-mono text-[#072540] dark:text-sky-300 tabular-nums">
                          {formatTzs(inspectingProduct.priceTzs * quantity)}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        {tr('Maelezo ya Ziada kwa Muuzaji (Hiari)', 'Extra Note for Merchant (Optional)')}
                      </label>
                      <input
                        type="text"
                        value={paymentNote}
                        onChange={(e) => setPaymentNote(e.target.value)}
                        placeholder={tr(
                          'Mfano: Nitalipa kwa Mixx by Yas, nipo Stone Town...',
                          'Example: Paying via mobile money, Stone Town...'
                        )}
                        className="w-full px-4 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={ordering}
                      className="w-full py-3.5 px-5 rounded-xl bg-[#0070F3] text-white text-sm font-bold hover:bg-[#005ad1] transition-colors disabled:opacity-50 min-h-[48px]"
                    >
                      {ordering
                        ? tr('Inatuma Oda...', 'Placing Order...')
                        : tr('Kamilisha Kuagiza & Pata Lipa Namba', 'Place Order & Get Lipa Namba')}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
