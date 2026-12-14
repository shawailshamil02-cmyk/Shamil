import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import type {
  CallKind,
  ChatMessage,
  ChatRoom,
  DeliveryItem,
  DriverPublic,
  LipaAccount,
  LiveSession,
  MediaType,
  MerchantPublic,
  NotificationItem,
  Order,
  Product,
  ProductVideo,
  PromoAd,
  ReportItem,
  SizeType,
  UserAccount,
  UserRole,
  VehicleType,
  WalletEntry,
} from './src/types';
import {
  PICTURE_PASSWORD_TILES,
  ZOM_GROUP_AVATAR_MERCHANTS,
  ZOM_GROUP_AVATAR_PUBLIC,
} from './src/types';

// --- Directories & Persistent Store ---
const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const UPLOADS_DIR = path.resolve(ROOT_DIR, 'uploads');
const STORE_PATH = path.resolve(DATA_DIR, 'zom-store.json');
const CODE_GS_PATH = path.resolve(ROOT_DIR, 'google-apps-script', 'Code.gs');
const DEFAULT_SPREADSHEET_ID = '1i33eJ5ft2IVd7N5vG_DDZff3LsLvjvuN0C7bth3Zf6A';
const DEFAULT_GOOGLE_SHEETS_EXEC_URL =
  'https://script.google.com/macros/s/AKfycby5eN0_mhWLW1nsNTTgOvgYak_rsCF3g8XM-az4JgextaeJ06fBFvgzNXFGtV4H877SzA/exec';
const ADMIN_STORE_ID = 'zom_admin_store';

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const ENV_SESSION_SECRET = process.env.SESSION_SECRET?.trim() || '';
const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || 'DIBSADMIN').trim();
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'shawailshamil02@gmail.com').trim().toLowerCase();
const VALID_TILE_IDS = new Set<string>(PICTURE_PASSWORD_TILES.map((t) => t.id));

interface StoredUser extends UserAccount {
  passwordHash: string;
  picturePasswordHash?: string;
}

interface FollowRelation {
  followerId: string;
  merchantId: string;
  createdAt: string;
}

interface StoreData {
  sessionSecret?: string;
  adminPasscodeHash: string | null;
  sheetsExecUrl?: string;
  sheetsSyncKey?: string;
  sheetsLastSyncedAt?: string;
  sheetsLastError?: string;
  users: StoredUser[];
  merchants: MerchantPublic[];
  products: Product[];
  videos: ProductVideo[];
  orders: Order[];
  deliveries: DeliveryItem[];
  promoAds: PromoAd[];
  walletEntries: WalletEntry[];
  follows: FollowRelation[];
  watchStats: Record<string, Record<string, number>>;
  rooms: ChatRoom[];
  messages: ChatMessage[];
  reports: ReportItem[];
  notifications: NotificationItem[];
  liveSession: LiveSession | null;
}

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getSessionSecret(): string {
  if (ENV_SESSION_SECRET) return ENV_SESSION_SECRET;
  if (store?.sessionSecret) return store.sessionSecret;
  return 'zom-fallback-init';
}

function signSessionToken(userId: string, role: UserRole): string {
  const ttlMs = role === 'admin' ? 1000 * 60 * 60 * 8 : 1000 * 60 * 60 * 24 * 30;
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, role, exp: Date.now() + ttlMs })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): { uid: string; role: UserRole } | null {
  try {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expected = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
    if (!safeCompareStrings(sig, expected)) return null;
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid: string;
      role: UserRole;
      exp: number;
    };
    if (!parsed.uid || !parsed.exp || parsed.exp < Date.now()) return null;
    return { uid: parsed.uid, role: parsed.role };
  } catch {
    return null;
  }
}

function sanitizeUser(u: StoredUser): UserAccount {
  const { passwordHash: _pw, picturePasswordHash: ppw, ...rest } = u;
  return {
    ...rest,
    hasPicturePassword: Boolean(ppw && ppw.length > 0),
  };
}

function sanitizeDriver(u: StoredUser): DriverPublic {
  return {
    id: u.id,
    fullName: u.fullName,
    phone: u.phone,
    location: u.location,
    vehicleType: u.vehicleType || 'bodaboda',
    plateNumber: u.plateNumber || 'ZNZ-000',
    avatarUrl: u.avatarUrl,
    status: u.status,
    nidaNumber: u.nidaNumber,
    createdAt: u.createdAt,
  };
}

function sanitizeProductForViewer(p: Product, viewer: UserAccount | null): Product {
  const merch = store?.merchants.find((m) => m.id === p.merchantId);
  const enriched: Product = {
    ...p,
    merchantLipaAccounts: p.merchantLipaAccounts || merch?.lipaAccounts,
    featuredByAdmin: Boolean(p.featuredByAdmin || merch?.featuredByAdmin),
  };
  if (viewer && (viewer.role === 'admin' || viewer.id === p.ownerId)) {
    return enriched;
  }
  const { profitTzs: _pt, profitPeriod: _pp, ...publicProduct } = enriched;
  return publicProduct;
}

function isMerchantVisible(merchantId: string, ownerId: string): boolean {
  const merch = store.merchants.find((m) => m.id === merchantId || m.ownerId === ownerId);
  const owner = store.users.find((u) => u.id === ownerId);
  if (owner?.role === 'admin') return true;
  if (owner && owner.status === 'blocked') return false;
  if (!merch) return owner?.status === 'active';
  return merch.status === 'approved' && !merch.billingLocked;
}

function createInitialSeedStore(): StoreData {
  const ts = nowIso();
  const adminUser: StoredUser = {
    id: 'admin_dibs',
    role: 'admin',
    username: ADMIN_USERNAME,
    fullName: 'ZOM Administrator',
    phone: '0612345678',
    email: ADMIN_EMAIL,
    location: 'Stone Town (Mji Mkongwe)',
    status: 'active',
    createdAt: ts,
    updatedAt: ts,
    passwordHash: '',
  };

  const rooms: ChatRoom[] = [
    {
      id: 'zom_public',
      type: 'public_zom',
      title: 'ZOM Group (Wote)',
      subtitle: 'Wateja, Wafanyabiashara, Madereva na Admin wa Zanzibar Online Market',
      avatarUrl: ZOM_GROUP_AVATAR_PUBLIC,
      participants: [],
      createdAt: ts,
    },
    {
      id: 'zom_merchants',
      type: 'merchants_only',
      title: 'Kundi la Wafanyabiashara ZOM',
      subtitle: 'Maongezi ya wafanyabiashara waliothibitishwa na Admin pekee',
      avatarUrl: ZOM_GROUP_AVATAR_MERCHANTS,
      participants: [],
      createdAt: ts,
    },
  ];

  return {
    sessionSecret: crypto.randomBytes(32).toString('hex'),
    adminPasscodeHash: null,
    sheetsExecUrl: process.env.GOOGLE_SHEETS_EXEC_URL?.trim() || DEFAULT_GOOGLE_SHEETS_EXEC_URL,
    sheetsSyncKey: process.env.GOOGLE_SHEETS_SYNC_KEY?.trim() || '',
    users: [adminUser],
    merchants: [],
    products: [],
    videos: [],
    orders: [],
    deliveries: [],
    promoAds: [],
    walletEntries: [],
    follows: [],
    watchStats: {},
    rooms,
    messages: [],
    reports: [],
    notifications: [],
    liveSession: null,
  };
}

function ensureAdminFollowForUser(data: StoreData, userId: string): void {
  if (!userId || userId === 'admin_dibs') return;
  if (!data.follows.some((f) => f.followerId === userId && f.merchantId === ADMIN_STORE_ID)) {
    data.follows.push({
      followerId: userId,
      merchantId: ADMIN_STORE_ID,
      createdAt: nowIso(),
    });
  }
}

function hydrateStore(parsed: Partial<StoreData>): StoreData {
  const seed = createInitialSeedStore();
  const usersList = Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : seed.users;
  if (!usersList.some((u) => u.id === 'admin_dibs' || u.role === 'admin')) {
    usersList.unshift(seed.users[0]);
  }

  const roomsList = Array.isArray(parsed.rooms) && parsed.rooms.length > 0 ? parsed.rooms : [...seed.rooms];
  for (const defRoom of seed.rooms) {
    if (!roomsList.some((r) => r.id === defRoom.id)) {
      roomsList.unshift(defRoom);
    }
  }

  const data: StoreData = {
    sessionSecret: parsed.sessionSecret || seed.sessionSecret,
    adminPasscodeHash: parsed.adminPasscodeHash ?? null,
    sheetsExecUrl: (parsed.sheetsExecUrl || '').trim() || seed.sheetsExecUrl,
    sheetsSyncKey: parsed.sheetsSyncKey ?? seed.sheetsSyncKey,
    sheetsLastSyncedAt: parsed.sheetsLastSyncedAt,
    sheetsLastError: parsed.sheetsLastError,
    users: usersList,
    merchants: Array.isArray(parsed.merchants) ? parsed.merchants : [],
    products: Array.isArray(parsed.products) ? parsed.products : [],
    videos: Array.isArray(parsed.videos) ? parsed.videos : [],
    orders: Array.isArray(parsed.orders) ? parsed.orders : [],
    deliveries: Array.isArray(parsed.deliveries) ? parsed.deliveries : [],
    promoAds: Array.isArray(parsed.promoAds)
      ? parsed.promoAds.filter((a) => a.kind === 'image' || a.kind === 'video')
      : [],
    walletEntries: Array.isArray(parsed.walletEntries) ? parsed.walletEntries : [],
    follows: Array.isArray(parsed.follows) ? parsed.follows : [],
    watchStats: parsed.watchStats && typeof parsed.watchStats === 'object' ? parsed.watchStats : {},
    rooms: roomsList,
    messages: Array.isArray(parsed.messages) ? parsed.messages : [],
    reports: Array.isArray(parsed.reports) ? parsed.reports : [],
    notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
    liveSession: parsed.liveSession ?? null,
  };

  for (const m of data.merchants) {
    if (!Array.isArray(m.lipaAccounts) || m.lipaAccounts.length === 0) {
      m.lipaAccounts = [
        {
          id: `lipa_${m.id}`,
          lipaNumber: m.lipaNumber,
          accountName: m.businessName,
          network: 'Mixx by Yas (Tigo Pesa)',
        },
      ];
    }
    if (m.billingLocked === undefined) m.billingLocked = false;
  }

  for (const v of data.videos) {
    if (!Array.isArray(v.likedBy)) v.likedBy = [];
    if (!Array.isArray(v.comments)) v.comments = [];
    if (!v.productCategory) {
      const p = data.products.find((prod) => prod.id === v.productId);
      v.productCategory = p?.category || 'Vinginevyo';
    }
  }

  for (const msg of data.messages) {
    if (!Array.isArray(msg.readBy)) {
      msg.readBy = [];
    }
  }

  for (const r of data.rooms) {
    if (r.type !== 'direct' && !r.avatarUrl) {
      r.avatarUrl =
        r.type === 'merchants_only' ? ZOM_GROUP_AVATAR_MERCHANTS : ZOM_GROUP_AVATAR_PUBLIC;
    }
  }

  for (const u of data.users) {
    if (u.role !== 'admin') {
      ensureAdminFollowForUser(data, u.id);
    }
  }

  return data;
}

function writeStoreToDisk(data: StoreData): void {
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

// --- Google Sheets Real-Time Sync Engine (<5s) ---
const recentlyDeletedIds = new Map<string, number>();
let sheetsPushTimer: ReturnType<typeof setTimeout> | null = null;
let sheetsSyncInFlight = false;
let sheetsDirtyPending = false;

function markDeletedIds(ids: string[]): void {
  const expiresAt = Date.now() + 30000;
  for (const id of ids) {
    if (id) recentlyDeletedIds.set(id, expiresAt);
  }
}

function isRecentlyDeleted(id: string): boolean {
  const exp = recentlyDeletedIds.get(id);
  if (!exp) return false;
  if (Date.now() > exp) {
    recentlyDeletedIds.delete(id);
    return false;
  }
  return true;
}

function isAllowedAppsScriptUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'script.google.com' ||
      host === 'script.googleusercontent.com' ||
      host.endsWith('.script.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

function getEffectiveSheetsConfig(): { execUrl: string; syncKey: string } {
  const execUrl = (store?.sheetsExecUrl || process.env.GOOGLE_SHEETS_EXEC_URL || '').trim();
  const syncKey = (store?.sheetsSyncKey || process.env.GOOGLE_SHEETS_SYNC_KEY || '').trim();
  return { execUrl, syncKey };
}

function buildSanitizedStoreForSheets(data: StoreData) {
  return {
    users: data.users.map((u) => {
      const { passwordHash: _pw, picturePasswordHash: _ppw, ...pub } = u;
      return pub;
    }),
    merchants: data.merchants,
    products: data.products,
    videos: data.videos,
    orders: data.orders,
    deliveries: data.deliveries,
    promoAds: data.promoAds,
    walletEntries: data.walletEntries,
    follows: data.follows,
    rooms: data.rooms,
    messages: data.messages,
    reports: data.reports,
    notifications: data.notifications,
    liveSession: data.liveSession,
    watchStats: data.watchStats,
  };
}

async function pushStoreToGoogleSheets(): Promise<{ ok: boolean; error?: string }> {
  const { execUrl, syncKey } = getEffectiveSheetsConfig();
  if (!execUrl || !isAllowedAppsScriptUrl(execUrl)) {
    return { ok: false, error: 'Google Apps Script URL haijawekwa.' };
  }
  if (sheetsSyncInFlight) {
    sheetsDirtyPending = true;
    return { ok: true };
  }
  sheetsSyncInFlight = true;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(execUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'pushAll',
        syncKey,
        store: buildSanitizedStoreForSheets(store),
      }),
      redirect: 'follow',
      signal: controller.signal,
    });
    clearTimeout(timer);
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; syncedAt?: string };
    if (!res.ok || json.ok === false) {
      const msg = json.error || `HTTP ${res.status}`;
      store.sheetsLastError = msg;
      writeStoreToDisk(store);
      return { ok: false, error: msg };
    }
    store.sheetsLastSyncedAt = json.syncedAt || nowIso();
    store.sheetsLastError = undefined;
    writeStoreToDisk(store);
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Imeshindwa kuwasiliana na Google Sheets.';
    store.sheetsLastError = msg;
    writeStoreToDisk(store);
    return { ok: false, error: msg };
  } finally {
    sheetsSyncInFlight = false;
    if (sheetsDirtyPending) {
      sheetsDirtyPending = false;
      scheduleGoogleSheetsPush();
    }
  }
}

function scheduleGoogleSheetsPush(): void {
  const { execUrl } = getEffectiveSheetsConfig();
  if (!execUrl || !isAllowedAppsScriptUrl(execUrl)) return;
  if (sheetsPushTimer) clearTimeout(sheetsPushTimer);
  sheetsPushTimer = setTimeout(() => {
    sheetsPushTimer = null;
    pushStoreToGoogleSheets().catch(() => {});
  }, 250);
}

async function mirrorMediaToGoogleDrive(filePath: string, fileName: string, mimeType: string, localUrl: string) {
  const { execUrl, syncKey } = getEffectiveSheetsConfig();
  if (!execUrl || !isAllowedAppsScriptUrl(execUrl)) return;
  try {
    const stat = fs.statSync(filePath);
    // Google Apps Script accepts POST bodies up to ~50MB, keep base64 mirror safe <= 18MB
    const base64Data = stat.size <= 18 * 1024 * 1024 ? fs.readFileSync(filePath).toString('base64') : '';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    await fetch(execUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'uploadMedia',
        syncKey,
        fileName,
        mimeType,
        fileSize: stat.size,
        localUrl,
        base64Data,
      }),
      redirect: 'follow',
      signal: controller.signal,
    });
    clearTimeout(timer);
  } catch {
    // Non-blocking background backup
  }
}

async function pullFromGoogleSheets(): Promise<{
  ok: boolean;
  changed?: boolean;
  remoteEmpty?: boolean;
  error?: string;
}> {
  const { execUrl, syncKey } = getEffectiveSheetsConfig();
  if (!execUrl || !isAllowedAppsScriptUrl(execUrl)) {
    return { ok: false, error: 'Google Apps Script URL haijawekwa.' };
  }
  if (sheetsSyncInFlight || sheetsPushTimer) {
    return { ok: true, changed: false };
  }
  sheetsSyncInFlight = true;
  try {
    const u = new URL(execUrl);
    u.searchParams.set('action', 'pullAll');
    if (syncKey) u.searchParams.set('syncKey', syncKey);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(u.toString(), { redirect: 'follow', signal: controller.signal });
    clearTimeout(timer);

    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      data?: Partial<StoreData>;
    };
    if (!res.ok || json.ok === false || !json.data) {
      return { ok: false, error: json.error || `HTTP ${res.status}` };
    }

    const remote = json.data;
    const remoteHasData =
      (Array.isArray(remote.users) && remote.users.length > 0) ||
      (Array.isArray(remote.products) && remote.products.length > 0) ||
      (Array.isArray(remote.rooms) && remote.rooms.length > 0);
    if (!remoteHasData) {
      return { ok: true, changed: false, remoteEmpty: true };
    }

    // Merge remote users while preserving local passwordHash & picturePasswordHash
    const localUserMap = new Map(store.users.map((u) => [u.id, u]));
    const filterNotDeleted = <T extends { id?: string }>(arr: T[] | undefined, fallback: T[]): T[] => {
      if (!Array.isArray(arr)) return fallback;
      return arr.filter((item) => !item.id || !isRecentlyDeleted(item.id));
    };

    if (Array.isArray(remote.users) && remote.users.length > 0) {
      const mergedUsers: StoredUser[] = remote.users
        .filter((ru) => ru.id && !isRecentlyDeleted(ru.id))
        .map((ru) => {
          const local = localUserMap.get(ru.id);
          return {
            ...ru,
            passwordHash: local?.passwordHash || '',
            picturePasswordHash: local?.picturePasswordHash,
          };
        });
      if (!mergedUsers.some((u) => u.id === 'admin_dibs')) {
        const localAdmin = localUserMap.get('admin_dibs');
        if (localAdmin) mergedUsers.unshift(localAdmin);
      }
      store.users = mergedUsers;
    }

    const prevSnap = JSON.stringify(buildSanitizedStoreForSheets(store));
    store.merchants = filterNotDeleted(remote.merchants, store.merchants);
    store.products = filterNotDeleted(remote.products, store.products);
    store.videos = filterNotDeleted(remote.videos, store.videos);
    store.orders = filterNotDeleted(remote.orders, store.orders);
    store.deliveries = filterNotDeleted(remote.deliveries, store.deliveries);
    store.promoAds = filterNotDeleted(remote.promoAds, store.promoAds).filter(
      (a) => a.kind === 'image' || a.kind === 'video'
    );
    store.walletEntries = filterNotDeleted(remote.walletEntries, store.walletEntries);
    if (Array.isArray(remote.follows)) {
      store.follows = remote.follows;
    }
    if (Array.isArray(remote.rooms) && remote.rooms.length > 0) {
      store.rooms = filterNotDeleted(remote.rooms, store.rooms).map((r) =>
        r.type !== 'direct' && !r.avatarUrl
          ? {
              ...r,
              avatarUrl:
                r.type === 'merchants_only'
                  ? ZOM_GROUP_AVATAR_MERCHANTS
                  : ZOM_GROUP_AVATAR_PUBLIC,
            }
          : r
      );
    }
    store.messages = filterNotDeleted(remote.messages, store.messages);
    store.reports = filterNotDeleted(remote.reports, store.reports);
    store.notifications = filterNotDeleted(remote.notifications, store.notifications);
    if (remote.liveSession !== undefined) {
      store.liveSession = remote.liveSession;
    }
    if (remote.watchStats && typeof remote.watchStats === 'object') {
      store.watchStats = remote.watchStats;
    }

    const nextSnap = JSON.stringify(buildSanitizedStoreForSheets(store));
    store.sheetsLastSyncedAt = nowIso();
    store.sheetsLastError = undefined;
    writeStoreToDisk(store);

    if (prevSnap !== nextSnap) {
      broadcastAll('store:refresh', { reason: 'sheets_sync' });
      return { ok: true, changed: true };
    }
    return { ok: true, changed: false };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Hitilafu ya kuvuta data kutoka Google Sheets.';
    store.sheetsLastError = msg;
    return { ok: false, error: msg };
  } finally {
    sheetsSyncInFlight = false;
  }
}

function loadStore(): StoreData {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      if (parsed && Array.isArray(parsed.users)) {
        const hydrated = hydrateStore(parsed);
        writeStoreToDisk(hydrated);
        return hydrated;
      }
    }
  } catch (err) {
    console.error('Failed to read store file, re-initializing:', err);
  }
  const initial = createInitialSeedStore();
  writeStoreToDisk(initial);
  return initial;
}

function saveStore(data: StoreData): void {
  writeStoreToDisk(data);
  scheduleGoogleSheetsPush();
}

let store: StoreData = loadStore();

// --- WebSocket Connection Registry ---
interface ConnectedClient {
  ws: WebSocket;
  userId: string;
  role: UserRole;
}

const clients = new Set<ConnectedClient>();

function broadcastAll(event: string, payload: unknown, filterFn?: (client: ConnectedClient) => boolean) {
  const packet = JSON.stringify({ event, payload });
  for (const c of clients) {
    if (c.ws.readyState === WebSocket.OPEN && (!filterFn || filterFn(c))) {
      c.ws.send(packet);
    }
  }
}

function pushNotification(
  userId: string,
  channel: 'notification' | 'sms',
  title: string,
  body: string,
  targetTab?: string,
  targetId?: string
): NotificationItem {
  const item: NotificationItem = {
    id: makeId('ntf'),
    userId,
    channel,
    title: title.slice(0, 120),
    body: body.slice(0, 500),
    read: false,
    targetTab,
    targetId,
    createdAt: nowIso(),
  };
  store.notifications.unshift(item);
  if (store.notifications.length > 800) {
    store.notifications = store.notifications.slice(0, 800);
  }
  saveStore(store);
  broadcastAll('notification:new', item, (c) => c.userId === userId);
  return item;
}

function getAuthUserFromRequest(req: Request): StoredUser | null {
  let token: string | null = null;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else if (req.headers.cookie) {
    const cookies = req.headers.cookie.split(';').map((c) => c.trim());
    const found = cookies.find((c) => c.startsWith('zom_session='));
    if (found) {
      token = decodeURIComponent(found.slice('zom_session='.length));
    }
  }
  if (!token) return null;
  const decoded = verifySessionToken(token);
  if (!decoded) return null;
  const user = store.users.find((u) => u.id === decoded.uid);
  return user || null;
}

function setSessionCookie(req: Request, res: Response, token: string) {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  const isHttps = req.secure || proto.includes('https');
  const maxAge = 60 * 60 * 24 * 30; // 30 days auto-login persistence for Customer/Merchant/Driver
  if (isHttps) {
    res.setHeader(
      'Set-Cookie',
      `zom_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAge}`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `zom_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`
    );
  }
}

function clearSessionCookie(req: Request, res: Response) {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  const isHttps = req.secure || proto.includes('https');
  if (isHttps) {
    res.setHeader(
      'Set-Cookie',
      'zom_session=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0'
    );
  } else {
    res.setHeader('Set-Cookie', 'zom_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  }
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !req.headers.authorization) {
    const xrw = req.headers['x-requested-with'];
    const origin = req.headers.origin;
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    if (!xrw && origin && host && !origin.includes(String(host))) {
      return res.status(403).json({ error: 'Uthibitisho wa usalama umeshindikana.' });
    }
  }
  const user = getAuthUserFromRequest(req);
  if (!user) {
    return res.status(401).json({ error: 'Tafadhali ingia kwanza kwenye akaunti yako.' });
  }
  if (user.status === 'blocked') {
    return res.status(403).json({ error: 'Akaunti yako imefungiwa (Blocked) na Admin.' });
  }
  (req as Request & { currentUser: StoredUser }).currentUser = user;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    if (user.role !== 'admin') {
      return res.status(403).json({ error: 'Sehemu hii ni kwa Admin pekee.' });
    }
    next();
  });
}

function isSafeMediaUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/uploads/') || url.startsWith('/src/assets/') || url.startsWith('/assets/')) return true;
  if (url === 'reel://showcase') return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isValidExternalHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeLipaAccounts(raw: unknown, fallbackNumber?: string, fallbackName?: string): LipaAccount[] {
  const list: LipaAccount[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (item && typeof item === 'object') {
        const rec = item as Partial<LipaAccount>;
        const num = String(rec.lipaNumber || '').trim().slice(0, 40);
        const name = String(rec.accountName || fallbackName || '').trim().slice(0, 80);
        const net = String(rec.network || 'Mixx by Yas (Tigo Pesa)').trim().slice(0, 60);
        if (num) {
          list.push({
            id: rec.id && /^[a-zA-Z0-9_-]+$/.test(rec.id) ? rec.id : makeId('lipa'),
            lipaNumber: num,
            accountName: name || 'Akaunti ya Biashara',
            network: net || 'Mixx by Yas (Tigo Pesa)',
          });
        }
      }
    }
  }
  if (list.length === 0 && fallbackNumber && fallbackNumber.trim()) {
    list.push({
      id: makeId('lipa'),
      lipaNumber: fallbackNumber.trim().slice(0, 40),
      accountName: (fallbackName || 'Akaunti ya Biashara').trim().slice(0, 80),
      network: 'Mixx by Yas (Tigo Pesa)',
    });
  }
  return list;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));
  app.use('/uploads', express.static(UPLOADS_DIR));

  // --- Auth Endpoints ---

  app.get('/api/auth/me', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    const user = getAuthUserFromRequest(req);
    if (!user) {
      return res.json({ user: null });
    }
    // Admin never auto-logs in from a stale cookie; Admin requires manual session login
    if (user.role === 'admin' && !req.headers.authorization) {
      clearSessionCookie(req, res);
      return res.json({ user: null });
    }
    if (user.status === 'blocked') {
      return res.json({ user: null });
    }
    // Refresh sliding 30-day session cookie for persistent auto-login across phone reboots
    if (user.role !== 'admin') {
      const freshToken = signSessionToken(user.id, user.role);
      setSessionCookie(req, res, freshToken);
    }
    const includeBootstrap = req.query.bootstrap === '1';
    return res.json({
      user: sanitizeUser(user),
      bootstrap: includeBootstrap ? buildBootstrapPayload(user) : undefined,
    });
  });

  app.get('/api/auth/admin-status', (_req, res) => {
    const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    const claimed = envConfigured || Boolean(store.adminPasscodeHash);
    const adminUser = store.users.find((u) => u.role === 'admin');
    return res.json({
      claimed,
      envConfigured,
      hasPicturePassword: Boolean(adminUser?.picturePasswordHash),
    });
  });

  // Check whether an account has enabled Picture Password inside their account settings
  app.get('/api/auth/login-methods', (req, res) => {
    const identifier = String(req.query.identifier || '').trim();
    if (!identifier) {
      return res.json({ hasPicturePassword: false });
    }
    const clean = identifier.toLowerCase();
    const user = store.users.find(
      (u) =>
        u.role !== 'admin' &&
        (u.username.toLowerCase() === clean ||
          (u.email && u.email.toLowerCase() === clean) ||
          u.phone === identifier)
    );
    return res.json({
      hasPicturePassword: Boolean(user?.picturePasswordHash),
    });
  });

  app.post('/api/auth/admin-claim', (req, res) => {
    const envPass = process.env.ADMIN_PASSCODE?.trim();
    if (envPass || store.adminPasscodeHash) {
      return res.status(409).json({ error: 'Nenosiri la Admin limeshawekwa tayari.' });
    }
    const { username, email, passcode } = req.body as {
      username?: string;
      email?: string;
      passcode?: string;
    };
    if (!username || !email || !passcode) {
      return res.status(400).json({ error: 'Jaza Username, Email na Nenosiri la Admin.' });
    }
    if (username.trim().toUpperCase() !== ADMIN_USERNAME.toUpperCase() || email.trim().toLowerCase() !== ADMIN_EMAIL) {
      return res.status(403).json({ error: 'Username au Email ya Admin si sahihi.' });
    }
    if (passcode.trim().length < 6) {
      return res.status(400).json({ error: 'Nenosiri lazima liwe na angalau herufi/tarakimu 6.' });
    }
    store.adminPasscodeHash = hashPassword(passcode.trim());
    saveStore(store);

    const adminUser = store.users.find((u) => u.role === 'admin')!;
    const token = signSessionToken(adminUser.id, 'admin');
    // Admin does NOT get persistent cookie across app closes
    clearSessionCookie(req, res);
    return res.json({ user: sanitizeUser(adminUser), token });
  });

  app.post('/api/auth/admin-login', (req, res) => {
    const { username, email, passcode } = req.body as {
      username?: string;
      email?: string;
      passcode?: string;
    };
    if (!username || !email || !passcode) {
      return res.status(400).json({ error: 'Tafadhali jaza Username, Email na Nenosiri.' });
    }
    if (username.trim().toUpperCase() !== ADMIN_USERNAME.toUpperCase() || email.trim().toLowerCase() !== ADMIN_EMAIL) {
      return res.status(401).json({ error: 'Taarifa za Admin (Username au Email) si sahihi.' });
    }
    const envPass = process.env.ADMIN_PASSCODE?.trim();
    if (envPass) {
      if (!safeCompareStrings(passcode.trim(), envPass)) {
        return res.status(401).json({ error: 'Nenosiri la Admin si sahihi.' });
      }
    } else if (store.adminPasscodeHash) {
      if (!verifyPassword(passcode.trim(), store.adminPasscodeHash)) {
        return res.status(401).json({ error: 'Nenosiri la Admin si sahihi.' });
      }
    } else {
      return res.status(409).json({
        error: 'Weka nenosiri la Admin kwa mara ya kwanza ili kulihifadhi kwa usalama.',
        needsClaim: true,
      });
    }

    const adminUser = store.users.find((u) => u.role === 'admin')!;
    const token = signSessionToken(adminUser.id, 'admin');
    // Admin does NOT set persistent cookie; token lives only in memory for this session
    clearSessionCookie(req, res);
    return res.json({ user: sanitizeUser(adminUser), token });
  });

  app.post('/api/auth/google-bridge', (req, res) => {
    const { email, displayName, uid, location, phone } = req.body as {
      email?: string;
      displayName?: string;
      uid?: string;
      location?: string;
      phone?: string;
    };
    if (!email || !uid) {
      return res.status(400).json({ error: 'Taarifa za Google hazijakamilika.' });
    }
    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail === ADMIN_EMAIL) {
      const adminUser = store.users.find((u) => u.role === 'admin')!;
      const token = signSessionToken(adminUser.id, 'admin');
      clearSessionCookie(req, res);
      return res.json({ user: sanitizeUser(adminUser), token });
    }

    let existing = store.users.find((u) => u.email?.toLowerCase() === cleanEmail);
    if (!existing) {
      const ts = nowIso();
      const usernameBase = cleanEmail.split('@')[0].replace(/[^a-zA-Z0-9_-]/g, '') || 'mteja';
      existing = {
        id: makeId('usr'),
        role: 'customer',
        username: `${usernameBase}_${crypto.randomBytes(2).toString('hex')}`,
        fullName: (displayName || usernameBase).slice(0, 100),
        phone: (phone || '0777000000').slice(0, 20),
        email: cleanEmail,
        location: (location || 'Stone Town (Mji Mkongwe)').slice(0, 100),
        status: 'active',
        createdAt: ts,
        updatedAt: ts,
        passwordHash: '',
      };
      store.users.push(existing);
      ensureAdminFollowForUser(store, existing.id);
      saveStore(store);
      pushNotification(
        existing.id,
        'notification',
        'Karibu Zanzibar Online Market!',
        'Akaunti yako ya ZOM imeunganishwa na Google kikamilifu.',
        'home'
      );
    }
    if (existing.status === 'blocked') {
      return res.status(403).json({ error: 'Akaunti yako imefungiwa na Admin.' });
    }
    const token = signSessionToken(existing.id, existing.role);
    setSessionCookie(req, res, token);
    return res.json({ user: sanitizeUser(existing), token });
  });

  app.post('/api/auth/register-customer', (req, res) => {
    const { fullName, phone, username, password, location } = req.body as Record<string, string>;
    if (!fullName || !phone || !username || !password || !location) {
      return res.status(400).json({ error: 'Tafadhali jaza sehemu zote za usajili wa mteja.' });
    }
    const cleanUsername = username.trim().toLowerCase();
    if (cleanUsername.length < 3 || cleanUsername.length > 40) {
      return res.status(400).json({ error: 'Username iwe na herufi 3 hadi 40.' });
    }
    if (password.length < 4) {
      return res.status(400).json({ error: 'Nenosiri liwe na angalau herufi 4.' });
    }
    if (store.users.some((u) => u.username.toLowerCase() === cleanUsername)) {
      return res.status(409).json({ error: 'Username hii tayari imeshasajiliwa. Chagua nyingine.' });
    }
    const ts = nowIso();
    const user: StoredUser = {
      id: makeId('usr'),
      role: 'customer',
      username: cleanUsername,
      fullName: fullName.trim().slice(0, 100),
      phone: phone.trim().slice(0, 20),
      location: location.trim().slice(0, 100),
      status: 'active',
      createdAt: ts,
      updatedAt: ts,
      passwordHash: hashPassword(password),
    };
    store.users.push(user);
    ensureAdminFollowForUser(store, user.id);
    saveStore(store);

    pushNotification(
      user.id,
      'sms',
      'Karibu ZOM!',
      `Habari ${user.fullName}, umesajiliwa Zanzibar Online Market kwa jina la ${user.username}.`,
      'home'
    );

    const token = signSessionToken(user.id, user.role);
    setSessionCookie(req, res, token);
    return res.status(201).json({ user: sanitizeUser(user), token });
  });

  // Merchant registration (NO business license required; supports multiple Lipa Namba + networks)
  app.post('/api/auth/register-merchant', (req, res) => {
    const {
      fullName,
      businessName,
      email,
      tinOrZNumber,
      nidaNumber,
      location,
      businessType,
      lipaNumber,
      lipaAccounts,
      phone,
      password,
    } = req.body as {
      fullName?: string;
      businessName?: string;
      email?: string;
      tinOrZNumber?: string;
      nidaNumber?: string;
      location?: string;
      businessType?: string;
      lipaNumber?: string;
      lipaAccounts?: LipaAccount[];
      phone?: string;
      password?: string;
    };

    const normalizedLipas = normalizeLipaAccounts(lipaAccounts, lipaNumber, businessName);

    if (
      !fullName ||
      !businessName ||
      !email ||
      !tinOrZNumber ||
      !nidaNumber ||
      !location ||
      !businessType ||
      normalizedLipas.length === 0 ||
      !phone ||
      !password
    ) {
      return res.status(400).json({ error: 'Jaza taarifa zote zinazohitajika pamoja na angalau Lipa Namba moja.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername =
      cleanEmail.split('@')[0].replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 30) +
      '_' +
      crypto.randomBytes(2).toString('hex');

    if (store.users.some((u) => u.email?.toLowerCase() === cleanEmail)) {
      return res.status(409).json({ error: 'Barua pepe hii tayari imeshasajiliwa.' });
    }

    const ts = nowIso();
    const userId = makeId('usr');
    const merchantId = makeId('merch');
    const primaryLipa = normalizedLipas[0].lipaNumber;

    const user: StoredUser = {
      id: userId,
      role: 'merchant',
      username: cleanUsername,
      fullName: fullName.trim().slice(0, 100),
      phone: phone.trim().slice(0, 20),
      email: cleanEmail,
      location: location.trim().slice(0, 100),
      status: 'pending',
      merchantId,
      businessName: businessName.trim().slice(0, 120),
      tinOrZNumber: tinOrZNumber.trim().slice(0, 60),
      nidaNumber: nidaNumber.trim().slice(0, 40),
      businessType: businessType.trim().slice(0, 80),
      lipaNumber: primaryLipa,
      lipaAccounts: normalizedLipas,
      featuredByAdmin: false,
      billingLocked: false,
      createdAt: ts,
      updatedAt: ts,
      passwordHash: hashPassword(password),
    };

    const merchant: MerchantPublic = {
      id: merchantId,
      ownerId: userId,
      fullName: user.fullName,
      businessName: user.businessName!,
      businessType: user.businessType!,
      location: user.location,
      lipaNumber: primaryLipa,
      lipaAccounts: normalizedLipas,
      phone: user.phone,
      email: user.email,
      tinOrZNumber: user.tinOrZNumber,
      nidaNumber: user.nidaNumber,
      featuredByAdmin: false,
      billingLocked: false,
      status: 'pending',
      createdAt: ts,
      updatedAt: ts,
    };

    store.users.push(user);
    store.merchants.push(merchant);
    ensureAdminFollowForUser(store, user.id);
    saveStore(store);

    const adminUser = store.users.find((u) => u.role === 'admin');
    if (adminUser) {
      pushNotification(
        adminUser.id,
        'notification',
        'Ombi Jipya la Mfanyabiashara',
        `${merchant.businessName} (${merchant.fullName}) anasubiri uthibitisho wa TIN/Z-No na NIDA ndani ya dakika 2-5.`,
        'admin'
      );
      broadcastAll('merchant:new_pending', merchant, (c) => c.role === 'admin');
    }

    pushNotification(
      userId,
      'sms',
      'Usajili Umepokelewa',
      `Asante ${user.fullName}. Taarifa za ${merchant.businessName} zinahakikiwa na Admin ndani ya dakika 2 hadi 5.`,
      'account'
    );

    const token = signSessionToken(user.id, user.role);
    setSessionCookie(req, res, token);
    return res.status(201).json({ user: sanitizeUser(user), merchant, token });
  });

  // Delivery Driver registration
  app.post('/api/auth/register-driver', (req, res) => {
    const { fullName, phone, nidaNumber, vehicleType, plateNumber, location, password, avatarUrl } = req.body as {
      fullName?: string;
      phone?: string;
      nidaNumber?: string;
      vehicleType?: VehicleType;
      plateNumber?: string;
      location?: string;
      password?: string;
      avatarUrl?: string;
    };

    if (!fullName || !phone || !nidaNumber || !vehicleType || !plateNumber || !location || !password) {
      return res.status(400).json({ error: 'Jaza taarifa zote za usajili wa dereva wa delivery.' });
    }
    if (!['bodaboda', 'bajaji', 'guta'].includes(vehicleType)) {
      return res.status(400).json({ error: 'Chagua aina halali ya chombo: Bodaboda, Bajaji au Guta.' });
    }
    const cleanPhone = phone.trim().slice(0, 20);
    if (store.users.some((u) => u.phone === cleanPhone)) {
      return res.status(409).json({ error: 'Namba hii ya simu tayari imeshasajiliwa.' });
    }
    const ts = nowIso();
    const user: StoredUser = {
      id: makeId('usr_drv'),
      role: 'driver',
      username: `drv_${cleanPhone.replace(/[^0-9]/g, '')}_${crypto.randomBytes(2).toString('hex')}`,
      fullName: fullName.trim().slice(0, 100),
      phone: cleanPhone,
      nidaNumber: nidaNumber.trim().slice(0, 40),
      vehicleType,
      plateNumber: plateNumber.trim().toUpperCase().slice(0, 30),
      location: location.trim().slice(0, 100),
      avatarUrl: avatarUrl && isSafeMediaUrl(avatarUrl) ? avatarUrl : undefined,
      status: 'pending',
      createdAt: ts,
      updatedAt: ts,
      passwordHash: hashPassword(password),
    };
    store.users.push(user);
    ensureAdminFollowForUser(store, user.id);
    saveStore(store);

    const adminUser = store.users.find((u) => u.role === 'admin');
    if (adminUser) {
      pushNotification(
        adminUser.id,
        'notification',
        'Ombi Jipya la Dereva wa Delivery',
        `${user.fullName} (${vehicleType.toUpperCase()} - ${user.plateNumber}) anasubiri uthibitisho wako.`,
        'admin'
      );
      broadcastAll('driver:new_pending', sanitizeDriver(user), (c) => c.role === 'admin');
    }

    pushNotification(
      user.id,
      'sms',
      'Usajili wa Dereva Umepokelewa',
      `Asante ${user.fullName}. Ombi lako la udereva (${vehicleType}) linahakikiwa na Admin ndani ya dakika 2-5.`,
      'delivery'
    );

    const token = signSessionToken(user.id, user.role);
    setSessionCookie(req, res, token);
    return res.status(201).json({ user: sanitizeUser(user), token });
  });

  app.post('/api/auth/login', (req, res) => {
    const { identifier, password } = req.body as { identifier?: string; password?: string };
    if (!identifier || !password) {
      return res.status(400).json({ error: 'Ingiza Username/Email/Namba ya Simu na Nenosiri.' });
    }
    const clean = identifier.trim().toLowerCase();
    const user = store.users.find(
      (u) =>
        u.role !== 'admin' &&
        (u.username.toLowerCase() === clean ||
          (u.email && u.email.toLowerCase() === clean) ||
          u.phone === identifier.trim())
    );
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: 'Jina la kuingia au nenosiri si sahihi.' });
    }
    if (user.status === 'blocked') {
      return res.status(403).json({ error: 'Akaunti yako imefungiwa na Admin wa ZOM.' });
    }
    const token = signSessionToken(user.id, user.role);
    setSessionCookie(req, res, token);
    return res.json({ user: sanitizeUser(user), token });
  });

  // Picture Password setup & login (works for Customer, Merchant, Driver, and Admin)
  app.post('/api/auth/picture-password/set', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const { sequence } = req.body as { sequence?: string[] };
    if (!Array.isArray(sequence) || sequence.length < 3 || sequence.length > 6) {
      return res.status(400).json({ error: 'Chagua picha 3 hadi 6 kwa mpangilio wa nenosiri.' });
    }
    if (sequence.some((id) => typeof id !== 'string' || !VALID_TILE_IDS.has(id))) {
      return res.status(400).json({ error: 'Alama za picha si sahihi.' });
    }
    user.picturePasswordHash = hashPassword(sequence.join('>'));
    user.updatedAt = nowIso();
    saveStore(store);
    return res.json({ user: sanitizeUser(user) });
  });

  app.post('/api/auth/picture-password/login', (req, res) => {
    const { identifier, email, sequence, adminMode } = req.body as {
      identifier?: string;
      email?: string;
      sequence?: string[];
      adminMode?: boolean;
    };
    if (!identifier || !Array.isArray(sequence) || sequence.length < 3) {
      return res.status(400).json({ error: 'Ingiza jina/namba na mpangilio wa picha zako.' });
    }
    const clean = identifier.trim().toLowerCase();
    const user = store.users.find(
      (u) =>
        u.username.toLowerCase() === clean ||
        (u.email && u.email.toLowerCase() === clean) ||
        u.phone === identifier.trim()
    );
    if (!user || !user.picturePasswordHash) {
      return res.status(401).json({ error: 'Akaunti hii haijaweka Picture Password au haipatikani.' });
    }
    if (user.role === 'admin') {
      if (
        !adminMode ||
        identifier.trim().toUpperCase() !== ADMIN_USERNAME.toUpperCase() ||
        !email ||
        email.trim().toLowerCase() !== ADMIN_EMAIL
      ) {
        return res.status(403).json({ error: 'Taarifa za Admin (ID na Email) lazima ziwe sahihi.' });
      }
    }
    if (!verifyPassword(sequence.join('>'), user.picturePasswordHash)) {
      return res.status(401).json({ error: 'Mpangilio wa picha za siri si sahihi.' });
    }
    if (user.status === 'blocked') {
      return res.status(403).json({ error: 'Akaunti yako imefungiwa na Admin wa ZOM.' });
    }
    const token = signSessionToken(user.id, user.role);
    if (user.role === 'admin') {
      clearSessionCookie(req, res);
    } else {
      setSessionCookie(req, res, token);
    }
    return res.json({ user: sanitizeUser(user), token });
  });

  app.post('/api/auth/picture-password/unlock', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const { sequence } = req.body as { sequence?: string[] };
    if (!Array.isArray(sequence) || sequence.length < 3) {
      return res.status(400).json({ error: 'Chagua picha 3 hadi 6 za kufungua akaunti.' });
    }
    if (!user.picturePasswordHash) {
      return res.json({ user: sanitizeUser(user) });
    }
    if (!verifyPassword(sequence.join('>'), user.picturePasswordHash)) {
      return res.status(401).json({ error: 'Mpangilio wa picha za siri si sahihi.' });
    }
    if (user.role !== 'admin') {
      const freshToken = signSessionToken(user.id, user.role);
      setSessionCookie(req, res, freshToken);
    }
    return res.json({ user: sanitizeUser(user) });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // --- File Upload Endpoints (Accepts any photo/video size including multi-GB via chunked streaming) ---
  const uploadExtMap: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/heic': 'heic',
    'image/heif': 'heif',
    'image/avif': 'avif',
    'image/bmp': 'bmp',
    'image/tiff': 'tiff',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'audio/webm': 'webm',
    'audio/ogg': 'ogg',
    'audio/mp4': 'm4a',
    'audio/mpeg': 'mp3',
  };
  const activeChunkUploads = new Map<string, { fileName: string; totalChunks: number; received: number }>();

  app.post('/api/upload', requireAuth, (req, res) => {
    const { mimeType, base64Data } = req.body as { mimeType?: string; base64Data?: string };
    if (!mimeType || !base64Data) {
      return res.status(400).json({ error: 'Faili halijatumwa vizuri.' });
    }
    const cleanMime = mimeType.split(';')[0].trim().toLowerCase();
    const ext =
      uploadExtMap[cleanMime] ||
      (cleanMime.startsWith('image/') ? 'jpg' : cleanMime.startsWith('video/') ? 'mp4' : null);
    if (!ext) {
      return res.status(400).json({ error: 'Aina hii ya faili hairuhusiwi.' });
    }
    const rawBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(rawBase64, 'base64');
    const safeFileName = `${crypto.randomUUID()}.${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, safeFileName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      return res.status(400).json({ error: 'Njia ya faili si sahihi.' });
    }
    fs.writeFileSync(targetPath, buffer);
    const publicUrl = `/uploads/${safeFileName}`;
    mirrorMediaToGoogleDrive(targetPath, safeFileName, cleanMime, publicUrl).catch(() => {});
    return res.status(201).json({ url: publicUrl });
  });

  app.post(
    '/api/upload-chunk',
    requireAuth,
    express.raw({ type: 'application/octet-stream', limit: '16mb' }),
    (req, res) => {
      const uploadId = String(req.headers['x-upload-id'] || '').trim();
      const chunkIndex = Number(req.headers['x-chunk-index']);
      const totalChunks = Number(req.headers['x-total-chunks']);
      const mimeType = String(req.headers['x-file-type'] || 'application/octet-stream').split(';')[0].trim().toLowerCase();

      if (!uploadId || !/^[a-zA-Z0-9_-]{4,64}$/.test(uploadId) || !Number.isInteger(chunkIndex) || !Number.isInteger(totalChunks) || totalChunks < 1) {
        return res.status(400).json({ error: 'Taarifa za upakiaji wa faili kubwa si sahihi.' });
      }
      const ext =
        uploadExtMap[mimeType] ||
        (mimeType.startsWith('image/') ? 'jpg' : mimeType.startsWith('video/') ? 'mp4' : null);
      if (!ext) {
        return res.status(400).json({ error: 'Aina hii ya faili hairuhusiwi.' });
      }

      let meta = activeChunkUploads.get(uploadId);
      if (!meta) {
        meta = { fileName: `${crypto.randomUUID()}.${ext}`, totalChunks, received: 0 };
        activeChunkUploads.set(uploadId, meta);
      }

      const targetPath = path.resolve(UPLOADS_DIR, meta.fileName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        return res.status(400).json({ error: 'Njia ya faili si sahihi.' });
      }

      const chunkBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');
      if (chunkIndex === 0) {
        fs.writeFileSync(targetPath, chunkBuf);
      } else {
        fs.appendFileSync(targetPath, chunkBuf);
      }
      meta.received += 1;

      if (meta.received >= meta.totalChunks || chunkIndex === meta.totalChunks - 1) {
        const finalName = meta.fileName;
        activeChunkUploads.delete(uploadId);
        const publicUrl = `/uploads/${finalName}`;
        mirrorMediaToGoogleDrive(targetPath, finalName, mimeType, publicUrl).catch(() => {});
        return res.status(201).json({ done: true, url: publicUrl });
      }
      return res.json({ done: false, received: meta.received });
    }
  );

  function buildBootstrapPayload(user: StoredUser) {
    // Strictly hide products & videos of blocked or billing-locked merchants from storefront/video feed
    const visibleProducts = store.products
      .filter((p) => {
        if (user.role === 'admin' || p.ownerId === user.id) return true;
        return p.active && isMerchantVisible(p.merchantId, p.ownerId);
      })
      .map((p) => sanitizeProductForViewer(p, user));

    const visibleVideos = store.videos.filter((v) => {
      if (user.role === 'admin' || v.ownerId === user.id) return true;
      return isMerchantVisible(v.merchantId, v.ownerId);
    });

    const visibleMerchants = store.merchants
      .filter((m) => user.role === 'admin' || m.ownerId === user.id || (m.status === 'approved' && !m.billingLocked))
      .map((m) => {
        if (user.role === 'admin' || m.ownerId === user.id) return m;
        const { nidaNumber: _n, tinOrZNumber: _t, businessLicense: _b, email: _e, ...publicMerch } = m;
        return publicMerch;
      });

    const visibleDrivers = store.users
      .filter((u) => u.role === 'driver')
      .filter((u) => user.role === 'admin' || u.id === user.id || u.status === 'active')
      .map((u) => {
        const d = sanitizeDriver(u);
        if (user.role !== 'admin' && u.id !== user.id) {
          delete d.nidaNumber;
        }
        return d;
      });

    const visibleOrders = store.orders.filter(
      (o) => user.role === 'admin' || o.customerId === user.id || o.merchantOwnerId === user.id
    );

    const visibleDeliveries = store.deliveries.filter(
      (d) =>
        user.role === 'admin' ||
        d.customerId === user.id ||
        d.requesterId === user.id ||
        d.merchantOwnerId === user.id ||
        d.driverId === user.id
    );

    const visiblePromoAds = store.promoAds.filter((a) => user.role === 'admin' || a.active);

    const visibleRooms = store.rooms.filter((r) => {
      if (r.type === 'public_zom') return true;
      if (r.type === 'merchants_only') return user.role === 'merchant' || user.role === 'admin';
      if (r.type === 'direct') return user.role === 'admin' || r.participants.includes(user.id);
      return false;
    });

    const visibleRoomIds = new Set(visibleRooms.map((r) => r.id));
    const visibleMessages = store.messages.filter((m) => visibleRoomIds.has(m.roomId));

    const visibleReports =
      user.role === 'admin'
        ? store.reports
        : store.reports.filter((r) => r.reporterId === user.id);

    const visibleNotifications = store.notifications.filter((n) => n.userId === user.id);

    const visibleWalletEntries =
      user.role === 'admin'
        ? store.walletEntries
        : user.role === 'merchant'
          ? store.walletEntries.filter((w) => w.ownerId === user.id)
          : [];

    const followedSet = new Set(
      store.follows.filter((f) => f.followerId === user.id).map((f) => f.merchantId)
    );
    followedSet.add(ADMIN_STORE_ID);
    const followedMerchantIds = Array.from(followedSet);

    const chatContacts = store.users
      .filter((u) => u.id !== user.id && u.status !== 'blocked')
      .filter((u) => {
        if (user.role === 'admin') return true;
        if (user.role === 'customer') {
          return (u.role === 'merchant' && u.status === 'active') || (u.role === 'driver' && u.status === 'active') || u.role === 'admin';
        }
        return u.status === 'active' || u.role === 'admin';
      })
      .map((u) => ({
        id: u.id,
        fullName: u.fullName,
        businessName: u.businessName,
        role: u.role,
        location: u.location,
        phone: u.phone,
        avatarUrl: u.avatarUrl,
      }));

    return {
      user: sanitizeUser(user),
      merchants: visibleMerchants,
      drivers: visibleDrivers,
      products: visibleProducts,
      videos: visibleVideos,
      orders: visibleOrders,
      deliveries: visibleDeliveries,
      promoAds: visiblePromoAds,
      walletEntries: visibleWalletEntries,
      followedMerchantIds,
      watchPreferences: store.watchStats[user.id] || {},
      rooms: visibleRooms,
      messages: visibleMessages,
      reports: visibleReports,
      notifications: visibleNotifications,
      liveSession: store.liveSession,
      chatContacts,
      allUsers: user.role === 'admin' ? store.users.map(sanitizeUser) : undefined,
    };
  }

  // --- Marketplace Bootstrap ---
  app.get('/api/bootstrap', requireAuth, (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    return res.json(buildBootstrapPayload(user));
  });

  // --- Universal Profile Update (Customer, Merchant, Driver, Admin Settings) ---
  app.patch('/api/profile', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const {
      fullName,
      phone,
      location,
      avatarUrl,
      businessName,
      businessType,
      lipaNumber,
      lipaAccounts,
      vehicleType,
      plateNumber,
    } = req.body as {
      fullName?: string;
      phone?: string;
      location?: string;
      avatarUrl?: string;
      businessName?: string;
      businessType?: string;
      lipaNumber?: string;
      lipaAccounts?: LipaAccount[];
      vehicleType?: VehicleType;
      plateNumber?: string;
    };

    const ts = nowIso();
    if (fullName?.trim()) user.fullName = fullName.trim().slice(0, 100);
    if (phone?.trim()) user.phone = phone.trim().slice(0, 20);
    if (location?.trim()) user.location = location.trim().slice(0, 100);
    if (avatarUrl && isSafeMediaUrl(avatarUrl)) user.avatarUrl = avatarUrl;

    if (user.role === 'merchant') {
      if (businessName?.trim()) user.businessName = businessName.trim().slice(0, 120);
      if (businessType?.trim()) user.businessType = businessType.trim().slice(0, 80);
      const nextLipas = normalizeLipaAccounts(lipaAccounts, lipaNumber || user.lipaNumber, user.businessName);
      if (nextLipas.length > 0) {
        user.lipaAccounts = nextLipas;
        user.lipaNumber = nextLipas[0].lipaNumber;
      }

      const merch = store.merchants.find((m) => m.ownerId === user.id);
      if (merch) {
        merch.fullName = user.fullName;
        merch.phone = user.phone;
        merch.location = user.location;
        merch.avatarUrl = user.avatarUrl;
        merch.businessName = user.businessName || merch.businessName;
        merch.businessType = user.businessType || merch.businessType;
        merch.lipaAccounts = user.lipaAccounts;
        merch.lipaNumber = user.lipaNumber || merch.lipaNumber;
        merch.updatedAt = ts;
      }

      // Sync existing products of this merchant
      for (const p of store.products) {
        if (p.ownerId === user.id) {
          p.merchantName = user.businessName || p.merchantName;
          p.merchantLocation = user.location;
          p.merchantPhone = user.phone;
          p.merchantLipaNumber = user.lipaNumber || p.merchantLipaNumber;
          p.merchantLipaAccounts = user.lipaAccounts;
        }
      }
    }

    if (user.role === 'driver') {
      if (vehicleType && ['bodaboda', 'bajaji', 'guta'].includes(vehicleType)) {
        user.vehicleType = vehicleType;
      }
      if (plateNumber?.trim()) {
        user.plateNumber = plateNumber.trim().toUpperCase().slice(0, 30);
      }
    }

    user.updatedAt = ts;
    saveStore(store);
    return res.json({ user: sanitizeUser(user) });
  });

  // --- Legacy Merchant Profile Route (delegates cleanly) ---
  app.patch('/api/merchant/profile', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    if (user.role !== 'merchant') {
      return res.status(403).json({ error: 'Kwa wafanyabiashara pekee.' });
    }
    const { fullName, businessName, location, businessType, lipaNumber, lipaAccounts, phone, avatarUrl } = req.body;
    const ts = nowIso();
    if (fullName) user.fullName = String(fullName).trim().slice(0, 100);
    if (businessName) user.businessName = String(businessName).trim().slice(0, 120);
    if (location) user.location = String(location).trim().slice(0, 100);
    if (businessType) user.businessType = String(businessType).trim().slice(0, 80);
    if (phone) user.phone = String(phone).trim().slice(0, 20);
    if (avatarUrl && isSafeMediaUrl(avatarUrl)) user.avatarUrl = avatarUrl;
    const nextLipas = normalizeLipaAccounts(lipaAccounts, lipaNumber || user.lipaNumber, user.businessName);
    if (nextLipas.length > 0) {
      user.lipaAccounts = nextLipas;
      user.lipaNumber = nextLipas[0].lipaNumber;
    }
    user.updatedAt = ts;

    const merch = store.merchants.find((m) => m.ownerId === user.id);
    if (merch) {
      merch.fullName = user.fullName;
      merch.businessName = user.businessName || merch.businessName;
      merch.location = user.location;
      merch.businessType = user.businessType || merch.businessType;
      merch.lipaNumber = user.lipaNumber || merch.lipaNumber;
      merch.lipaAccounts = user.lipaAccounts;
      merch.phone = user.phone;
      merch.avatarUrl = user.avatarUrl;
      merch.updatedAt = ts;
    }
    for (const p of store.products) {
      if (p.ownerId === user.id) {
        p.merchantName = user.businessName || p.merchantName;
        p.merchantLipaNumber = user.lipaNumber || p.merchantLipaNumber;
        p.merchantLipaAccounts = user.lipaAccounts;
        p.merchantPhone = user.phone;
        p.merchantLocation = user.location;
      }
    }
    saveStore(store);
    return res.json({ user: sanitizeUser(user), merchant: merch });
  });

  // --- Products CRUD ---
  app.post('/api/products', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    if (user.role !== 'merchant' && user.role !== 'admin') {
      return res.status(403).json({ error: 'Wafanyabiashara waliothibitishwa pekee wanaweza kuongeza bidhaa.' });
    }
    if (user.role === 'merchant' && user.status !== 'active') {
      return res.status(403).json({ error: 'Akaunti yako bado inasubiri uthibitisho wa Admin.' });
    }
    const isAdminPost = user.role === 'admin';
    const merch =
      store.merchants.find((m) => m.ownerId === user.id) ||
      (req.body?.merchantId ? store.merchants.find((m) => m.id === req.body.merchantId) : undefined);

    if (!isAdminPost && !merch) {
      return res.status(403).json({ error: 'Duka lako halijapatikana. Subiri uthibitisho wa Admin.' });
    }
    if (!isAdminPost && merch?.billingLocked) {
      return res.status(403).json({ error: 'Akaunti yako ya duka imefungiwa kwa malipo ya mwezi. Wasiliana na Admin.' });
    }

    const {
      name,
      category,
      description,
      sizeType,
      sizeValue,
      priceTzs,
      profitTzs,
      profitPeriod,
      imageUrl,
    } = req.body as {
      name?: string;
      category?: string;
      description?: string;
      sizeType?: SizeType;
      sizeValue?: string;
      priceTzs?: number;
      profitTzs?: number;
      profitPeriod?: string;
      imageUrl?: string;
    };

    if (!name || !category || !description || !sizeType || !sizeValue || !priceTzs || priceTzs <= 0) {
      return res.status(400).json({ error: 'Jaza taarifa zote za bidhaa pamoja na bei sahihi.' });
    }
    const cleanImg = imageUrl && isSafeMediaUrl(imageUrl)
      ? imageUrl
      : '/src/assets/images/prod_zanzibar_spices_1797259718716.jpg';

    const ts = nowIso();
    const adminLipaAccounts: LipaAccount[] = [
      {
        id: 'lipa_admin_zom',
        lipaNumber: user.phone || '0612345678',
        accountName: 'Zanzibar Online Market (Admin)',
        network: 'Mixx by Yas (Tigo Pesa)',
      },
    ];
    const product: Product = {
      id: makeId('prod'),
      merchantId: isAdminPost ? ADMIN_STORE_ID : merch!.id,
      ownerId: isAdminPost ? user.id : merch!.ownerId,
      merchantName: isAdminPost ? 'Zanzibar Online Market (Admin)' : merch!.businessName,
      merchantLocation: isAdminPost ? user.location : merch!.location,
      merchantLipaNumber: isAdminPost ? (user.phone || '0612345678') : merch!.lipaNumber,
      merchantLipaAccounts: isAdminPost ? adminLipaAccounts : merch!.lipaAccounts,
      merchantPhone: isAdminPost ? user.phone : merch!.phone,
      name: name.trim().slice(0, 120),
      category: category.trim().slice(0, 60),
      description: description.trim().slice(0, 1000),
      sizeType,
      sizeValue: sizeValue.trim().slice(0, 60),
      priceTzs: Number(priceTzs),
      profitTzs: Number(profitTzs || 0),
      profitPeriod: (profitPeriod || 'Kwa Kila Odaa').trim().slice(0, 60),
      imageUrl: cleanImg,
      active: true,
      featuredByAdmin: isAdminPost ? true : Boolean(merch?.featuredByAdmin),
      createdAt: ts,
      updatedAt: ts,
    };
    store.products.unshift(product);
    saveStore(store);

    broadcastAll('product:created', sanitizeProductForViewer(product, null));

    // Notifications:
    // Admin post -> ALL active users; Merchant new product -> active customers & followers
    for (const u of store.users) {
      if (u.id === user.id || u.status !== 'active') continue;
      if (isAdminPost || u.role === 'customer') {
        pushNotification(
          u.id,
          'notification',
          isAdminPost ? `Bidhaa Mpya Kutoka Admin ZOM: ${product.name}` : `Bidhaa Mpya Sokoni: ${product.name}`,
          `${product.merchantName} ameweka ${product.name} kwa TZS ${product.priceTzs.toLocaleString()}.`,
          'home',
          product.id
        );
      }
    }

    return res.status(201).json({ product });
  });

  app.patch('/api/products/:id', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const product = store.products.find((p) => p.id === req.params.id);
    if (!product) return res.status(404).json({ error: 'Bidhaa haikupatikana.' });
    if (user.role !== 'admin' && product.ownerId !== user.id) {
      return res.status(403).json({ error: 'Huna ruhusa ya kuhariri bidhaa hii.' });
    }

    const { name, category, description, sizeType, sizeValue, priceTzs, profitTzs, profitPeriod, imageUrl, active } = req.body;
    if (typeof name === 'string' && name.trim()) product.name = name.trim().slice(0, 120);
    if (typeof category === 'string' && category.trim()) product.category = category.trim().slice(0, 60);
    if (typeof description === 'string' && description.trim()) product.description = description.trim().slice(0, 1000);
    if (sizeType) product.sizeType = sizeType;
    if (typeof sizeValue === 'string' && sizeValue.trim()) product.sizeValue = sizeValue.trim().slice(0, 60);
    if (typeof priceTzs === 'number' && priceTzs > 0) product.priceTzs = priceTzs;
    if (typeof profitTzs === 'number' && profitTzs >= 0) product.profitTzs = profitTzs;
    if (typeof profitPeriod === 'string') product.profitPeriod = profitPeriod.trim().slice(0, 60);
    if (typeof imageUrl === 'string' && (imageUrl === '' || isSafeMediaUrl(imageUrl))) product.imageUrl = imageUrl;
    if (typeof active === 'boolean') product.active = active;
    product.updatedAt = nowIso();

    saveStore(store);
    broadcastAll('product:updated', sanitizeProductForViewer(product, null));
    return res.json({ product });
  });

  app.delete('/api/products/:id', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const idx = store.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Bidhaa haikupatikana.' });
    const product = store.products[idx];
    if (user.role !== 'admin' && product.ownerId !== user.id) {
      return res.status(403).json({ error: 'Huna ruhusa ya kufuta bidhaa hii.' });
    }
    store.products.splice(idx, 1);
    const removedVids = store.videos.filter((v) => v.productId === product.id).map((v) => v.id);
    store.videos = store.videos.filter((v) => v.productId !== product.id);
    markDeletedIds([product.id, ...removedVids]);
    saveStore(store);
    broadcastAll('product:deleted', { id: product.id });
    return res.json({ ok: true });
  });

  // --- Product Videos (Newest Top + Likes, Comments, Follow-based Notifications, Watch-Time Algorithm) ---
  app.post('/api/videos', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    if (user.role !== 'merchant' && user.role !== 'admin') {
      return res.status(403).json({ error: 'Wafanyabiashara pekee wanaweza kupakia video.' });
    }
    if (user.role === 'merchant' && user.status !== 'active') {
      return res.status(403).json({ error: 'Subiri uthibitisho wa Admin kwanza.' });
    }
    const { productId, title, videoUrl, posterUrl } = req.body as {
      productId?: string;
      title?: string;
      videoUrl?: string;
      posterUrl?: string;
    };
    const product = productId ? store.products.find((p) => p.id === productId) : undefined;
    if (user.role !== 'admin' && !product) {
      return res.status(404).json({ error: 'Chagua bidhaa halali inayohusiana na video hii.' });
    }
    if (user.role !== 'admin' && product && product.ownerId !== user.id) {
      return res.status(403).json({ error: 'Unaweza kuunganisha video na bidhaa zako pekee.' });
    }
    if (!title || !videoUrl || !isSafeMediaUrl(videoUrl)) {
      return res.status(400).json({ error: 'Jaza kichwa cha video na pakia video halali.' });
    }
    const video: ProductVideo = {
      id: makeId('vid'),
      merchantId: product ? product.merchantId : ADMIN_STORE_ID,
      ownerId: user.role === 'admin' ? user.id : product!.ownerId,
      merchantName: user.role === 'admin' ? 'Admin ZOM' : product!.merchantName,
      productId: product ? product.id : '',
      productName: product ? product.name : title.trim().slice(0, 80),
      productCategory: product ? product.category : 'Tangazo la ZOM',
      productPriceTzs: product ? product.priceTzs : 0,
      title: title.trim().slice(0, 120),
      videoUrl,
      posterUrl: posterUrl && isSafeMediaUrl(posterUrl) ? posterUrl : product?.imageUrl || '',
      likesCount: 0,
      likedBy: [],
      comments: [],
      boostedByAdmin: user.role === 'admin',
      createdAt: nowIso(),
    };
    store.videos.unshift(video);
    saveStore(store);
    broadcastAll('video:created', video);

    // Notification rule:
    // Admin video -> notify EVERYONE
    // Merchant video -> notify ONLY followers of this merchant!
    const followerIds = new Set(
      store.follows.filter((f) => f.merchantId === video.merchantId).map((f) => f.followerId)
    );
    for (const u of store.users) {
      if (u.id === user.id || u.status !== 'active') continue;
      if (user.role === 'admin') {
        pushNotification(
          u.id,
          'notification',
          `Video Mpya Kutoka Admin ZOM`,
          `${video.title} (${video.productName}) — Tazama sasa kwenye sehemu ya Video.`,
          'video',
          video.id
        );
      } else if (followerIds.has(u.id)) {
        pushNotification(
          u.id,
          'notification',
          `Video Mpya Kutoka ${video.merchantName}`,
          `${video.merchantName} uliyemfollow amepakia video mpya: "${video.title}".`,
          'video',
          video.id
        );
      }
    }

    return res.status(201).json({ video });
  });

  app.post('/api/videos/:id/like', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const video = store.videos.find((v) => v.id === req.params.id);
    if (!video) return res.status(404).json({ error: 'Video haikupatikana.' });
    video.likedBy = video.likedBy || [];
    if (video.likedBy.includes(user.id)) {
      video.likedBy = video.likedBy.filter((id) => id !== user.id);
      video.likesCount = Math.max(0, video.likesCount - 1);
    } else {
      video.likedBy.push(user.id);
      video.likesCount += 1;
    }
    saveStore(store);
    broadcastAll('video:updated', video);
    return res.json({ video });
  });

  app.post('/api/videos/:id/comment', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const video = store.videos.find((v) => v.id === req.params.id);
    if (!video) return res.status(404).json({ error: 'Video haikupatikana.' });
    const { text } = req.body as { text?: string };
    if (!text || !text.trim()) return res.status(400).json({ error: 'Andika maoni yako.' });

    const comment = {
      id: makeId('vc'),
      userId: user.id,
      userName: user.role === 'admin' ? 'Admin ZOM' : user.businessName || user.fullName,
      userRole: user.role,
      text: text.trim().slice(0, 300),
      createdAt: nowIso(),
    };
    video.comments = video.comments || [];
    video.comments.push(comment);
    saveStore(store);

    if (video.ownerId !== user.id) {
      pushNotification(
        video.ownerId,
        'notification',
        `Maoni Mapya Kwenye Video Yako`,
        `${comment.userName}: "${comment.text}"`,
        'video',
        video.id
      );
    }

    broadcastAll('video:updated', video);
    return res.status(201).json({ video, comment });
  });

  app.delete('/api/videos/:id', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const idx = store.videos.findIndex((v) => v.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Video haikupatikana.' });
    const vid = store.videos[idx];
    if (user.role !== 'admin' && vid.ownerId !== user.id) {
      return res.status(403).json({ error: 'Huna ruhusa ya kufuta video hii.' });
    }
    store.videos.splice(idx, 1);
    markDeletedIds([vid.id]);
    saveStore(store);
    broadcastAll('video:deleted', { id: vid.id });
    broadcastAll('store:refresh', { reason: 'video_deleted' });
    return res.json({ ok: true });
  });

  app.patch('/api/admin/videos/:id/boost', requireAdmin, (req, res) => {
    const video = store.videos.find((v) => v.id === req.params.id);
    if (!video) return res.status(404).json({ error: 'Video haikupatikana.' });
    const { boosted } = req.body as { boosted?: boolean };
    video.boostedByAdmin = Boolean(boosted);
    saveStore(store);
    broadcastAll('video:updated', video);

    if (video.boostedByAdmin) {
      for (const u of store.users) {
        if (u.role !== 'admin' && u.status === 'active') {
          pushNotification(
            u.id,
            'notification',
            `Video Maarufu Kutoka ${video.merchantName}`,
            `${video.title} (${video.productName}) — Tazama sasa kwenye ZOM Reels!`,
            'video',
            video.id
          );
        }
      }
    }
    return res.json({ video });
  });

  app.post('/api/videos/:id/watch', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const video = store.videos.find((v) => v.id === req.params.id);
    if (!video) return res.status(404).json({ error: 'Video haikupatikana.' });
    const { watchMs } = req.body as { watchMs?: number };
    const delta = Math.max(0, Math.min(120000, Number(watchMs || 0)));
    const cat = video.productCategory || 'Vinginevyo';
    store.watchStats[user.id] = store.watchStats[user.id] || {};
    store.watchStats[user.id][cat] = (store.watchStats[user.id][cat] || 0) + delta;
    video.viewsCount = (video.viewsCount || 0) + 1;
    saveStore(store);
    return res.json({ watchPreferences: store.watchStats[user.id], video });
  });

  app.post('/api/follows/toggle', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const { merchantId } = req.body as { merchantId?: string };
    if (!merchantId) return res.status(400).json({ error: 'Chagua mfanyabiashara.' });
    if (merchantId === ADMIN_STORE_ID) {
      ensureAdminFollowForUser(store, user.id);
      const followedMerchantIds = Array.from(
        new Set([...store.follows.filter((f) => f.followerId === user.id).map((f) => f.merchantId), ADMIN_STORE_ID])
      );
      return res.json({ following: true, followedMerchantIds });
    }
    const merch = store.merchants.find((m) => m.id === merchantId);
    if (!merch) return res.status(404).json({ error: 'Mfanyabiashara hakupatikana.' });

    const existingIdx = store.follows.findIndex(
      (f) => f.followerId === user.id && f.merchantId === merchantId
    );
    let following = false;
    if (existingIdx >= 0) {
      store.follows.splice(existingIdx, 1);
      following = false;
    } else {
      store.follows.push({ followerId: user.id, merchantId, createdAt: nowIso() });
      following = true;
      if (merch.ownerId !== user.id) {
        pushNotification(
          merch.ownerId,
          'notification',
          'Mfuasi Mpya (New Follower)!',
          `${user.fullName} ameanza kukufollow kwenye ZOM. Ataona bidhaa na video zako mpya haraka.`,
          'video'
        );
      }
    }
    saveStore(store);
    const followedMerchantIds = Array.from(
      new Set([...store.follows.filter((f) => f.followerId === user.id).map((f) => f.merchantId), ADMIN_STORE_ID])
    );
    return res.json({ following, followedMerchantIds });
  });

  // --- Orders, Payment Confirmation, Wallet & Receipts ---
  app.post('/api/orders', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const { productId, quantity, selectedSize, paymentNote, lipaAccountId } = req.body as {
      productId?: string;
      quantity?: number;
      selectedSize?: string;
      paymentNote?: string;
      lipaAccountId?: string;
    };
    const product = store.products.find((p) => p.id === productId && p.active);
    if (!product || !isMerchantVisible(product.merchantId, product.ownerId)) {
      return res.status(404).json({ error: 'Bidhaa hii haipatikani kwa sasa.' });
    }

    const merch = store.merchants.find((m) => m.id === product.merchantId);
    const selectedLipa =
      merch?.lipaAccounts?.find((l) => l.id === lipaAccountId) || merch?.lipaAccounts?.[0];

    const qty = Math.max(1, Math.min(500, Number(quantity || 1)));
    const totalTzs = product.priceTzs * qty;
    const ts = nowIso();
    const order: Order = {
      id: makeId('ord'),
      customerId: user.id,
      customerName: user.fullName,
      customerPhone: user.phone,
      customerLocation: user.location,
      merchantId: product.merchantId,
      merchantOwnerId: product.ownerId,
      merchantName: product.merchantName,
      lipaNumber: selectedLipa?.lipaNumber || product.merchantLipaNumber,
      lipaNetwork: selectedLipa?.network || 'Lipa Namba',
      merchantPhone: product.merchantPhone,
      productId: product.id,
      productName: product.name,
      productCategory: product.category,
      productImage: product.imageUrl,
      selectedSize: (selectedSize || product.sizeValue).slice(0, 60),
      quantity: qty,
      unitPriceTzs: product.priceTzs,
      totalTzs,
      paymentStatus: 'pending_payment',
      deliveryStatus: 'preparing',
      deliveryEta: 'Inasubiri uthibitisho wa malipo',
      receiptNumber: `ZOM-${crypto.randomInt(100000, 999999)}`,
      paymentNote: paymentNote ? paymentNote.slice(0, 200) : undefined,
      createdAt: ts,
      updatedAt: ts,
    };

    store.orders.unshift(order);
    saveStore(store);

    pushNotification(
      user.id,
      'sms',
      `Oda Mpya ${order.receiptNumber}`,
      `Umeagiza ${order.productName} (TZS ${order.totalTzs.toLocaleString()}). Lipa kwa ${order.lipaNumber} (${order.lipaNetwork}) au piga ${order.merchantPhone}.`,
      'orders',
      order.id
    );
    pushNotification(
      product.ownerId,
      'sms',
      `Mteja Amenunua Bidhaa (${order.receiptNumber})`,
      `${user.fullName} (${user.phone}, ${user.location}) ameagiza ${order.quantity}x ${order.productName} - TZS ${order.totalTzs.toLocaleString()}. Hakiki malipo yako.`,
      'orders',
      order.id
    );

    broadcastAll(
      'order:created',
      order,
      (c) => c.userId === order.customerId || c.userId === order.merchantOwnerId || c.role === 'admin'
    );
    return res.status(201).json({ order });
  });

  app.patch('/api/orders/:id/merchant-update', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: 'Oda haikupatikana.' });
    if (user.role !== 'admin' && order.merchantOwnerId !== user.id) {
      return res.status(403).json({ error: 'Mfanyabiashara wa oda hii au Admin pekee anaweza kuthibitisha malipo.' });
    }
    const prevPayment = order.paymentStatus;
    const { paymentStatus, deliveryStatus, deliveryEta } = req.body as {
      paymentStatus?: 'pending_payment' | 'paid_confirmed';
      deliveryStatus?: 'preparing' | 'on_the_way' | 'delivered';
      deliveryEta?: string;
    };
    if (paymentStatus) order.paymentStatus = paymentStatus;
    if (deliveryStatus) order.deliveryStatus = deliveryStatus;
    if (typeof deliveryEta === 'string' && deliveryEta.trim()) {
      order.deliveryEta = deliveryEta.trim().slice(0, 80);
    }
    order.updatedAt = nowIso();

    // Credit merchant wallet when payment becomes confirmed
    let newWalletEntry: WalletEntry | null = null;
    if (
      order.paymentStatus === 'paid_confirmed' &&
      prevPayment !== 'paid_confirmed' &&
      !store.walletEntries.some((w) => w.orderId === order.id)
    ) {
      const prod = store.products.find((p) => p.id === order.productId);
      newWalletEntry = {
        id: makeId('wal'),
        merchantId: order.merchantId,
        ownerId: order.merchantOwnerId,
        orderId: order.id,
        receiptNumber: order.receiptNumber,
        productName: order.productName,
        quantity: order.quantity,
        amountTzs: order.totalTzs,
        profitTzs: Number(prod?.profitTzs || 0) * order.quantity,
        createdAt: nowIso(),
      };
      store.walletEntries.unshift(newWalletEntry);
    }

    saveStore(store);

    if (order.paymentStatus === 'paid_confirmed') {
      pushNotification(
        order.customerId,
        'sms',
        `Malipo Yamethibitishwa (${order.receiptNumber})`,
        `${order.merchantName} amethibitisha malipo yako ya TZS ${order.totalTzs.toLocaleString()}. Risiti iko tayari! Muda wa kufika: ${order.deliveryEta}.`,
        'orders',
        order.id
      );
      if (newWalletEntry) {
        pushNotification(
          order.merchantOwnerId,
          'notification',
          `Waleti Imeongezeka +TZS ${newWalletEntry.amountTzs.toLocaleString()}`,
          `Malipo ya oda ${order.receiptNumber} (${order.productName}) yameingia kwenye waleti yako.`,
          'account'
        );
        broadcastAll(
          'wallet:updated',
          newWalletEntry,
          (c) => c.userId === order.merchantOwnerId || c.role === 'admin'
        );
      }
    }

    broadcastAll(
      'order:updated',
      order,
      (c) => c.userId === order.customerId || c.userId === order.merchantOwnerId || c.role === 'admin'
    );
    return res.json({ order, walletEntry: newWalletEntry });
  });

  app.patch('/api/orders/:id/customer-delivered', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: 'Oda haikupatikana.' });
    if (user.role !== 'admin' && order.customerId !== user.id) {
      return res.status(403).json({ error: 'Mteja wa oda hii pekee anaweza kuthibitisha kupokea mzigo.' });
    }
    order.deliveryStatus = 'delivered';
    order.updatedAt = nowIso();
    saveStore(store);

    pushNotification(
      order.merchantOwnerId,
      'notification',
      `Mzigo Umepokelewa (${order.receiptNumber})`,
      `${order.customerName} amethibitisha kuwa mzigo wa ${order.productName} umemfikia salama.`,
      'orders',
      order.id
    );

    broadcastAll(
      'order:updated',
      order,
      (c) => c.userId === order.customerId || c.userId === order.merchantOwnerId || c.role === 'admin'
    );
    return res.json({ order });
  });

  // --- Delivery & Driver Fare Negotiation Endpoints ---
  app.post('/api/deliveries', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const {
      driverId,
      vehicleType,
      pickupLocation,
      dropoffLocation,
      cargoSummary,
      orderId,
      notes,
    } = req.body as {
      driverId?: string;
      vehicleType?: VehicleType;
      pickupLocation?: string;
      dropoffLocation?: string;
      cargoSummary?: string;
      orderId?: string;
      notes?: string;
    };

    if (!driverId || !vehicleType || !pickupLocation || !dropoffLocation || !cargoSummary) {
      return res.status(400).json({ error: 'Jaza sehemu ya kuchukua, kupeleka, mzigo na chagua dereva.' });
    }
    const driver = store.users.find(
      (u) => u.id === driverId && u.role === 'driver' && u.status === 'active'
    );
    if (!driver) {
      return res.status(404).json({ error: 'Dereva huyu hapatikani au hajathibitishwa.' });
    }

    const linkedOrder = orderId ? store.orders.find((o) => o.id === orderId) : undefined;
    const ts = nowIso();
    const delivery: DeliveryItem = {
      id: makeId('del'),
      deliveryCode: `DEL-${crypto.randomInt(10000, 99999)}`,
      orderId: linkedOrder?.id,
      receiptNumber: linkedOrder?.receiptNumber,
      requesterId: user.id,
      requesterRole: user.role,
      customerId: linkedOrder ? linkedOrder.customerId : user.id,
      customerName: linkedOrder ? linkedOrder.customerName : user.fullName,
      customerPhone: linkedOrder ? linkedOrder.customerPhone : user.phone,
      merchantId: linkedOrder?.merchantId,
      merchantOwnerId: linkedOrder?.merchantOwnerId,
      merchantName: linkedOrder?.merchantName,
      driverId: driver.id,
      driverSnapshot: {
        id: driver.id,
        fullName: driver.fullName,
        phone: driver.phone,
        vehicleType: driver.vehicleType || vehicleType,
        plateNumber: driver.plateNumber || 'ZNZ-000',
        avatarUrl: driver.avatarUrl,
        location: driver.location,
      },
      vehicleType,
      pickupLocation: pickupLocation.trim().slice(0, 140),
      dropoffLocation: dropoffLocation.trim().slice(0, 140),
      cargoSummary: cargoSummary.trim().slice(0, 200),
      status: 'requested',
      driverPaid: false,
      notes: notes ? notes.trim().slice(0, 300) : undefined,
      createdAt: ts,
      updatedAt: ts,
    };

    store.deliveries.unshift(delivery);
    saveStore(store);

    pushNotification(
      driver.id,
      'sms',
      `Ombi Jipya la Delivery (${delivery.deliveryCode})`,
      `${delivery.customerName} anahitaji ${vehicleType} kutoka ${delivery.pickupLocation} kwenda ${delivery.dropoffLocation} (${delivery.cargoSummary}). Weka bei yako.`,
      'delivery',
      delivery.id
    );

    broadcastAll(
      'delivery:created',
      delivery,
      (c) =>
        c.userId === delivery.driverId ||
        c.userId === delivery.customerId ||
        c.userId === delivery.requesterId ||
        c.userId === delivery.merchantOwnerId ||
        c.role === 'admin'
    );

    return res.status(201).json({ delivery });
  });

  app.patch('/api/deliveries/:id/driver-offer', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const delivery = store.deliveries.find((d) => d.id === req.params.id);
    if (!delivery) return res.status(404).json({ error: 'Safari haikupatikana.' });
    if (user.role !== 'admin' && delivery.driverId !== user.id) {
      return res.status(403).json({ error: 'Dereva wa ombi hili pekee anaweza kutuma bei.' });
    }
    const { proposedFeeTzs } = req.body as { proposedFeeTzs?: number };
    const fee = Number(proposedFeeTzs || 0);
    if (fee <= 0) return res.status(400).json({ error: 'Weka gharama sahihi ya usafiri (TZS).' });

    delivery.driverProposedFeeTzs = fee;
    delivery.status = 'driver_quoted';
    delivery.updatedAt = nowIso();
    saveStore(store);

    const notifyTargets = new Set([delivery.customerId, delivery.requesterId]);
    for (const tid of notifyTargets) {
      pushNotification(
        tid,
        'sms',
        `Bei ya Delivery (${delivery.deliveryCode})`,
        `Dereva ${delivery.driverSnapshot.fullName} ametoa bei ya TZS ${fee.toLocaleString()}. Kubali au pendekeza bei uliyonayo.`,
        'delivery',
        delivery.id
      );
    }

    broadcastAll(
      'delivery:updated',
      delivery,
      (c) =>
        c.userId === delivery.driverId ||
        c.userId === delivery.customerId ||
        c.userId === delivery.requesterId ||
        c.userId === delivery.merchantOwnerId ||
        c.role === 'admin'
    );
    return res.json({ delivery });
  });

  app.patch('/api/deliveries/:id/customer-response', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const delivery = store.deliveries.find((d) => d.id === req.params.id);
    if (!delivery) return res.status(404).json({ error: 'Safari haikupatikana.' });
    if (
      user.role !== 'admin' &&
      delivery.customerId !== user.id &&
      delivery.requesterId !== user.id
    ) {
      return res.status(403).json({ error: 'Mteja au mwombaji wa delivery pekee anaweza kujibu.' });
    }

    const { action, counterFeeTzs } = req.body as {
      action?: 'accept' | 'counter' | 'cancel';
      counterFeeTzs?: number;
    };

    if (action === 'accept') {
      if (!delivery.driverProposedFeeTzs) {
        return res.status(400).json({ error: 'Subiri dereva atume bei kwanza.' });
      }
      delivery.status = 'accepted';
      delivery.agreedFeeTzs = delivery.driverProposedFeeTzs;
      delivery.updatedAt = nowIso();
      saveStore(store);

      const confirmedMsg = `Delivery ${delivery.deliveryCode} imethibitishwa! Dereva: ${delivery.driverSnapshot.fullName} (${delivery.driverSnapshot.phone}, ${delivery.driverSnapshot.plateNumber}), Bei: TZS ${delivery.agreedFeeTzs.toLocaleString()}.`;
      pushNotification(delivery.driverId, 'sms', `Safari Imekubaliwa (${delivery.deliveryCode})`, confirmedMsg, 'delivery', delivery.id);
      if (delivery.merchantOwnerId) {
        pushNotification(delivery.merchantOwnerId, 'notification', `Dereva Amethibitishwa (${delivery.deliveryCode})`, confirmedMsg, 'delivery', delivery.id);
      }
      const adminUser = store.users.find((u) => u.role === 'admin');
      if (adminUser) {
        pushNotification(adminUser.id, 'notification', `Delivery Mpya Imeanza (${delivery.deliveryCode})`, confirmedMsg, 'delivery', delivery.id);
      }
    } else if (action === 'counter') {
      const counter = Number(counterFeeTzs || 0);
      if (counter <= 0) {
        return res.status(400).json({ error: 'Weka kiwango cha pesa ulichonacho (TZS).' });
      }
      delivery.customerCounterFeeTzs = counter;
      delivery.status = 'customer_countered';
      delivery.updatedAt = nowIso();
      saveStore(store);

      pushNotification(
        delivery.driverId,
        'sms',
        `Ofa Mpya ya Mteja (${delivery.deliveryCode})`,
        `${delivery.customerName} anaomba kufanya delivery kwa TZS ${counter.toLocaleString()}. Kubali ili safari ianze.`,
        'delivery',
        delivery.id
      );
    } else if (action === 'cancel') {
      delivery.status = 'cancelled';
      delivery.updatedAt = nowIso();
      saveStore(store);
    } else {
      return res.status(400).json({ error: 'Chagua hatua halali.' });
    }

    broadcastAll(
      'delivery:updated',
      delivery,
      (c) =>
        c.userId === delivery.driverId ||
        c.userId === delivery.customerId ||
        c.userId === delivery.requesterId ||
        c.userId === delivery.merchantOwnerId ||
        c.role === 'admin'
    );
    return res.json({ delivery });
  });

  app.patch('/api/deliveries/:id/driver-accept-counter', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const delivery = store.deliveries.find((d) => d.id === req.params.id);
    if (!delivery) return res.status(404).json({ error: 'Safari haikupatikana.' });
    if (user.role !== 'admin' && delivery.driverId !== user.id) {
      return res.status(403).json({ error: 'Dereva wa safari hii pekee anaweza kukubali.' });
    }
    if (!delivery.customerCounterFeeTzs) {
      return res.status(400).json({ error: 'Hakuna ofa ya mteja ya kukubali.' });
    }
    delivery.agreedFeeTzs = delivery.customerCounterFeeTzs;
    delivery.status = 'accepted';
    delivery.updatedAt = nowIso();
    saveStore(store);

    const confirmedMsg = `Dereva ${delivery.driverSnapshot.fullName} (${delivery.driverSnapshot.phone}) amekubali TZS ${delivery.agreedFeeTzs.toLocaleString()} kwa delivery ${delivery.deliveryCode}.`;
    pushNotification(delivery.customerId, 'sms', `Dereva Amekubali (${delivery.deliveryCode})`, confirmedMsg, 'delivery', delivery.id);
    if (delivery.merchantOwnerId && delivery.merchantOwnerId !== delivery.customerId) {
      pushNotification(delivery.merchantOwnerId, 'notification', `Dereva Amekubali (${delivery.deliveryCode})`, confirmedMsg, 'delivery', delivery.id);
    }
    const adminUser = store.users.find((u) => u.role === 'admin');
    if (adminUser) {
      pushNotification(adminUser.id, 'notification', `Delivery Imeanza (${delivery.deliveryCode})`, confirmedMsg, 'delivery', delivery.id);
    }

    broadcastAll(
      'delivery:updated',
      delivery,
      (c) =>
        c.userId === delivery.driverId ||
        c.userId === delivery.customerId ||
        c.userId === delivery.requesterId ||
        c.userId === delivery.merchantOwnerId ||
        c.role === 'admin'
    );
    return res.json({ delivery });
  });

  app.patch('/api/deliveries/:id/status', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const delivery = store.deliveries.find((d) => d.id === req.params.id);
    if (!delivery) return res.status(404).json({ error: 'Safari haikupatikana.' });
    if (
      user.role !== 'admin' &&
      delivery.driverId !== user.id &&
      delivery.customerId !== user.id
    ) {
      return res.status(403).json({ error: 'Huna ruhusa ya kubadili hali ya safari hii.' });
    }

    const { status, driverPaid } = req.body as {
      status?: 'picked_up' | 'delivered';
      driverPaid?: boolean;
    };
    if (status && ['picked_up', 'delivered'].includes(status)) {
      delivery.status = status;
      if (status === 'delivered' && delivery.orderId) {
        const linkedOrder = store.orders.find((o) => o.id === delivery.orderId);
        if (linkedOrder) {
          linkedOrder.deliveryStatus = 'delivered';
          linkedOrder.updatedAt = nowIso();
          broadcastAll(
            'order:updated',
            linkedOrder,
            (c) =>
              c.userId === linkedOrder.customerId ||
              c.userId === linkedOrder.merchantOwnerId ||
              c.role === 'admin'
          );
        }
      }
    }
    if (typeof driverPaid === 'boolean') {
      delivery.driverPaid = driverPaid;
    }
    delivery.updatedAt = nowIso();
    saveStore(store);

    const statusText =
      delivery.status === 'delivered'
        ? `Mzigo wa ${delivery.deliveryCode} umefikishwa salama!`
        : `Dereva amechukua mzigo wa ${delivery.deliveryCode} na yuko njiani.`;

    if (status) {
      pushNotification(delivery.customerId, 'sms', `Taarifa ya Delivery (${delivery.deliveryCode})`, statusText, 'delivery', delivery.id);
      if (delivery.merchantOwnerId) {
        pushNotification(delivery.merchantOwnerId, 'notification', `Taarifa ya Delivery (${delivery.deliveryCode})`, statusText, 'delivery', delivery.id);
      }
      const adminUser = store.users.find((u) => u.role === 'admin');
      if (adminUser) {
        pushNotification(adminUser.id, 'notification', `Delivery ${delivery.deliveryCode}`, statusText, 'delivery', delivery.id);
      }
    }
    if (driverPaid) {
      const paidMsg = `Dereva ${delivery.driverSnapshot.fullName} amethibitisha kupokea malipo ya TZS ${(delivery.agreedFeeTzs || 0).toLocaleString()} (${delivery.deliveryCode}).`;
      pushNotification(delivery.customerId, 'notification', `Malipo ya Dereva (${delivery.deliveryCode})`, paidMsg, 'delivery', delivery.id);
      if (delivery.merchantOwnerId) {
        pushNotification(delivery.merchantOwnerId, 'notification', `Malipo ya Dereva (${delivery.deliveryCode})`, paidMsg, 'delivery', delivery.id);
      }
    }

    broadcastAll(
      'delivery:updated',
      delivery,
      (c) =>
        c.userId === delivery.driverId ||
        c.userId === delivery.customerId ||
        c.userId === delivery.requesterId ||
        c.userId === delivery.merchantOwnerId ||
        c.role === 'admin'
    );
    return res.json({ delivery });
  });

  // --- Direct Chat Room Creation ---
  app.post('/api/chats/direct', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const { targetUserId } = req.body as { targetUserId?: string };
    if (!targetUserId) return res.status(400).json({ error: 'Chagua mtu wa kuchati naye.' });
    const target = store.users.find((u) => u.id === targetUserId);
    if (!target) return res.status(404).json({ error: 'Mtumiaji hakupatikana.' });

    const existingRoom = store.rooms.find(
      (r) =>
        r.type === 'direct' &&
        r.participants.includes(user.id) &&
        r.participants.includes(target.id)
    );
    if (existingRoom) {
      return res.json({ room: existingRoom });
    }

    const room: ChatRoom = {
      id: makeId('dm'),
      type: 'direct',
      title: `${user.businessName || user.fullName} ↔ ${target.businessName || target.fullName}`,
      subtitle: 'Mazungumzo ya ana kwa ana',
      participants: [user.id, target.id],
      createdAt: nowIso(),
    };
    store.rooms.push(room);
    saveStore(store);
    broadcastAll(
      'chat:room_created',
      room,
      (c) => c.userId === user.id || c.userId === target.id || c.role === 'admin'
    );
    return res.status(201).json({ room });
  });

  // --- Update Group Profile Picture (Admin) ---
  app.patch('/api/chats/:roomId/avatar', requireAdmin, (req, res) => {
    const room = store.rooms.find((r) => r.id === req.params.roomId);
    if (!room || room.type === 'direct') {
      return res.status(404).json({ error: 'Kundi halikupatikana.' });
    }
    const { avatarUrl } = req.body as { avatarUrl?: string };
    if (!avatarUrl || !isSafeMediaUrl(avatarUrl)) {
      return res.status(400).json({ error: 'Weka picha sahihi ya wasifu wa kundi.' });
    }
    room.avatarUrl = avatarUrl;
    saveStore(store);
    broadcastAll('chat:room_updated', room);
    return res.json({ room });
  });

  // --- Chat Messages & Actions (Reply, Delete, Pin, Emoji Reaction) ---
  app.post('/api/chats/:roomId/messages', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const room = store.rooms.find((r) => r.id === req.params.roomId);
    if (!room) return res.status(404).json({ error: 'Chumba cha mazungumzo hakikupatikana.' });

    if (room.type === 'merchants_only' && user.role !== 'merchant' && user.role !== 'admin') {
      return res.status(403).json({ error: 'Kundi hili ni la Wafanyabiashara na Admin pekee.' });
    }
    if (room.type === 'direct' && user.role !== 'admin' && !room.participants.includes(user.id)) {
      return res.status(403).json({ error: 'Huna ruhusa kwenye chumba hiki.' });
    }

    const { text, mediaType, mediaUrl, replyToId } = req.body as {
      text?: string;
      mediaType?: MediaType;
      mediaUrl?: string;
      replyToId?: string;
    };

    const cleanMediaType: MediaType =
      mediaType && ['none', 'image', 'video', 'voice'].includes(mediaType) ? mediaType : 'none';
    const cleanText = (text || '').trim().slice(0, 2000);
    if (!cleanText && cleanMediaType === 'none') {
      return res.status(400).json({ error: 'Andika ujumbe au ambatanisha sauti/picha/video.' });
    }
    if (cleanMediaType !== 'none' && (!mediaUrl || !isSafeMediaUrl(mediaUrl))) {
      return res.status(400).json({ error: 'Kiambatanisho cha media si sahihi.' });
    }

    let replyPreview: ChatMessage['replyPreview'];
    if (replyToId) {
      const orig = store.messages.find((m) => m.id === replyToId && m.roomId === room.id);
      if (orig) {
        replyPreview = {
          senderName: orig.senderName,
          text: orig.deleted ? 'Ujumbe umefutwa' : orig.text || `[${orig.mediaType}]`,
        };
      }
    }

    const msg: ChatMessage = {
      id: makeId('msg'),
      roomId: room.id,
      senderId: user.id,
      senderName: user.role === 'admin' ? 'Admin ZOM' : user.businessName || user.fullName,
      senderRole: user.role,
      text: cleanText,
      mediaType: cleanMediaType,
      mediaUrl: cleanMediaType !== 'none' ? mediaUrl : undefined,
      replyToId,
      replyPreview,
      pinned: false,
      deleted: false,
      reactions: {},
      readBy: [user.id],
      createdAt: nowIso(),
    };

    store.messages.push(msg);
    if (store.messages.length > 2000) {
      store.messages = store.messages.slice(-2000);
    }
    saveStore(store);

    broadcastAll('chat:message_created', msg, (c) => {
      if (room.type === 'public_zom') return true;
      if (room.type === 'merchants_only') return c.role === 'merchant' || c.role === 'admin';
      return c.role === 'admin' || room.participants.includes(c.userId);
    });

    if (room.type === 'direct') {
      const recipientId = room.participants.find((id) => id !== user.id);
      if (recipientId) {
        pushNotification(
          recipientId,
          'notification',
          `Ujumbe Mpya Kutoka ${msg.senderName}`,
          cleanText || 'Amekutumia sauti/picha/video.',
          'chat',
          room.id
        );
      }
    }

    return res.status(201).json({ message: msg });
  });

  app.patch('/api/chats/:roomId/messages/:messageId', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const room = store.rooms.find((r) => r.id === req.params.roomId);
    if (!room) return res.status(404).json({ error: 'Chumba hakikupatikana.' });
    if (room.type === 'merchants_only' && user.role !== 'merchant' && user.role !== 'admin') {
      return res.status(403).json({ error: 'Hairuhusiwi.' });
    }
    const msg = store.messages.find((m) => m.id === req.params.messageId && m.roomId === room.id);
    if (!msg) return res.status(404).json({ error: 'Ujumbe haukupatikana.' });

    const { action, emoji } = req.body as { action: 'delete' | 'pin' | 'react'; emoji?: string };
    if (action === 'delete') {
      if (user.role !== 'admin' && msg.senderId !== user.id) {
        return res.status(403).json({ error: 'Unaweza kufuta ujumbe wako pekee.' });
      }
      msg.deleted = true;
      msg.text = 'Ujumbe huu umefutwa';
      msg.mediaType = 'none';
      msg.mediaUrl = undefined;
    } else if (action === 'pin') {
      msg.pinned = !msg.pinned;
    } else if (action === 'react' && emoji) {
      const safeEmoji = emoji.slice(0, 8);
      const list = msg.reactions[safeEmoji] || [];
      if (list.includes(user.id)) {
        msg.reactions[safeEmoji] = list.filter((id) => id !== user.id);
        if (msg.reactions[safeEmoji].length === 0) delete msg.reactions[safeEmoji];
      } else {
        msg.reactions[safeEmoji] = [...list, user.id];
      }
    }
    saveStore(store);

    broadcastAll('chat:message_updated', msg, (c) => {
      if (room.type === 'public_zom') return true;
      if (room.type === 'merchants_only') return c.role === 'merchant' || c.role === 'admin';
      return c.role === 'admin' || room.participants.includes(c.userId);
    });
    return res.json({ message: msg });
  });

  app.post('/api/chats/:roomId/read', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const room = store.rooms.find((r) => r.id === req.params.roomId);
    if (!room) return res.status(404).json({ error: 'Chumba hakikupatikana.' });
    if (room.type === 'merchants_only' && user.role !== 'merchant' && user.role !== 'admin') {
      return res.status(403).json({ error: 'Hairuhusiwi.' });
    }
    if (room.type === 'direct' && user.role !== 'admin' && !room.participants.includes(user.id)) {
      return res.status(403).json({ error: 'Hairuhusiwi.' });
    }

    const updatedIds: string[] = [];
    for (const msg of store.messages) {
      if (msg.roomId !== room.id || msg.senderId === user.id || msg.deleted) continue;
      msg.readBy = msg.readBy || [];
      if (!msg.readBy.includes(user.id)) {
        msg.readBy.push(user.id);
        updatedIds.push(msg.id);
      }
    }
    if (updatedIds.length > 0) {
      saveStore(store);
      broadcastAll(
        'chat:read',
        { roomId: room.id, readerId: user.id, messageIds: updatedIds },
        (c) => {
          if (room.type === 'public_zom') return true;
          if (room.type === 'merchants_only') return c.role === 'merchant' || c.role === 'admin';
          return c.role === 'admin' || room.participants.includes(c.userId);
        }
      );
    }
    return res.json({ ok: true, messageIds: updatedIds });
  });

  // --- Reports ---
  app.post('/api/reports', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const { merchantId, orderId, reason, details } = req.body as {
      merchantId?: string;
      orderId?: string;
      reason?: string;
      details?: string;
    };
    const merch = store.merchants.find((m) => m.id === merchantId);
    if (!merch) return res.status(404).json({ error: 'Mfanyabiashara hakupatikana.' });
    if (!reason || !details) {
      return res.status(400).json({ error: 'Eleza sababu na changamoto uliyopata.' });
    }
    const ts = nowIso();
    const report: ReportItem = {
      id: makeId('rep'),
      reporterId: user.id,
      reporterName: user.fullName,
      reporterPhone: user.phone,
      merchantId: merch.id,
      merchantName: merch.businessName,
      orderId,
      reason: reason.trim().slice(0, 120),
      details: details.trim().slice(0, 1500),
      status: 'open',
      createdAt: ts,
      updatedAt: ts,
    };
    store.reports.unshift(report);
    saveStore(store);

    const adminUser = store.users.find((u) => u.role === 'admin');
    if (adminUser) {
      pushNotification(
        adminUser.id,
        'notification',
        `Ripoti Mpya Dhidi ya ${merch.businessName}`,
        `${user.fullName} ameripoti: ${report.reason}`,
        'admin'
      );
      broadcastAll('report:created', report, (c) => c.role === 'admin');
    }
    return res.status(201).json({ report });
  });

  // --- Notifications Read & Delete ---
  app.patch('/api/notifications/:id/read', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const ntf = store.notifications.find((n) => n.id === req.params.id && n.userId === user.id);
    if (!ntf) return res.status(404).json({ error: 'Taarifa haikupatikana.' });
    ntf.read = true;
    saveStore(store);
    return res.json({ notification: ntf });
  });

  app.delete('/api/notifications/:id', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const idx = store.notifications.findIndex((n) => n.id === req.params.id && n.userId === user.id);
    if (idx === -1) return res.status(404).json({ error: 'Taarifa haikupatikana.' });
    store.notifications.splice(idx, 1);
    saveStore(store);
    return res.json({ ok: true });
  });

  // --- Live Session (Admin Only Start/Stop: Device Camera OR External Link) ---
  app.post('/api/live/start', requireAdmin, (req, res) => {
    const admin = (req as Request & { currentUser: StoredUser }).currentUser;
    const { title, description, mode, externalUrl } = req.body as {
      title?: string;
      description?: string;
      mode?: 'device' | 'link';
      externalUrl?: string;
    };
    const cleanMode: 'device' | 'link' = mode === 'link' ? 'link' : 'device';
    if (cleanMode === 'link' && (!externalUrl || !isValidExternalHttpUrl(externalUrl))) {
      return res.status(400).json({ error: 'Weka link halali ya Live (https://...).' });
    }

    const ts = nowIso();
    const session: LiveSession = {
      id: makeId('live'),
      hostId: admin.id,
      hostName: 'Admin ZOM',
      title: (title || 'Zanzibar Online Market Live').trim().slice(0, 140),
      description: (description || 'Matangazo ya moja kwa moja kwa wafanyabiashara na wateja wa ZOM.').trim().slice(0, 400),
      mode: cleanMode,
      externalUrl: cleanMode === 'link' ? externalUrl?.trim() : undefined,
      active: true,
      viewerIds: [],
      comments: [],
      createdAt: ts,
      updatedAt: ts,
    };
    store.liveSession = session;
    saveStore(store);
    broadcastAll('live:updated', session);

    for (const u of store.users) {
      if (u.id !== admin.id && u.status === 'active') {
        pushNotification(
          u.id,
          'notification',
          'ZOM Iko Live Sasa!',
          `${session.title} — Jiunge kwenye sehemu ya Live kuona matangazo moja kwa moja.`,
          'live'
        );
      }
    }
    return res.json({ liveSession: session });
  });

  app.post('/api/live/stop', requireAdmin, (_req, res) => {
    if (store.liveSession) {
      store.liveSession.active = false;
      store.liveSession.updatedAt = nowIso();
      saveStore(store);
      broadcastAll('live:updated', store.liveSession);
    }
    return res.json({ liveSession: store.liveSession });
  });

  app.post('/api/live/comment', requireAuth, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    if (!store.liveSession || !store.liveSession.active) {
      return res.status(400).json({ error: 'Hakuna Live inayoendelea kwa sasa.' });
    }
    const { text } = req.body as { text?: string };
    if (!text || !text.trim()) return res.status(400).json({ error: 'Andika ujumbe.' });
    const comment = {
      id: makeId('lc'),
      userId: user.id,
      userName: user.role === 'admin' ? 'Admin ZOM' : user.businessName || user.fullName,
      userRole: user.role,
      text: text.trim().slice(0, 300),
      createdAt: nowIso(),
    };
    store.liveSession.comments.push(comment);
    if (store.liveSession.comments.length > 100) {
      store.liveSession.comments = store.liveSession.comments.slice(-100);
    }
    saveStore(store);
    broadcastAll('live:comment', comment);
    return res.status(201).json({ comment });
  });

  // --- Admin Endpoints ---
  app.patch('/api/admin/merchants/:id/status', requireAdmin, (req, res) => {
    const merch = store.merchants.find((m) => m.id === req.params.id);
    if (!merch) return res.status(404).json({ error: 'Mfanyabiashara hakupatikana.' });
    const { status } = req.body as { status?: 'pending' | 'approved' | 'blocked' };
    if (!status || !['pending', 'approved', 'blocked'].includes(status)) {
      return res.status(400).json({ error: 'Hali si sahihi.' });
    }
    merch.status = status;
    merch.updatedAt = nowIso();

    const owner = store.users.find((u) => u.id === merch.ownerId);
    if (owner) {
      owner.status = status === 'approved' ? 'active' : status === 'blocked' ? 'blocked' : 'pending';
      owner.updatedAt = merch.updatedAt;
    }
    saveStore(store);

    if (owner) {
      pushNotification(
        owner.id,
        'sms',
        status === 'approved' ? 'Usajili Umekubaliwa!' : 'Taarifa ya Akaunti ZOM',
        status === 'approved'
          ? `Hongera! Biashara yako ${merch.businessName} imethibitishwa na Admin. Sasa unaweza kuongeza bidhaa na video.`
          : `Hali ya akaunti yako imebadilishwa kuwa: ${status}.`,
        'account'
      );
      broadcastAll(
        'merchant:status_updated',
        { user: sanitizeUser(owner), merchant: merch },
        (c) => c.userId === owner.id || c.role === 'admin'
      );
    }
    broadcastAll('store:refresh', { reason: 'merchant_status' });
    return res.json({ merchant: merch, user: owner ? sanitizeUser(owner) : null });
  });

  app.patch('/api/admin/merchants/:id/controls', requireAdmin, (req, res) => {
    const merch = store.merchants.find((m) => m.id === req.params.id);
    if (!merch) return res.status(404).json({ error: 'Mfanyabiashara hakupatikana.' });
    const { featuredByAdmin, billingLocked, status } = req.body as {
      featuredByAdmin?: boolean;
      billingLocked?: boolean;
      status?: 'pending' | 'approved' | 'blocked';
    };

    const ts = nowIso();
    if (typeof featuredByAdmin === 'boolean') merch.featuredByAdmin = featuredByAdmin;
    if (typeof billingLocked === 'boolean') merch.billingLocked = billingLocked;
    if (status && ['pending', 'approved', 'blocked'].includes(status)) merch.status = status;
    merch.updatedAt = ts;

    const owner = store.users.find((u) => u.id === merch.ownerId);
    if (owner) {
      owner.featuredByAdmin = merch.featuredByAdmin;
      owner.billingLocked = merch.billingLocked;
      if (status) {
        owner.status = status === 'approved' ? 'active' : status === 'blocked' ? 'blocked' : 'pending';
      }
      owner.updatedAt = ts;
    }

    for (const p of store.products) {
      if (p.merchantId === merch.id) {
        p.featuredByAdmin = merch.featuredByAdmin;
      }
    }

    saveStore(store);

    if (owner && typeof billingLocked === 'boolean') {
      pushNotification(
        owner.id,
        'sms',
        billingLocked ? 'Duka Limefungiwa kwa Malipo ya Mwezi' : 'Duka Limefunguliwa Tena!',
        billingLocked
          ? `Biashara yako ${merch.businessName} imefungiwa kwa muda hadi ukamilishe malipo ya huduma ya mwezi. Bidhaa na video zako hazitaonekana sokoni hadi zifunguliwe.`
          : `Asante! Malipo yako yamethibitishwa na biashara yako ${merch.businessName} imefunguliwa tena sokoni.`,
        'account'
      );
    }

    broadcastAll('store:refresh', { reason: 'merchant_controls', merchantId: merch.id });
    return res.json({ merchant: merch, user: owner ? sanitizeUser(owner) : null });
  });

  app.patch('/api/admin/drivers/:id/status', requireAdmin, (req, res) => {
    const driver = store.users.find((u) => u.id === req.params.id && u.role === 'driver');
    if (!driver) return res.status(404).json({ error: 'Dereva hakupatikana.' });
    const { status } = req.body as { status?: 'active' | 'pending' | 'blocked' };
    if (!status || !['active', 'pending', 'blocked'].includes(status)) {
      return res.status(400).json({ error: 'Hali si sahihi.' });
    }
    driver.status = status;
    driver.updatedAt = nowIso();
    saveStore(store);

    pushNotification(
      driver.id,
      'sms',
      status === 'active' ? 'Akaunti ya Dereva Imethibitishwa!' : 'Taarifa ya Akaunti ya Dereva',
      status === 'active'
        ? `Hongera ${driver.fullName}! Sasa unaonekana kwa wateja na wafanyabiashara kwa kazi za delivery (${driver.vehicleType}).`
        : `Hali ya akaunti yako ya udereva imebadilishwa kuwa: ${status}.`,
      'delivery'
    );

    broadcastAll('store:refresh', { reason: 'driver_status' });
    return res.json({ driver: sanitizeDriver(driver) });
  });

  app.post('/api/admin/promo-ads', requireAdmin, (req, res) => {
    const { title, subtitle, kind, mediaUrl, posterUrl, linkedProductId, externalUrl, ctaLabel } = req.body as {
      title?: string;
      subtitle?: string;
      kind?: 'image' | 'video';
      mediaUrl?: string;
      posterUrl?: string;
      linkedProductId?: string;
      externalUrl?: string;
      ctaLabel?: string;
    };

    if (!title || !subtitle) {
      return res.status(400).json({ error: 'Jaza kichwa na maelezo ya tangazo.' });
    }
    const cleanKind: 'image' | 'video' = kind === 'video' ? 'video' : 'image';

    const cleanMedia =
      mediaUrl && isSafeMediaUrl(mediaUrl)
        ? mediaUrl
        : '/src/assets/images/hero_zom_marketplace_1797259721578.jpg';

    const ad: PromoAd = {
      id: makeId('promo'),
      title: title.trim().slice(0, 100),
      subtitle: subtitle.trim().slice(0, 240),
      kind: cleanKind,
      mediaUrl: cleanMedia,
      posterUrl: posterUrl && isSafeMediaUrl(posterUrl) ? posterUrl : undefined,
      linkedProductId: linkedProductId || undefined,
      externalUrl: externalUrl && isValidExternalHttpUrl(externalUrl) ? externalUrl.trim() : undefined,
      ctaLabel: ctaLabel ? ctaLabel.trim().slice(0, 40) : undefined,
      active: true,
      createdAt: nowIso(),
    };
    store.promoAds.unshift(ad);
    saveStore(store);

    broadcastAll('promo:updated', store.promoAds);

    for (const u of store.users) {
      if (u.role !== 'admin' && u.status === 'active') {
        pushNotification(
          u.id,
          'notification',
          ad.kind === 'video' ? `Video Mpya ya Tangazo: ${ad.title}` : `Tangazo Jipya Kutoka Admin ZOM: ${ad.title}`,
          ad.subtitle,
          ad.kind === 'video' ? 'video' : 'home'
        );
      }
    }

    return res.status(201).json({ promoAd: ad });
  });

  app.delete('/api/admin/promo-ads/:id', requireAdmin, (req, res) => {
    const idx = store.promoAds.findIndex((a) => a.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Tangazo halikupatikana.' });
    const removed = store.promoAds[idx];
    store.promoAds.splice(idx, 1);
    markDeletedIds([removed.id]);
    saveStore(store);
    broadcastAll('promo:updated', store.promoAds);
    return res.json({ ok: true });
  });

  // Bulk delete a merchant's products, videos, or all content
  app.delete('/api/admin/merchants/:id/content', requireAdmin, (req, res) => {
    const merch = store.merchants.find((m) => m.id === req.params.id || m.ownerId === req.params.id);
    const targetMerchantId = merch ? merch.id : req.params.id;
    const targetOwnerId = merch ? merch.ownerId : req.params.id;
    const scope = String(req.query.scope || req.body?.scope || 'all');

    let removedProducts = 0;
    let removedVideos = 0;
    const deletedIds: string[] = [];

    if (scope === 'products' || scope === 'all') {
      const matchingProdIds = new Set(
        store.products
          .filter((p) => p.merchantId === targetMerchantId || p.ownerId === targetOwnerId)
          .map((p) => p.id)
      );
      removedProducts = matchingProdIds.size;
      deletedIds.push(...Array.from(matchingProdIds));
      store.products = store.products.filter((p) => !matchingProdIds.has(p.id));
      const linkedVids = store.videos.filter((v) => matchingProdIds.has(v.productId)).map((v) => v.id);
      if (linkedVids.length > 0) {
        removedVideos += linkedVids.length;
        deletedIds.push(...linkedVids);
        store.videos = store.videos.filter((v) => !matchingProdIds.has(v.productId));
      }
    }

    if (scope === 'videos' || scope === 'all') {
      const matchingVidIds = store.videos
        .filter((v) => v.merchantId === targetMerchantId || v.ownerId === targetOwnerId)
        .map((v) => v.id);
      removedVideos += matchingVidIds.length;
      deletedIds.push(...matchingVidIds);
      const vidSet = new Set(matchingVidIds);
      store.videos = store.videos.filter((v) => !vidSet.has(v.id));
    }

    markDeletedIds(deletedIds);
    saveStore(store);
    broadcastAll('store:refresh', { reason: 'admin_bulk_delete', merchantId: targetMerchantId });
    return res.json({ ok: true, removedProducts, removedVideos });
  });

  // Reset entire store to empty (keep Admin account, credentials, and Google Sheets config)
  app.post('/api/admin/reset-store', requireAdmin, (_req, res) => {
    const fresh = createInitialSeedStore();
    fresh.sessionSecret = store.sessionSecret || fresh.sessionSecret;
    fresh.adminPasscodeHash = store.adminPasscodeHash;
    fresh.sheetsExecUrl = store.sheetsExecUrl;
    fresh.sheetsSyncKey = store.sheetsSyncKey;
    const existingAdmin = store.users.find((u) => u.role === 'admin');
    if (existingAdmin) {
      fresh.users = [existingAdmin];
    }
    const allIds = [
      ...store.users.filter((u) => u.role !== 'admin').map((u) => u.id),
      ...store.merchants.map((m) => m.id),
      ...store.products.map((p) => p.id),
      ...store.videos.map((v) => v.id),
      ...store.orders.map((o) => o.id),
      ...store.deliveries.map((d) => d.id),
      ...store.promoAds.map((a) => a.id),
      ...store.messages.map((m) => m.id),
    ];
    markDeletedIds(allIds);
    store = fresh;
    saveStore(store);
    broadcastAll('store:refresh', { reason: 'store_reset' });
    return res.json({ ok: true });
  });

  // Google Sheets Configuration & Real-Time Sync Endpoints
  app.get('/api/admin/sheets-config', requireAdmin, (_req, res) => {
    const { execUrl } = getEffectiveSheetsConfig();
    return res.json({
      spreadsheetId: DEFAULT_SPREADSHEET_ID,
      spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${DEFAULT_SPREADSHEET_ID}/edit`,
      execUrl,
      configured: Boolean(execUrl && isAllowedAppsScriptUrl(execUrl)),
      lastSyncedAt: store.sheetsLastSyncedAt || null,
      lastError: store.sheetsLastError || null,
    });
  });

  app.post('/api/admin/sheets-config', requireAdmin, async (req, res) => {
    const { execUrl, syncKey } = req.body as { execUrl?: string; syncKey?: string };
    const cleanUrl = (execUrl || '').trim();
    if (cleanUrl && !isAllowedAppsScriptUrl(cleanUrl)) {
      return res.status(400).json({
        error: 'Weka URL halali ya Google Apps Script Web App (lazima ianze na https://script.google.com/...).',
      });
    }
    store.sheetsExecUrl = cleanUrl;
    if (syncKey !== undefined) {
      store.sheetsSyncKey = syncKey.trim();
    }
    writeStoreToDisk(store);

    if (!cleanUrl) {
      store.sheetsLastSyncedAt = undefined;
      store.sheetsLastError = undefined;
      writeStoreToDisk(store);
      return res.json({ ok: true, configured: false });
    }

    // Initialize sheets & push current store immediately
    try {
      const { syncKey: activeKey } = getEffectiveSheetsConfig();
      const initUrl = new URL(cleanUrl);
      initUrl.searchParams.set('action', 'init');
      if (activeKey) initUrl.searchParams.set('syncKey', activeKey);
      await fetch(initUrl.toString(), { redirect: 'follow' });
    } catch {
      // Proceed to pushAll check
    }
    const pushRes = await pushStoreToGoogleSheets();
    return res.json({
      ok: pushRes.ok,
      configured: true,
      error: pushRes.error,
      lastSyncedAt: store.sheetsLastSyncedAt || null,
    });
  });

  app.post('/api/admin/sheets-sync', requireAdmin, async (req, res) => {
    const { direction } = (req.body || {}) as { direction?: 'push' | 'pull' };
    if (direction === 'pull') {
      const pullRes = await pullFromGoogleSheets();
      return res.json({ ...pullRes, lastSyncedAt: store.sheetsLastSyncedAt || null });
    }
    const pushRes = await pushStoreToGoogleSheets();
    return res.json({ ...pushRes, lastSyncedAt: store.sheetsLastSyncedAt || null });
  });

  app.get('/api/admin/sheets-code', requireAdmin, (_req, res) => {
    try {
      const code = fs.existsSync(CODE_GS_PATH) ? fs.readFileSync(CODE_GS_PATH, 'utf8') : '';
      return res.json({ code, spreadsheetId: DEFAULT_SPREADSHEET_ID });
    } catch {
      return res.status(500).json({ error: 'Imeshindwa kusoma Code.gs.' });
    }
  });

  app.patch('/api/admin/users/:id', requireAdmin, (req, res) => {
    const target = store.users.find((u) => u.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Mtumiaji hakupatikana.' });
    if (target.role === 'admin') return res.status(400).json({ error: 'Huwezi kuhariri akaunti kuu ya Admin hapa.' });

    const {
      fullName,
      phone,
      email,
      location,
      username,
      status,
      businessName,
      businessType,
      tinOrZNumber,
      nidaNumber,
      lipaNumber,
      vehicleType,
      plateNumber,
    } = req.body as Partial<UserAccount>;

    if (fullName) target.fullName = fullName.trim().slice(0, 100);
    if (phone) target.phone = phone.trim().slice(0, 20);
    if (email !== undefined) target.email = email.trim().toLowerCase().slice(0, 150);
    if (location) target.location = location.trim().slice(0, 100);
    if (username) target.username = username.trim().toLowerCase().slice(0, 40);
    if (status && ['active', 'pending', 'blocked'].includes(status)) target.status = status;
    if (businessName !== undefined) target.businessName = businessName.trim().slice(0, 120);
    if (businessType !== undefined) target.businessType = businessType.trim().slice(0, 80);
    if (tinOrZNumber !== undefined) target.tinOrZNumber = tinOrZNumber.trim().slice(0, 60);
    if (nidaNumber !== undefined) target.nidaNumber = nidaNumber.trim().slice(0, 40);
    if (lipaNumber !== undefined) target.lipaNumber = lipaNumber.trim().slice(0, 30);
    if (vehicleType && ['bodaboda', 'bajaji', 'guta'].includes(vehicleType)) target.vehicleType = vehicleType;
    if (plateNumber !== undefined) target.plateNumber = plateNumber.trim().toUpperCase().slice(0, 30);
    target.updatedAt = nowIso();

    const merch = store.merchants.find((m) => m.ownerId === target.id);
    if (merch) {
      merch.fullName = target.fullName;
      merch.phone = target.phone;
      merch.email = target.email;
      merch.location = target.location;
      merch.businessName = target.businessName || merch.businessName;
      merch.businessType = target.businessType || merch.businessType;
      merch.tinOrZNumber = target.tinOrZNumber;
      merch.nidaNumber = target.nidaNumber;
      merch.lipaNumber = target.lipaNumber || merch.lipaNumber;
      merch.status = target.status === 'active' ? 'approved' : target.status === 'blocked' ? 'blocked' : 'pending';
      merch.updatedAt = target.updatedAt;
    }
    saveStore(store);

    broadcastAll(
      'merchant:status_updated',
      { user: sanitizeUser(target), merchant: merch || null },
      (c) => c.userId === target.id || c.role === 'admin'
    );
    broadcastAll('store:refresh', { reason: 'user_updated' });
    return res.json({ user: sanitizeUser(target), merchant: merch || null });
  });

  app.delete('/api/admin/users/:id', requireAdmin, (req, res) => {
    const idx = store.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Mtumiaji hakupatikana.' });
    const target = store.users[idx];
    if (target.role === 'admin') return res.status(400).json({ error: 'Huwezi kufuta akaunti kuu ya Admin.' });

    const removedProdIds = store.products.filter((p) => p.ownerId === target.id).map((p) => p.id);
    const removedVidIds = store.videos.filter((v) => v.ownerId === target.id).map((v) => v.id);
    const removedMerchIds = store.merchants.filter((m) => m.ownerId === target.id).map((m) => m.id);

    store.users.splice(idx, 1);
    store.merchants = store.merchants.filter((m) => m.ownerId !== target.id);
    store.products = store.products.filter((p) => p.ownerId !== target.id);
    store.videos = store.videos.filter((v) => v.ownerId !== target.id);
    markDeletedIds([target.id, ...removedMerchIds, ...removedProdIds, ...removedVidIds]);
    saveStore(store);

    broadcastAll('account:deleted', { userId: target.id });
    broadcastAll('store:refresh', { reason: 'user_deleted' });
    return res.json({ ok: true });
  });

  app.patch('/api/admin/reports/:id', requireAdmin, (req, res) => {
    const report = store.reports.find((r) => r.id === req.params.id);
    if (!report) return res.status(404).json({ error: 'Ripoti haikupatikana.' });
    const { status, adminNote } = req.body as { status?: 'open' | 'resolved'; adminNote?: string };
    if (status) report.status = status;
    if (adminNote !== undefined) report.adminNote = adminNote.trim().slice(0, 500);
    report.updatedAt = nowIso();
    saveStore(store);

    pushNotification(
      report.reporterId,
      'notification',
      `Ripoti Imeshughulikiwa (${report.merchantName})`,
      report.adminNote || 'Admin amepitia na kushughulikia ripoti yako.',
      'notifications'
    );
    return res.json({ report });
  });

  app.delete('/api/admin/reports/:id', requireAdmin, (req, res) => {
    const idx = store.reports.findIndex((r) => r.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Ripoti haikupatikana.' });
    store.reports.splice(idx, 1);
    saveStore(store);
    return res.json({ ok: true });
  });

  app.delete('/api/admin/orders/:id', requireAdmin, (req, res) => {
    const idx = store.orders.findIndex((o) => o.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Oda haikupatikana.' });
    store.orders.splice(idx, 1);
    saveStore(store);
    broadcastAll('store:refresh', { reason: 'order_deleted' });
    return res.json({ ok: true });
  });

  app.delete('/api/admin/deliveries/:id', requireAdmin, (req, res) => {
    const idx = store.deliveries.findIndex((d) => d.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Delivery haikupatikana.' });
    store.deliveries.splice(idx, 1);
    saveStore(store);
    broadcastAll('store:refresh', { reason: 'delivery_deleted' });
    return res.json({ ok: true });
  });

  app.post('/api/admin/broadcast', requireAdmin, (req, res) => {
    const { title, body, audience, channel } = req.body as {
      title?: string;
      body?: string;
      audience?: 'all' | 'merchants' | 'customers' | 'drivers';
      channel?: 'notification' | 'sms';
    };
    if (!title || !body) return res.status(400).json({ error: 'Weka kichwa na ujumbe.' });
    const targets = store.users.filter((u) => {
      if (u.role === 'admin' || u.status === 'blocked') return false;
      if (audience === 'merchants') return u.role === 'merchant';
      if (audience === 'customers') return u.role === 'customer';
      if (audience === 'drivers') return u.role === 'driver';
      return true;
    });
    for (const u of targets) {
      pushNotification(u.id, channel || 'sms', title, body, 'notifications');
    }
    return res.json({ sentCount: targets.length });
  });

  // --- HTTP & WebSocket Server ---
  const hmrDisabled = process.env.DISABLE_HMR === 'true';
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/', 'http://localhost');
    let token = url.searchParams.get('token');
    if (!token && req.headers.cookie) {
      const found = req.headers.cookie
        .split(';')
        .map((c) => c.trim())
        .find((c) => c.startsWith('zom_session='));
      if (found) token = decodeURIComponent(found.slice('zom_session='.length));
    }
    const decoded = token ? verifySessionToken(token) : null;
    if (!decoded) {
      ws.close(4001, 'Unauthorized');
      return;
    }
    const user = store.users.find((u) => u.id === decoded.uid);
    if (!user || user.status === 'blocked') {
      ws.close(4003, 'Forbidden');
      return;
    }

    const clientInfo: ConnectedClient = { ws, userId: user.id, role: user.role };
    clients.add(clientInfo);

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(String(raw)) as { event: string; payload: Record<string, unknown> };
        if (parsed.event === 'call:start') {
          const { callId, roomId, roomTitle, isGroupCall, kind, targetUserId } = parsed.payload as {
            callId: string;
            roomId: string;
            roomTitle: string;
            isGroupCall: boolean;
            kind: CallKind;
            targetUserId?: string;
          };
          if (isGroupCall && clientInfo.role !== 'admin') {
            ws.send(
              JSON.stringify({
                event: 'call:error',
                payload: { message: 'Kwenye magroup ni Admin pekee ndiye anaweza kuanzisha simu au video call.' },
              })
            );
            return;
          }
          const caller = store.users.find((u) => u.id === clientInfo.userId);
          if (!caller) return;
          const callPayload = {
            callId,
            roomId,
            roomTitle,
            isGroupCall,
            kind,
            callerId: caller.id,
            callerName: caller.role === 'admin' ? 'Admin ZOM' : caller.businessName || caller.fullName,
            callerRole: caller.role,
            targetUserId,
          };
          broadcastAll('call:incoming', callPayload, (c) => {
            if (c.userId === caller.id) return false;
            if (!isGroupCall && targetUserId) return c.userId === targetUserId;
            if (roomId === 'zom_merchants') return c.role === 'merchant' || c.role === 'admin';
            return true;
          });
        } else if (parsed.event === 'call:signal') {
          const { targetUserId, roomId, isGroupCall } = parsed.payload as {
            targetUserId?: string;
            roomId?: string;
            isGroupCall?: boolean;
          };
          broadcastAll(
            'call:signal',
            { ...parsed.payload, fromUserId: clientInfo.userId },
            (c) => {
              if (c.userId === clientInfo.userId) return false;
              if (targetUserId) return c.userId === targetUserId;
              if (isGroupCall && roomId === 'zom_merchants') return c.role === 'merchant' || c.role === 'admin';
              return true;
            }
          );
        } else if (parsed.event === 'call:end') {
          const { targetUserId, callId } = parsed.payload as { targetUserId?: string; callId: string };
          broadcastAll(
            'call:ended',
            { callId, fromUserId: clientInfo.userId },
            (c) => (targetUserId ? c.userId === targetUserId || c.userId === clientInfo.userId : c.userId !== clientInfo.userId)
          );
        } else if (parsed.event === 'live:signal') {
          const { targetUserId } = parsed.payload as { targetUserId?: string };
          broadcastAll(
            'live:signal',
            { ...parsed.payload, fromUserId: clientInfo.userId },
            (c) => (targetUserId ? c.userId === targetUserId : c.userId !== clientInfo.userId)
          );
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('close', () => {
      clients.delete(clientInfo);
    });
  });

  // --- Vite Dev Middleware or Production Static ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: hmrDisabled ? false : { server },
        ws: hmrDisabled ? false : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
      return;
    }
    const isViteHmr = req.headers['sec-websocket-protocol'] === 'vite-hmr';
    if (process.env.NODE_ENV === 'production' || hmrDisabled || !isViteHmr) {
      socket.destroy();
    }
  });

  // Background <5s Google Sheets two-way sync loop (4s interval)
  setInterval(() => {
    const { execUrl } = getEffectiveSheetsConfig();
    if (execUrl && isAllowedAppsScriptUrl(execUrl)) {
      pullFromGoogleSheets().catch(() => {});
    }
  }, 4000);

  const PORT = Number(process.env.PORT || 3000);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Zanzibar Online Market (ZOM) server running on port ${PORT}`);
    const { execUrl } = getEffectiveSheetsConfig();
    if (execUrl && isAllowedAppsScriptUrl(execUrl)) {
      pullFromGoogleSheets()
        .then((res) => {
          if (res.ok && res.remoteEmpty) {
            return pushStoreToGoogleSheets();
          }
        })
        .catch(() => {});
    }
  });
}

startServer();
