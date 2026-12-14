import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Film,
  Flame,
  Heart,
  MessageCircle,
  Pause,
  Play,
  Search,
  Send,
  ShoppingBag,
  UserCheck,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiFetch, formatTimeShort, formatTzs } from '../lib/api';
import { useAppPreferences } from '../lib/appPreferences';
import { downloadImageWithZomWatermark, downloadVideoWithZomWatermark } from '../lib/notifications';
import { Product, ProductVideo, PromoAd, UserAccount, ZOM_LOGO_URL } from '../types';

interface VideoFeedViewProps {
  currentUser: UserAccount;
  videos: ProductVideo[];
  promoAds?: PromoAd[];
  products: Product[];
  followedMerchantIds: string[];
  watchPreferences: Record<string, number>;
  onVideoUpdated: (video: ProductVideo) => void;
  onFollowsUpdated: (merchantIds: string[]) => void;
  onBuyLinkedProduct: (product: Product) => void;
}

type ReelSlide =
  | { kind: 'product_video'; id: string; video: ProductVideo }
  | { kind: 'promo_video'; id: string; promo: PromoAd };

export function VideoFeedView({
  currentUser,
  videos,
  promoAds = [],
  products,
  followedMerchantIds,
  watchPreferences,
  onVideoUpdated,
  onFollowsUpdated,
  onBuyLinkedProduct,
}: VideoFeedViewProps) {
  const { tr } = useAppPreferences();
  const [searchBusiness, setSearchBusiness] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [pausedByUserId, setPausedByUserId] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [commentVideoId, setCommentVideoId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<Record<string, HTMLElement | null>>({});
  const videoElRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const watchStartRef = useRef<{ videoId: string; startedAt: number } | null>(null);

  // Order product videos + active promo videos (Admin promo videos render inside Reels feed!)
  const sortedSlides = useMemo<ReelSlide[]>(() => {
    const q = searchBusiness.trim().toLowerCase();
    const filteredVideos = q
      ? videos.filter(
          (v) =>
            v.merchantName.toLowerCase().includes(q) ||
            v.productName.toLowerCase().includes(q) ||
            v.title.toLowerCase().includes(q)
        )
      : videos;

    const activePromoVideos = promoAds.filter((a) => {
      if (!a.active || a.kind !== 'video' || !a.mediaUrl) return false;
      if (!q) return true;
      return a.title.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q);
    });

    const maxWatch = Math.max(1, ...Object.values(watchPreferences || {}));
    const now = Date.now();
    const followedSet = new Set(followedMerchantIds);

    const rankedVideos = [...filteredVideos].sort((a, b) => {
      const boostA = a.boostedByAdmin ? 150 : 0;
      const boostB = b.boostedByAdmin ? 150 : 0;

      const timeA = new Date(a.createdAt).getTime();
      const timeB = new Date(b.createdAt).getTime();
      const ageHoursA = Math.max(0, (now - timeA) / 3600000);
      const ageHoursB = Math.max(0, (now - timeB) / 3600000);
      const recencyA = Math.max(0, 100 - ageHoursA * 2);
      const recencyB = Math.max(0, 100 - ageHoursB * 2);

      const catPrefA = ((watchPreferences[a.productCategory || ''] || 0) / maxWatch) * 45;
      const catPrefB = ((watchPreferences[b.productCategory || ''] || 0) / maxWatch) * 45;

      const folA = followedSet.has(a.merchantId) ? 20 : 0;
      const folB = followedSet.has(b.merchantId) ? 20 : 0;

      const scoreA = boostA + recencyA + catPrefA + folA;
      const scoreB = boostB + recencyB + catPrefB + folB;
      if (Math.abs(scoreB - scoreA) > 1) return scoreB - scoreA;
      return timeB - timeA;
    });

    const promoSlides: ReelSlide[] = activePromoVideos.map((promo) => ({
      kind: 'promo_video',
      id: promo.id,
      promo,
    }));
    const videoSlides: ReelSlide[] = rankedVideos.map((video) => ({
      kind: 'product_video',
      id: video.id,
      video,
    }));

    return [...promoSlides, ...videoSlides];
  }, [videos, promoAds, searchBusiness, watchPreferences, followedMerchantIds]);

  const currentPlayingId = activeVideoId || sortedSlides[0]?.id || null;

  // IntersectionObserver for automatic TikTok-style playback on scroll
  useEffect(() => {
    const root = containerRef.current;
    if (!root || sortedSlides.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const vidId = entry.target.getAttribute('data-video-id');
          if (!vidId) return;
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            setActiveVideoId(vidId);
            setPausedByUserId((prev) => (prev === vidId ? prev : null));
          }
        });
      },
      { root, threshold: [0.6] }
    );

    sortedSlides.forEach((s) => {
      const el = slideRefs.current[s.id];
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [sortedSlides]);

  // Synchronize HTMLVideoElement play/pause + sound across slides
  useEffect(() => {
    sortedSlides.forEach((s) => {
      const el = videoElRefs.current[s.id];
      if (!el) return;
      el.muted = muted;
      const shouldPlay = currentPlayingId === s.id && pausedByUserId !== s.id;
      if (shouldPlay) {
        const playPromise = el.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            el.muted = true;
            setMuted(true);
            el.play().catch(() => {});
          });
        }
      } else {
        el.pause();
      }
    });
  }, [currentPlayingId, pausedByUserId, muted, sortedSlides]);

  // Report watch duration for product videos
  useEffect(() => {
    if (!currentPlayingId) return;
    const isProductVideo = videos.some((v) => v.id === currentPlayingId);
    if (!isProductVideo) return;
    watchStartRef.current = { videoId: currentPlayingId, startedAt: Date.now() };
    return () => {
      const current = watchStartRef.current;
      if (current) {
        const elapsed = Date.now() - current.startedAt;
        if (elapsed >= 2000) {
          apiFetch(`/api/videos/${current.videoId}/watch`, {
            method: 'POST',
            body: JSON.stringify({ watchMs: elapsed }),
          }).catch(() => {});
        }
      }
    };
  }, [currentPlayingId, videos]);

  const togglePlayPause = (videoId: string) => {
    setPausedByUserId((prev) => (prev === videoId ? null : videoId));
  };

  const handleToggleLike = async (videoId: string) => {
    const target = videos.find((v) => v.id === videoId);
    if (target) {
      const liked = target.likedBy?.includes(currentUser.id) || false;
      const nextLikedBy = liked
        ? (target.likedBy || []).filter((id) => id !== currentUser.id)
        : [...(target.likedBy || []), currentUser.id];
      onVideoUpdated({
        ...target,
        likedBy: nextLikedBy,
        likesCount: Math.max(0, target.likesCount + (liked ? -1 : 1)),
      });
    }
    const res = await apiFetch<{ video: ProductVideo }>(`/api/videos/${videoId}/like`, {
      method: 'POST',
    });
    onVideoUpdated(res.video);
  };

  const handleToggleFollow = async (merchantId: string) => {
    const already = followedMerchantIds.includes(merchantId);
    const optimistic = already
      ? followedMerchantIds.filter((id) => id !== merchantId)
      : [...followedMerchantIds, merchantId];
    onFollowsUpdated(optimistic);
    const res = await apiFetch<{ followedMerchantIds: string[] }>('/api/follows/toggle', {
      method: 'POST',
      body: JSON.stringify({ merchantId }),
    });
    onFollowsUpdated(res.followedMerchantIds);
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentVideoId || !commentText.trim()) return;
    setSendingComment(true);
    try {
      const res = await apiFetch<{ video: ProductVideo }>(`/api/videos/${commentVideoId}/comment`, {
        method: 'POST',
        body: JSON.stringify({ text: commentText.trim() }),
      });
      onVideoUpdated(res.video);
      setCommentText('');
    } finally {
      setSendingComment(false);
    }
  };

  const handleDownloadMedia = (mediaUrl: string, title: string, isRealVideo: boolean, posterUrl?: string) => {
    if (isRealVideo) {
      downloadVideoWithZomWatermark(mediaUrl, title);
    } else if (posterUrl) {
      downloadImageWithZomWatermark(posterUrl, title);
    }
  };

  const activeCommentVideo = videos.find((v) => v.id === commentVideoId) || null;

  return (
    <div className="relative w-full h-[calc(100dvh-7.1rem)] md:h-[calc(100dvh-3.65rem)] bg-black overflow-hidden">
      {/* Floating Transparent Top Overlay: Brand + Business Search + Sound */}
      <div className="absolute top-0 inset-x-0 z-20 p-3 sm:px-6 bg-gradient-to-b from-black/75 via-black/35 to-transparent pointer-events-none">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2 pointer-events-auto">
          <div className="flex items-center gap-2 bg-black/50 backdrop-blur-md px-3 py-1.5 rounded-full text-white text-xs font-bold border border-white/15">
            <img src={ZOM_LOGO_URL} alt="ZOM" className="w-5 h-5 rounded-full object-cover" />
            <span>ZOM Reels</span>
          </div>

          <div className="flex items-center gap-2">
            {searchOpen ? (
              <div className="flex items-center gap-1.5 bg-black/75 backdrop-blur-md border border-white/25 rounded-full px-3 py-1.5 w-56 sm:w-72">
                <Search className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <input
                  type="search"
                  autoFocus
                  value={searchBusiness}
                  onChange={(e) => setSearchBusiness(e.target.value)}
                  placeholder={tr('Tafuta biashara au bidhaa...', 'Search business or item...')}
                  className="bg-transparent text-white text-xs placeholder:text-slate-300 focus:outline-none flex-1 min-w-0"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchBusiness('');
                    setSearchOpen(false);
                  }}
                  className="text-slate-300 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="px-3 py-1.5 rounded-full bg-black/50 backdrop-blur-md border border-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Search className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{tr('Tafuta Biashara', 'Search')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              title={muted ? tr('Washa Sauti', 'Unmute') : tr('Zima Sauti', 'Mute')}
              className="w-9 h-9 rounded-full bg-black/50 backdrop-blur-md border border-white/20 text-white flex items-center justify-center"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {sortedSlides.length === 0 ? (
        <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center text-white bg-slate-950 space-y-3">
          <Film className="w-11 h-11 text-sky-400" />
          <h2 className="text-lg font-bold">
            {tr('Hakuna Video Zilizopatikana', 'No Videos Found')}
          </h2>
          <p className="text-sm text-slate-300 max-w-sm">
            {tr(
              'Jaribu jina jingine la biashara au subiri wafanyabiashara na Admin wapandishe video mpya.',
              'Try a different business name or wait for merchants and Admin to post new reels.'
            )}
          </p>
        </div>
      ) : (
        /* Full-Screen Vertical Snap Container */
        <div
          ref={containerRef}
          className="w-full h-full overflow-y-scroll snap-y snap-mandatory scroll-smooth no-scrollbar"
        >
          {sortedSlides.map((slide) => {
            if (slide.kind === 'promo_video') {
              const promo = slide.promo;
              const linkedProduct = promo.linkedProductId
                ? products.find((p) => p.id === promo.linkedProductId)
                : undefined;
              const isPaused = pausedByUserId === promo.id;

              return (
                <article
                  key={promo.id}
                  data-video-id={promo.id}
                  ref={(el) => {
                    slideRefs.current[promo.id] = el;
                  }}
                  className="relative w-full h-full snap-start snap-always bg-black flex items-center justify-center overflow-hidden"
                >
                  <div
                    onClick={() => togglePlayPause(promo.id)}
                    className="relative w-full h-full max-w-2xl mx-auto flex items-center justify-center cursor-pointer select-none"
                  >
                    <video
                      ref={(el) => {
                        videoElRefs.current[promo.id] = el;
                      }}
                      src={promo.mediaUrl}
                      poster={promo.posterUrl || undefined}
                      loop
                      playsInline
                      preload="auto"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-black/30 pointer-events-none" />
                    {isPaused && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <span className="w-16 h-16 rounded-full bg-black/60 backdrop-blur-md text-white flex items-center justify-center border border-white/25">
                          <Play className="w-8 h-8 ml-0.5" />
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Right-Side Action Rail for Promo Video */}
                  <div className="absolute right-3 sm:right-6 bottom-28 flex flex-col items-center gap-3.5 z-20">
                    <button
                      type="button"
                      onClick={() => togglePlayPause(promo.id)}
                      className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md border border-white/15 text-white flex items-center justify-center"
                    >
                      {isPaused ? <Play className="w-5 h-5 ml-0.5" /> : <Pause className="w-5 h-5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadMedia(promo.mediaUrl, promo.title, true)}
                      className="flex flex-col items-center gap-1 text-white"
                    >
                      <span className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md border border-white/15 flex items-center justify-center">
                        <Download className="w-5 h-5" />
                      </span>
                      <span className="text-[10px] font-semibold drop-shadow">{tr('Pakua', 'Save')}</span>
                    </button>
                  </div>

                  {/* Bottom Promo Overlay */}
                  <div className="absolute bottom-0 inset-x-0 z-20 p-4 sm:p-6 pointer-events-none">
                    <div className="max-w-2xl mx-auto pr-14 space-y-2.5 pointer-events-auto">
                      <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-extrabold uppercase tracking-wide">
                        <Flame className="w-3 h-3" />
                        {tr('Tangazo la ZOM', 'ZOM Sponsored')}
                      </div>
                      <h3 className="text-sm sm:text-base font-bold text-white line-clamp-2 drop-shadow">
                        {promo.title}
                      </h3>
                      <p className="text-xs text-slate-200 line-clamp-2 drop-shadow">{promo.subtitle}</p>
                      {(linkedProduct || promo.externalUrl) && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {linkedProduct && (
                            <button
                              type="button"
                              onClick={() => onBuyLinkedProduct(linkedProduct)}
                              className="px-4 py-2 rounded-xl bg-[#0070F3] hover:bg-[#005ad1] text-white text-xs font-bold inline-flex items-center gap-1.5 min-h-[38px]"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" />
                              {promo.ctaLabel || tr('Nunua Bidhaa Hii', 'Buy Product')}
                            </button>
                          )}
                          {promo.externalUrl && (
                            <a
                              href={promo.externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-4 py-2 rounded-xl bg-white text-[#072540] text-xs font-bold inline-flex items-center gap-1.5 min-h-[38px]"
                            >
                              {promo.ctaLabel || tr('Tembelea Huduma', 'Visit Link')}
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            }

            const video = slide.video;
            const linkedProduct = products.find((p) => p.id === video.productId);
            const isRealVideo =
              video.videoUrl.startsWith('/uploads/') ||
              video.videoUrl.startsWith('http://') ||
              video.videoUrl.startsWith('https://');
            const isActiveSlide = currentPlayingId === video.id;
            const isPaused = pausedByUserId === video.id;
            const likedByMe = Boolean(video.likedBy?.includes(currentUser.id));
            const isFollowed = followedMerchantIds.includes(video.merchantId);

            return (
              <article
                key={video.id}
                data-video-id={video.id}
                ref={(el) => {
                  slideRefs.current[video.id] = el;
                }}
                className="relative w-full h-full snap-start snap-always bg-black flex items-center justify-center overflow-hidden"
              >
                {/* Full-Screen Media Layer */}
                <div
                  onClick={() => togglePlayPause(video.id)}
                  className="relative w-full h-full max-w-2xl mx-auto flex items-center justify-center cursor-pointer select-none"
                >
                  {isRealVideo ? (
                    <video
                      ref={(el) => {
                        videoElRefs.current[video.id] = el;
                      }}
                      src={video.videoUrl}
                      poster={video.posterUrl || undefined}
                      loop
                      playsInline
                      preload="auto"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <>
                      <img
                        src={video.posterUrl}
                        alt={video.title}
                        referrerPolicy="no-referrer"
                        className={`w-full h-full object-cover transition-transform duration-[6000ms] ease-linear ${
                          isActiveSlide && !isPaused ? 'scale-110' : 'scale-100'
                        }`}
                      />
                      {isActiveSlide && !isPaused && (
                        <div className="absolute top-14 inset-x-4 h-0.5 bg-white/25 overflow-hidden rounded-full">
                          <div className="h-full bg-sky-400 w-full animate-pulse" />
                        </div>
                      )}
                    </>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-black/30 pointer-events-none" />

                  {isPaused && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <span className="w-16 h-16 rounded-full bg-black/60 backdrop-blur-md text-white flex items-center justify-center border border-white/25">
                        <Play className="w-8 h-8 ml-0.5" />
                      </span>
                    </div>
                  )}
                </div>

                {/* Right-Side TikTok Action Rail */}
                <div className="absolute right-3 sm:right-6 bottom-28 flex flex-col items-center gap-3.5 z-20">
                  <button
                    type="button"
                    onClick={() => togglePlayPause(video.id)}
                    className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md border border-white/15 text-white flex items-center justify-center"
                    title={isPaused ? tr('Cheza', 'Play') : tr('Simamisha', 'Pause')}
                  >
                    {isPaused ? <Play className="w-5 h-5 ml-0.5" /> : <Pause className="w-5 h-5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleLike(video.id)}
                    className="flex flex-col items-center gap-1 text-white"
                  >
                    <span
                      className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md border border-white/15 ${
                        likedByMe ? 'bg-red-600 text-white' : 'bg-black/50 text-white'
                      }`}
                    >
                      <Heart className={`w-5 h-5 ${likedByMe ? 'fill-white' : ''}`} />
                    </span>
                    <span className="text-[11px] font-bold font-mono tabular-nums drop-shadow">
                      {video.likesCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCommentVideoId(video.id)}
                    className="flex flex-col items-center gap-1 text-white"
                  >
                    <span className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md border border-white/15 flex items-center justify-center">
                      <MessageCircle className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-bold font-mono tabular-nums drop-shadow">
                      {video.comments?.length || 0}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadMedia(video.videoUrl, video.title, isRealVideo, video.posterUrl)
                    }
                    className="flex flex-col items-center gap-1 text-white"
                  >
                    <span className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md border border-white/15 flex items-center justify-center">
                      <Download className="w-5 h-5" />
                    </span>
                    <span className="text-[10px] font-semibold drop-shadow">{tr('Pakua', 'Save')}</span>
                  </button>
                </div>

                {/* Bottom Floating Overlay */}
                <div className="absolute bottom-0 inset-x-0 z-20 p-4 sm:p-6 pointer-events-none">
                  <div className="max-w-2xl mx-auto pr-14 space-y-2.5 pointer-events-auto">
                    <div className="flex flex-wrap items-center gap-2">
                      {video.boostedByAdmin && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-extrabold uppercase tracking-wide">
                          <Flame className="w-3 h-3" />
                          {tr('Inayovuma', 'Promoted')}
                        </span>
                      )}
                      <span className="text-sm font-bold text-sky-300 drop-shadow">{video.merchantName}</span>
                      {video.ownerId !== currentUser.id && (
                        <button
                          type="button"
                          onClick={() => handleToggleFollow(video.merchantId)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 ${
                            isFollowed
                              ? 'bg-white/20 text-white border border-white/40 backdrop-blur-sm'
                              : 'bg-[#0070F3] text-white'
                          }`}
                        >
                          {isFollowed ? (
                            <>
                              <UserCheck className="w-3 h-3" /> {tr('Unafollow', 'Following')}
                            </>
                          ) : (
                            <>
                              <UserPlus className="w-3 h-3" /> Follow
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    <h3 className="text-sm sm:text-base font-bold text-white line-clamp-2 drop-shadow">
                      {video.title}
                    </h3>

                    <div className="flex items-center justify-between gap-2 text-xs text-slate-100 bg-black/45 backdrop-blur-md border border-white/15 rounded-xl px-3 py-2">
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{video.productName}</div>
                        <div className="font-mono font-bold text-sky-300 tabular-nums">
                          {formatTzs(video.productPriceTzs)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!linkedProduct}
                        onClick={() => linkedProduct && onBuyLinkedProduct(linkedProduct)}
                        className="px-3.5 py-2 rounded-lg bg-[#0070F3] hover:bg-[#005ad1] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50 min-h-[38px]"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        {linkedProduct ? tr('Nunua Sasa', 'Buy Now') : tr('Haipo', 'Unavailable')}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Comments Drawer Modal */}
      {activeCommentVideo && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-[#101B2D] w-full max-w-lg rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 max-h-[82vh] flex flex-col">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#072540] dark:text-white truncate">
                  {tr('Maoni', 'Comments')} ({activeCommentVideo.comments?.length || 0})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {activeCommentVideo.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCommentVideoId(null)}
                className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {!activeCommentVideo.comments || activeCommentVideo.comments.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-8">
                  {tr('Kuwa wa kwanza kuweka maoni kwenye video hii.', 'Be the first to comment on this video.')}
                </p>
              ) : (
                activeCommentVideo.comments.map((c) => (
                  <div
                    key={c.id}
                    className="bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#072540] dark:text-white">{c.userName}</span>
                      <span className="text-slate-400">{formatTimeShort(c.createdAt)}</span>
                    </div>
                    <p className="text-sm text-slate-700 dark:text-slate-200 mt-1">{c.text}</p>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleSubmitComment}
              className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
            >
              <input
                type="text"
                required
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={tr('Andika maoni yako...', 'Write a comment...')}
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#0070F3]"
              />
              <button
                type="submit"
                disabled={sendingComment}
                className="px-4 py-2.5 rounded-xl bg-[#0070F3] text-white text-xs font-bold inline-flex items-center gap-1.5 min-h-[42px]"
              >
                <Send className="w-4 h-4" />
                {tr('Tuma', 'Send')}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
