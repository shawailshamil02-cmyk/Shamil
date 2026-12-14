import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Bike,
  Film,
  Home,
  LogOut,
  MessageSquare,
  Moon,
  Radio,
  Receipt,
  Settings,
  ShieldCheck,
  Store,
  Sun,
} from 'lucide-react';
import { AdminDashboardView } from './components/AdminDashboardView';
import { ActiveCallSession, CallModal } from './components/CallModal';
import { ChatContact, ChatHubView } from './components/ChatHubView';
import { DeliveryCenterView } from './components/DeliveryCenterView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlobalUploadProgressBanner } from './components/GlobalUploadProgressBanner';
import { InstallAppNotificationBanner } from './components/InstallAppNotificationBanner';
import { LiveStreamView } from './components/LiveStreamView';
import { MerchantAccountView } from './components/MerchantAccountView';
import { NotificationsSmsView } from './components/NotificationsSmsView';
import { OnboardingAuth } from './components/OnboardingAuth';
import { OrdersAndReceiptsView } from './components/OrdersAndReceiptsView';
import { PendingMerchantView } from './components/PendingMerchantView';
import { PictureLockScreen } from './components/PictureLockScreen';
import { SettingsAndShareView } from './components/SettingsAndShareView';
import { StorefrontHome } from './components/StorefrontHome';
import { VideoFeedView } from './components/VideoFeedView';
import { signOutFirebase } from './firebase';
import { apiFetch, getAuthToken, setAuthToken } from './lib/api';
import { useAppPreferences } from './lib/appPreferences';
import { showOutsideAppNotification } from './lib/notifications';
import {
  CallKind,
  ChatMessage,
  ChatRoom,
  DeliveryItem,
  DriverPublic,
  IncomingCallPayload,
  LiveSession,
  MerchantPublic,
  NotificationItem,
  Order,
  Product,
  ProductVideo,
  PromoAd,
  ReportItem,
  UserAccount,
  WalletEntry,
  ZOM_LOGO_URL,
} from './types';

type ActiveTab =
  | 'home'
  | 'video'
  | 'orders'
  | 'delivery'
  | 'chat'
  | 'live'
  | 'notifications'
  | 'account'
  | 'settings'
  | 'admin';

interface BootstrapPayload {
  user: UserAccount;
  merchants: MerchantPublic[];
  drivers: DriverPublic[];
  products: Product[];
  videos: ProductVideo[];
  orders: Order[];
  deliveries: DeliveryItem[];
  promoAds: PromoAd[];
  walletEntries: WalletEntry[];
  followedMerchantIds: string[];
  watchPreferences: Record<string, number>;
  rooms: ChatRoom[];
  messages: ChatMessage[];
  reports: ReportItem[];
  notifications: NotificationItem[];
  liveSession: LiveSession | null;
  chatContacts: ChatContact[];
  allUsers?: UserAccount[];
}

function getDefaultTabForUser(user: UserAccount): ActiveTab {
  if (user.role === 'admin') return 'admin';
  if (user.role === 'driver') return 'delivery';
  return 'home';
}

function ZomShell() {
  const { theme, toggleTheme, lang, toggleLang, tr } = useAppPreferences();
  const [booting, setBooting] = useState(true);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [pictureLockedUser, setPictureLockedUser] = useState<UserAccount | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');

  const [merchants, setMerchants] = useState<MerchantPublic[]>([]);
  const [drivers, setDrivers] = useState<DriverPublic[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [videos, setVideos] = useState<ProductVideo[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryItem[]>([]);
  const [promoAds, setPromoAds] = useState<PromoAd[]>([]);
  const [walletEntries, setWalletEntries] = useState<WalletEntry[]>([]);
  const [followedMerchantIds, setFollowedMerchantIds] = useState<string[]>([]);
  const [watchPreferences, setWatchPreferences] = useState<Record<string, number>>({});
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [liveSession, setLiveSession] = useState<LiveSession | null>(null);
  const [chatContacts, setChatContacts] = useState<ChatContact[]>([]);
  const [allUsers, setAllUsers] = useState<UserAccount[]>([]);

  const [activeRoomId, setActiveRoomId] = useState<string>('zom_public');
  const [selectedProductFromVideo, setSelectedProductFromVideo] = useState<Product | null>(null);
  const [deliveryPrefillOrder, setDeliveryPrefillOrder] = useState<Order | null>(null);

  // WebSocket & Call state
  const wsRef = useRef<WebSocket | null>(null);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallPayload | null>(null);
  const [incomingSignal, setIncomingSignal] = useState<Record<string, unknown> | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);

  const applyBootstrapPayload = useCallback((data: BootstrapPayload) => {
    setCurrentUser(data.user);
    setMerchants(data.merchants || []);
    setDrivers(data.drivers || []);
    setProducts(data.products || []);
    setVideos(data.videos || []);
    setOrders(data.orders || []);
    setDeliveries(data.deliveries || []);
    setPromoAds(data.promoAds || []);
    setWalletEntries(data.walletEntries || []);
    setFollowedMerchantIds(data.followedMerchantIds || []);
    setWatchPreferences(data.watchPreferences || {});
    setRooms(data.rooms || []);
    setMessages(data.messages || []);
    setReports(data.reports || []);
    setNotifications(data.notifications || []);
    data.notifications?.forEach((n) => seenNotifIdsRef.current.add(n.id));
    setLiveSession(data.liveSession || null);
    setChatContacts(data.chatContacts || []);
    if (data.allUsers) setAllUsers(data.allUsers);
  }, []);

  const loadBootstrap = useCallback(async () => {
    const data = await apiFetch<BootstrapPayload>('/api/bootstrap');
    applyBootstrapPayload(data);
  }, [applyBootstrapPayload]);

  // Instant zero-delay boot: auto-login across device restarts unless Picture Lock is enabled
  useEffect(() => {
    let mounted = true;

    apiFetch<{ user: UserAccount | null; bootstrap?: BootstrapPayload }>('/api/auth/me?bootstrap=1')
      .catch(() => ({ user: null as UserAccount | null, bootstrap: undefined }))
      .then(async (res) => {
        if (!mounted) return;
        if (res.user) {
          const picKey = `zom_pic_unlocked_${res.user.id}`;
          const isUnlockedThisSession =
            typeof sessionStorage !== 'undefined' && sessionStorage.getItem(picKey) === '1';

          if (res.user.role !== 'admin' && res.user.hasPicturePassword && !isUnlockedThisSession) {
            setPictureLockedUser(res.user);
            return;
          }

          setCurrentUser(res.user);
          setActiveTab(getDefaultTabForUser(res.user));
          if (res.bootstrap) {
            applyBootstrapPayload(res.bootstrap);
          } else {
            await loadBootstrap().catch(() => {});
          }
        }
      })
      .finally(() => {
        if (mounted) setBooting(false);
      });

    return () => {
      mounted = false;
    };
  }, [applyBootstrapPayload, loadBootstrap]);

  // Sync updates automatically when returning to app or turning mobile data back on
  useEffect(() => {
    if (!currentUser) return;
    const handleSync = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        loadBootstrap().catch(() => {});
      }
    };
    window.addEventListener('online', handleSync);
    document.addEventListener('visibilitychange', handleSync);
    return () => {
      window.removeEventListener('online', handleSync);
      document.removeEventListener('visibilitychange', handleSync);
    };
  }, [currentUser, loadBootstrap]);

  // Poll pending merchant/driver approval automatically every 12 seconds as a fallback to WebSocket
  useEffect(() => {
    if (!currentUser) return;
    if ((currentUser.role === 'merchant' || currentUser.role === 'driver') && currentUser.status !== 'active') {
      const id = setInterval(() => {
        loadBootstrap().catch(() => {});
      }, 12000);
      return () => clearInterval(id);
    }
  }, [currentUser, loadBootstrap]);

  // Real-time WebSocket Connection
  useEffect(() => {
    if (!currentUser) return;
    let closedByCleanup = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = getAuthToken();
      const wsUrl = `${protocol}//${window.location.host}/ws${token ? `?token=${encodeURIComponent(token)}` : ''}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (ev) => {
        try {
          const { event, payload } = JSON.parse(ev.data) as { event: string; payload: unknown };
          if (event === 'merchant:status_updated') {
            const p = payload as { user: UserAccount; merchant: MerchantPublic | null };
            if (p.user.id === currentUser.id) {
              setCurrentUser(p.user);
              if (p.user.status === 'active') {
                loadBootstrap().catch(() => {});
              }
            }
          } else if (event === 'store:refresh' || event === 'merchant:new_pending' || event === 'driver:new_pending') {
            loadBootstrap().catch(() => {});
          } else if (event === 'product:created') {
            const prod = payload as Product;
            setProducts((prev) => (prev.some((x) => x.id === prod.id) ? prev : [prod, ...prev]));
          } else if (event === 'product:updated') {
            const prod = payload as Product;
            setProducts((prev) => prev.map((x) => (x.id === prod.id ? prod : x)));
          } else if (event === 'product:deleted') {
            const { id } = payload as { id: string };
            setProducts((prev) => prev.filter((x) => x.id !== id));
            setVideos((prev) => prev.filter((v) => v.productId !== id));
          } else if (event === 'video:created') {
            const vid = payload as ProductVideo;
            setVideos((prev) => (prev.some((x) => x.id === vid.id) ? prev : [vid, ...prev]));
          } else if (event === 'video:updated') {
            const vid = payload as ProductVideo;
            setVideos((prev) => prev.map((x) => (x.id === vid.id ? vid : x)));
          } else if (event === 'video:deleted') {
            const { id } = payload as { id: string };
            setVideos((prev) => prev.filter((v) => v.id !== id));
          } else if (event === 'order:created') {
            const ord = payload as Order;
            setOrders((prev) => (prev.some((x) => x.id === ord.id) ? prev : [ord, ...prev]));
          } else if (event === 'order:updated') {
            const ord = payload as Order;
            setOrders((prev) => prev.map((x) => (x.id === ord.id ? ord : x)));
          } else if (event === 'delivery:created') {
            const del = payload as DeliveryItem;
            setDeliveries((prev) => (prev.some((d) => d.id === del.id) ? prev : [del, ...prev]));
          } else if (event === 'delivery:updated') {
            const del = payload as DeliveryItem;
            setDeliveries((prev) => prev.map((d) => (d.id === del.id ? del : d)));
          } else if (event === 'promo:updated') {
            setPromoAds(payload as PromoAd[]);
          } else if (event === 'wallet:updated') {
            const entry = payload as WalletEntry;
            setWalletEntries((prev) => (prev.some((w) => w.id === entry.id) ? prev : [entry, ...prev]));
          } else if (event === 'chat:room_created') {
            const room = payload as ChatRoom;
            setRooms((prev) => (prev.some((r) => r.id === room.id) ? prev : [...prev, room]));
          } else if (event === 'chat:room_updated') {
            const room = payload as ChatRoom;
            setRooms((prev) => prev.map((r) => (r.id === room.id ? room : r)));
          } else if (event === 'chat:message_created') {
            const msg = payload as ChatMessage;
            setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          } else if (event === 'chat:message_updated') {
            const msg = payload as ChatMessage;
            setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
          } else if (event === 'chat:read') {
            const { roomId, readerId } = payload as { roomId: string; readerId: string };
            setMessages((prev) =>
              prev.map((m) =>
                m.roomId === roomId && m.senderId !== readerId && !(m.readBy || []).includes(readerId)
                  ? { ...m, readBy: [...(m.readBy || []), readerId] }
                  : m
              )
            );
          } else if (event === 'notification:new') {
            const ntf = payload as NotificationItem;
            setNotifications((prev) => (prev.some((n) => n.id === ntf.id) ? prev : [ntf, ...prev]));
            if (!seenNotifIdsRef.current.has(ntf.id)) {
              seenNotifIdsRef.current.add(ntf.id);
              showOutsideAppNotification(ntf.title, ntf.body, ntf.id).catch(() => {});
            }
          } else if (event === 'live:updated') {
            setLiveSession(payload as LiveSession | null);
          } else if (event === 'live:comment') {
            const comment = payload as LiveSession['comments'][number];
            setLiveSession((prev) => {
              if (!prev) return prev;
              if (prev.comments.some((c) => c.id === comment.id)) return prev;
              return { ...prev, comments: [...prev.comments, comment] };
            });
          } else if (event === 'report:created') {
            const rep = payload as ReportItem;
            setReports((prev) => (prev.some((r) => r.id === rep.id) ? prev : [rep, ...prev]));
          } else if (event === 'account:deleted') {
            const { userId } = payload as { userId: string };
            if (userId === currentUser.id) {
              setCurrentUser(null);
              setAuthToken(null);
            }
          } else if (event === 'call:incoming') {
            setIncomingCall(payload as IncomingCallPayload);
          } else if (event === 'call:signal') {
            setIncomingSignal(payload as Record<string, unknown>);
          } else if (event === 'call:ended') {
            setActiveCall(null);
            setIncomingCall(null);
          } else if (event === 'call:error') {
            const err = payload as { message: string };
            setToastError(err.message);
            setActiveCall(null);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (!closedByCleanup) {
          reconnectTimer = setTimeout(connect, 2000);
        }
      };
    };

    connect();
    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [currentUser?.id, loadBootstrap]);

  const handleAuthenticated = async (user: UserAccount) => {
    try {
      sessionStorage.setItem(`zom_pic_unlocked_${user.id}`, '1');
    } catch {
      // Ignore storage error
    }
    setPictureLockedUser(null);
    setCurrentUser(user);
    setActiveTab(getDefaultTabForUser(user));
    await loadBootstrap();
  };

  const handleLogout = async () => {
    const uid = currentUser?.id || pictureLockedUser?.id;
    if (uid) {
      try {
        sessionStorage.removeItem(`zom_pic_unlocked_${uid}`);
      } catch {
        // Ignore storage error
      }
    }
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    await signOutFirebase().catch(() => {});
    setAuthToken(null);
    setPictureLockedUser(null);
    setCurrentUser(null);
  };

  const handleStartDirectChat = async (targetUserId: string) => {
    const res = await apiFetch<{ room: ChatRoom }>('/api/chats/direct', {
      method: 'POST',
      body: JSON.stringify({ targetUserId }),
    });
    setRooms((prev) => (prev.some((r) => r.id === res.room.id) ? prev : [...prev, res.room]));
    setActiveRoomId(res.room.id);
    setActiveTab('chat');
  };

  const handleStartCall = (params: {
    roomId: string;
    roomTitle: string;
    isGroupCall: boolean;
    kind: CallKind;
    targetUserId?: string;
    peerName?: string;
  }) => {
    if (!currentUser) return;
    if (params.isGroupCall && currentUser.role !== 'admin') {
      setToastError(
        tr(
          'Kwenye magroup ni Admin pekee ndiye anaweza kuanzisha simu au video call.',
          'Only Admin can initiate voice or video calls in group chats.'
        )
      );
      return;
    }
    const callId = `call_${Date.now()}`;
    setActiveCall({
      callId,
      roomId: params.roomId,
      roomTitle: params.roomTitle,
      isGroupCall: params.isGroupCall,
      kind: params.kind,
      isCaller: true,
      targetUserId: params.targetUserId,
      peerName: params.peerName || params.roomTitle,
    });
    wsRef.current?.send(
      JSON.stringify({
        event: 'call:start',
        payload: {
          callId,
          roomId: params.roomId,
          roomTitle: params.roomTitle,
          isGroupCall: params.isGroupCall,
          kind: params.kind,
          targetUserId: params.targetUserId,
        },
      })
    );
  };

  const unreadNotifs = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  // Rotating ZOM logo loader on boot
  if (booting) {
    return (
      <div className="min-h-screen bg-[#FAF8F4] dark:bg-[#09111E] flex flex-col items-center justify-center p-6 overflow-x-hidden">
        <div className="relative flex items-center justify-center">
          <div className="w-28 h-28 rounded-full border-4 border-sky-200 dark:border-sky-900 border-t-[#0891B2] animate-spin" />
          <img
            src={ZOM_LOGO_URL}
            alt="ZOM"
            referrerPolicy="no-referrer"
            className="w-20 h-20 rounded-full object-cover absolute border-2 border-[#072540] dark:border-sky-500 animate-[spin_3s_linear_infinite]"
          />
        </div>
        <div className="mt-6 text-center space-y-1">
          <p className="text-base font-extrabold text-[#072540] dark:text-white tracking-tight">
            Zanzibar Online Market
          </p>
          <p className="text-xs font-medium text-[#0891B2] dark:text-sky-400">
            {tr('Inapakia soko lako...', 'Loading your marketplace...')}
          </p>
        </div>
      </div>
    );
  }

  if (pictureLockedUser && !currentUser) {
    return (
      <>
        <InstallAppNotificationBanner />
        <PictureLockScreen
          user={pictureLockedUser}
          onUnlocked={handleAuthenticated}
          onLogout={handleLogout}
        />
      </>
    );
  }

  if (!currentUser) {
    return (
      <>
        <InstallAppNotificationBanner />
        <OnboardingAuth onAuthenticated={handleAuthenticated} />
      </>
    );
  }

  // Pending Merchants and pending Delivery Drivers wait for Admin confirmation
  if ((currentUser.role === 'merchant' || currentUser.role === 'driver') && currentUser.status !== 'active') {
    return (
      <>
        <InstallAppNotificationBanner />
        <PendingMerchantView
          user={currentUser}
          onRefreshStatus={loadBootstrap}
          onLogout={handleLogout}
        />
      </>
    );
  }

  const navItems: Array<{ id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }> =
    currentUser.role === 'admin'
      ? [
          { id: 'admin', label: tr('Utawala', 'Admin'), icon: ShieldCheck },
          { id: 'home', label: tr('Soko', 'Market'), icon: Home },
          { id: 'video', label: tr('Video', 'Videos'), icon: Film },
          { id: 'delivery', label: 'Delivery', icon: Bike },
          { id: 'chat', label: tr('Chating', 'Chat'), icon: MessageSquare },
          { id: 'orders', label: tr('Oda', 'Orders'), icon: Receipt },
          { id: 'live', label: 'Live', icon: Radio },
          { id: 'settings', label: tr('Mipangilio', 'Settings'), icon: Settings },
        ]
      : currentUser.role === 'merchant'
        ? [
            { id: 'home', label: tr('Soko', 'Home'), icon: Home },
            { id: 'video', label: tr('Video', 'Reels'), icon: Film },
            { id: 'orders', label: tr('My Oda', 'Orders'), icon: Receipt },
            { id: 'delivery', label: 'Delivery', icon: Bike },
            { id: 'chat', label: tr('Chating', 'Chat'), icon: MessageSquare },
            { id: 'account', label: tr('Duka Langu', 'Account'), icon: Store },
          ]
        : currentUser.role === 'driver'
          ? [
              { id: 'delivery', label: 'Delivery', icon: Bike },
              { id: 'home', label: tr('Soko', 'Market'), icon: Home },
              { id: 'chat', label: tr('Chating', 'Chat'), icon: MessageSquare },
              { id: 'live', label: 'Live', icon: Radio },
              { id: 'settings', label: tr('Mipangilio', 'Settings'), icon: Settings },
            ]
          : [
              { id: 'home', label: tr('Nyumbani', 'Home'), icon: Home },
              { id: 'video', label: tr('Video', 'Reels'), icon: Film },
              { id: 'delivery', label: 'Delivery', icon: Bike },
              { id: 'chat', label: tr('Chating', 'Chat'), icon: MessageSquare },
              { id: 'orders', label: tr('My Oda', 'My Orders'), icon: Receipt },
            ];

  const mobileBottomItems =
    currentUser.role === 'admin'
      ? navItems.slice(0, 5)
      : currentUser.role === 'merchant'
        ? [
            { id: 'home' as ActiveTab, label: tr('Soko', 'Home'), icon: Home },
            { id: 'video' as ActiveTab, label: tr('Video', 'Reels'), icon: Film },
            { id: 'orders' as ActiveTab, label: tr('Oda', 'Orders'), icon: Receipt },
            { id: 'delivery' as ActiveTab, label: 'Delivery', icon: Bike },
            { id: 'account' as ActiveTab, label: tr('Duka', 'Store'), icon: Store },
          ]
        : navItems.slice(0, 5);

  const isVideoTab = activeTab === 'video';

  return (
    <div className="min-h-screen bg-[#FAF8F4] dark:bg-[#09111E] text-slate-900 dark:text-slate-100 flex flex-col pb-16 md:pb-0 overflow-x-hidden transition-colors">
      <InstallAppNotificationBanner />
      <GlobalUploadProgressBanner />
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0B1628]/95 backdrop-blur-md border-b border-stone-200 dark:border-slate-800 px-3 sm:px-6 py-2">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 sm:gap-4 min-w-0">
          <button
            type="button"
            onClick={() => setActiveTab(getDefaultTabForUser(currentUser))}
            className="flex items-center gap-2 whitespace-nowrap min-w-0"
          >
            <img
              src={ZOM_LOGO_URL}
              alt="ZOM"
              referrerPolicy="no-referrer"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover border border-stone-200 dark:border-slate-700 shrink-0"
            />
            <span className="text-sm sm:text-base font-bold tracking-tight text-[#072540] dark:text-white truncate">
              Zanzibar Online Market
            </span>
          </button>

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center gap-4 text-sm font-medium text-slate-600 dark:text-slate-300">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                  activeTab === item.id
                    ? 'text-[#072540] dark:text-white font-bold border-[#0891B2] dark:border-sky-400'
                    : 'border-transparent hover:text-[#072540] dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Quick Actions */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleLang}
              title={tr('Badili Lugha (Swahili/English)', 'Switch Language')}
              className="h-9 px-2 rounded-xl border border-stone-200 dark:border-slate-700 text-[11px] font-bold text-[#072540] dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800 shrink-0"
            >
              {lang === 'sw' ? 'EN' : 'SW'}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? tr('Mwanga', 'Light Mode') : tr('Giza', 'Dark Mode')}
              className="w-9 h-9 rounded-xl border border-stone-200 dark:border-slate-700 text-slate-700 dark:text-amber-300 hover:bg-stone-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            {currentUser.role === 'merchant' && (
              <button
                type="button"
                onClick={() => setActiveTab('chat')}
                title={tr('Chating', 'Chat')}
                className={`md:hidden w-9 h-9 rounded-xl border flex items-center justify-center transition-colors ${
                  activeTab === 'chat'
                    ? 'border-[#0070F3] bg-sky-50 dark:bg-sky-950/60 text-[#0070F3]'
                    : 'border-stone-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                <MessageSquare className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('live')}
              title="ZOM Live"
              className={`lg:hidden w-9 h-9 rounded-xl border flex items-center justify-center transition-colors ${
                activeTab === 'live'
                  ? 'border-red-500 bg-red-50 dark:bg-red-950/50 text-red-600'
                  : 'border-stone-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Radio className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              title={tr('Taarifa & SMS', 'Notifications & SMS')}
              className={`relative w-9 h-9 rounded-xl border flex items-center justify-center transition-colors ${
                activeTab === 'notifications'
                  ? 'border-[#0070F3] bg-sky-50 dark:bg-sky-950/60 text-[#0070F3]'
                  : 'border-stone-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Bell className="w-4 h-4" />
              {unreadNotifs > 0 && (
                <span className="absolute -top-1 -right-1 px-1 min-w-[17px] h-[17px] rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center font-mono">
                  {unreadNotifs}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              title={tr('Mipangilio & Share', 'Settings & Share')}
              className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors ${
                activeTab === 'settings'
                  ? 'border-[#0070F3] bg-sky-50 dark:bg-sky-950/60 text-[#0070F3]'
                  : 'border-stone-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="px-2.5 sm:px-3 py-2 rounded-xl bg-[#072540] dark:bg-sky-600 text-white text-xs font-semibold hover:bg-[#0d3a64] dark:hover:bg-sky-500 inline-flex items-center gap-1 whitespace-nowrap shrink-0 min-h-[36px]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{tr('Toka', 'Log out')}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Live Banner Alert if Admin Live is Active */}
      {liveSession?.active && activeTab !== 'live' && (
        <div className="bg-red-600 text-white px-4 py-2 text-xs font-semibold">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <span className="truncate">
              {tr('LIVE SASA:', 'LIVE NOW:')} {liveSession.title} — {tr('Admin yuko hewani!', 'Admin is live!')}
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('live')}
              className="px-3 py-1 rounded-lg bg-white text-red-700 font-bold whitespace-nowrap shrink-0"
            >
              {tr('Jiunge Live', 'Watch Live')}
            </button>
          </div>
        </div>
      )}

      {toastError && (
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-3">
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3">
            <span>{toastError}</span>
            <button type="button" onClick={() => setToastError(null)} className="font-bold shrink-0">
              {tr('Funga', 'Close')}
            </button>
          </div>
        </div>
      )}

      {/* Main Content Canvas (Video tab renders full-bleed edge-to-edge for TikTok Reels feel) */}
      <main
        className={
          isVideoTab
            ? 'flex-1 w-full p-0 overflow-hidden'
            : 'flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-5 sm:py-6'
        }
      >
        {activeTab === 'home' && (
          <StorefrontHome
            currentUser={currentUser}
            products={products}
            merchants={merchants}
            promoAds={promoAds}
            followedMerchantIds={followedMerchantIds}
            selectedProductFromVideo={selectedProductFromVideo}
            onClearSelectedFromVideo={() => setSelectedProductFromVideo(null)}
            onOrderCreated={(ord) =>
              setOrders((prev) => (prev.some((o) => o.id === ord.id) ? prev : [ord, ...prev]))
            }
            onStartDirectChat={handleStartDirectChat}
            onStartDirectCall={(targetUserId, targetName, kind) =>
              handleStartCall({
                roomId: `dm_${currentUser.id}_${targetUserId}`,
                roomTitle: targetName,
                isGroupCall: false,
                kind,
                targetUserId,
                peerName: targetName,
              })
            }
            onGoToOrders={() => setActiveTab('orders')}
          />
        )}

        {activeTab === 'video' && (
          <VideoFeedView
            currentUser={currentUser}
            videos={videos}
            promoAds={promoAds}
            products={products}
            followedMerchantIds={followedMerchantIds}
            watchPreferences={watchPreferences}
            onVideoUpdated={(vid) =>
              setVideos((prev) => prev.map((v) => (v.id === vid.id ? vid : v)))
            }
            onFollowsUpdated={setFollowedMerchantIds}
            onBuyLinkedProduct={(prod) => {
              setSelectedProductFromVideo(prod);
              setActiveTab('home');
            }}
          />
        )}

        {activeTab === 'orders' && (
          <OrdersAndReceiptsView
            currentUser={currentUser}
            orders={orders}
            onOrderUpdated={(ord) =>
              setOrders((prev) => prev.map((o) => (o.id === ord.id ? ord : o)))
            }
            onStartDirectChat={handleStartDirectChat}
            onStartDirectCall={(targetUserId, targetName, kind) =>
              handleStartCall({
                roomId: `dm_${currentUser.id}_${targetUserId}`,
                roomTitle: targetName,
                isGroupCall: false,
                kind,
                targetUserId,
                peerName: targetName,
              })
            }
            onRequestDeliveryForOrder={(ord) => {
              setDeliveryPrefillOrder(ord);
              setActiveTab('delivery');
            }}
          />
        )}

        {activeTab === 'delivery' && (
          <DeliveryCenterView
            currentUser={currentUser}
            drivers={drivers}
            deliveries={deliveries}
            prefillOrder={deliveryPrefillOrder}
            onClearPrefillOrder={() => setDeliveryPrefillOrder(null)}
            onDeliveryCreated={(del) =>
              setDeliveries((prev) => (prev.some((d) => d.id === del.id) ? prev : [del, ...prev]))
            }
            onDeliveryUpdated={(del) =>
              setDeliveries((prev) => prev.map((d) => (d.id === del.id ? del : d)))
            }
            onStartDirectChat={handleStartDirectChat}
          />
        )}

        {activeTab === 'chat' && (
          <ChatHubView
            currentUser={currentUser}
            rooms={rooms}
            messages={messages}
            contacts={chatContacts}
            activeRoomId={activeRoomId}
            onSelectRoom={setActiveRoomId}
            onMessageCreated={(msg) =>
              setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
            }
            onMessageUpdated={(msg) =>
              setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)))
            }
            onRoomUpdated={(updatedRoom) =>
              setRooms((prev) => prev.map((r) => (r.id === updatedRoom.id ? updatedRoom : r)))
            }
            onRoomRead={(roomId) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.roomId === roomId &&
                  m.senderId !== currentUser.id &&
                  !(m.readBy || []).includes(currentUser.id)
                    ? { ...m, readBy: [...(m.readBy || []), currentUser.id] }
                    : m
                )
              );
            }}
            onStartDirectChat={handleStartDirectChat}
            onStartCall={(params) =>
              handleStartCall({
                ...params,
                peerName: params.roomTitle,
              })
            }
          />
        )}

        {activeTab === 'live' && (
          <LiveStreamView
            currentUser={currentUser}
            liveSession={liveSession}
            onLiveUpdated={setLiveSession}
            onLiveComment={(comment) =>
              setLiveSession((prev) => {
                if (!prev) return prev;
                if (prev.comments.some((c) => c.id === comment.id)) return prev;
                return { ...prev, comments: [...prev.comments, comment] };
              })
            }
          />
        )}

        {activeTab === 'notifications' && (
          <NotificationsSmsView
            notifications={notifications}
            onNotificationRead={(id) =>
              setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
            }
            onNotificationDeleted={(id) =>
              setNotifications((prev) => prev.filter((n) => n.id !== id))
            }
            onNavigateTarget={(tab) => {
              const validTabs: ActiveTab[] = [
                'home',
                'video',
                'orders',
                'delivery',
                'chat',
                'live',
                'notifications',
                'account',
                'settings',
                'admin',
              ];
              if (validTabs.includes(tab as ActiveTab)) {
                setActiveTab(tab as ActiveTab);
              }
            }}
          />
        )}

        {activeTab === 'account' && currentUser.role === 'merchant' && (
          <MerchantAccountView
            currentUser={currentUser}
            myProducts={products.filter((p) => p.ownerId === currentUser.id)}
            walletEntries={walletEntries}
            onUserUpdated={setCurrentUser}
            onProductCreated={(prod) =>
              setProducts((prev) => (prev.some((p) => p.id === prod.id) ? prev : [prod, ...prev]))
            }
            onProductUpdated={(prod) =>
              setProducts((prev) => prev.map((p) => (p.id === prod.id ? prod : p)))
            }
            onProductDeleted={(id) => setProducts((prev) => prev.filter((p) => p.id !== id))}
            onVideoCreated={(vid) =>
              setVideos((prev) => (prev.some((v) => v.id === vid.id) ? prev : [vid, ...prev]))
            }
            onOpenGeneralSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsAndShareView
            currentUser={currentUser}
            onUserUpdated={setCurrentUser}
          />
        )}

        {activeTab === 'admin' && currentUser.role === 'admin' && (
          <AdminDashboardView
            users={allUsers}
            merchants={merchants}
            drivers={drivers}
            products={products}
            videos={videos}
            deliveries={deliveries}
            promoAds={promoAds}
            walletEntries={walletEntries}
            reports={reports}
            onRefreshData={loadBootstrap}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0B1628]/95 backdrop-blur-md border-t border-stone-200 dark:border-slate-800 pb-safe">
        <div
          className="grid items-center h-14"
          style={{ gridTemplateColumns: `repeat(${mobileBottomItems.length}, minmax(0, 1fr))` }}
        >
          {mobileBottomItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center h-full min-h-[44px] transition-colors ${
                  active
                    ? 'text-[#0891B2] dark:text-sky-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-semibold mt-0.5 truncate max-w-full px-1">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* WebRTC Voice / Video Call Modal */}
      <CallModal
        activeCall={activeCall}
        incomingCall={incomingCall}
        wsRef={wsRef}
        incomingSignal={incomingSignal}
        onAcceptIncoming={() => {
          if (!incomingCall) return;
          setActiveCall({
            callId: incomingCall.callId,
            roomId: incomingCall.roomId,
            roomTitle: incomingCall.roomTitle,
            isGroupCall: incomingCall.isGroupCall,
            kind: incomingCall.kind,
            isCaller: false,
            targetUserId: incomingCall.callerId,
            peerName: incomingCall.callerName,
          });
          setIncomingCall(null);
        }}
        onRejectIncoming={() => {
          if (incomingCall) {
            wsRef.current?.send(
              JSON.stringify({
                event: 'call:end',
                payload: { callId: incomingCall.callId, targetUserId: incomingCall.callerId },
              })
            );
          }
          setIncomingCall(null);
        }}
        onCloseCall={() => setActiveCall(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ZomShell />
    </ErrorBoundary>
  );
}
