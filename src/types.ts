export type UserRole = 'customer' | 'merchant' | 'driver' | 'admin';
export type AccountStatus = 'active' | 'pending' | 'blocked';
export type SizeType = 'mm' | 'urefu' | 'uzito' | 'kiatu' | 'kawaida';
export type MediaType = 'none' | 'image' | 'video' | 'voice';
export type RoomType = 'public_zom' | 'merchants_only' | 'direct';
export type CallKind = 'voice' | 'video';
export type VehicleType = 'bodaboda' | 'bajaji' | 'guta';

export const ZOM_LOGO_URL = '/assets/aistudio/file_000000008ab082109f74f804e6bdaed7_a32a7154.jpg';
export const ZOM_HERO_URL = '/src/assets/images/zanzibar_stonetown_waterfront_1797275415849.jpg';
export const ZOM_GROUP_AVATAR_PUBLIC = ZOM_LOGO_URL;
export const ZOM_GROUP_AVATAR_MERCHANTS = '/src/assets/images/zanzibar_spice_market_hero_1797275417685.jpg';

export const CURATED_WELCOME_PHOTOS = [
  {
    src: '/src/assets/images/zanzibar_stonetown_waterfront_1797275415849.jpg',
    caption: 'Stone Town & Bahari',
  },
  {
    src: '/src/assets/images/zanzibar_spice_market_hero_1797275417685.jpg',
    caption: 'Soko la Viungo',
  },
  {
    src: '/src/assets/images/zanzibar_nungwi_dhow_coast_1797275419149.jpg',
    caption: 'Pwani ya Zanzibar',
  },
] as const;

export const PRODUCT_CATEGORIES = [
  'Viungo & Chakula',
  'Mavazi & Kanzu',
  'Viatu & Makubadhi',
  'Elektroniki & Simu',
  'Urembo & Mafuta',
  'Samani & Nyumbani',
  'Huduma & Vinginevyo',
] as const;

export const ZANZIBAR_LOCATIONS = [
  'Stone Town (Mji Mkongwe)',
  'Michenzani',
  'Fuoni',
  'Chukwani',
  'Bububu',
  'Mbweni',
  'Mpendae',
  'Nungwi',
  'Paje',
  'Kendwa',
  'Wete (Pemba)',
  'Chake Chake (Pemba)',
] as const;

export const MOBILE_MONEY_NETWORKS = [
  'Mixx by Yas (Tigo Pesa)',
  'M-Pesa (Vodacom)',
  'Airtel Money',
  'Halopesa',
  'Zantel EzyPesa',
  'AzamPesa',
  'Benki / Nyingine',
] as const;

export const VEHICLE_LABELS: Record<VehicleType, string> = {
  bodaboda: 'Bodaboda (Pikipiki)',
  bajaji: 'Bajaji',
  guta: 'Guta (Mzigo Mkubwa)',
};

export const SIZE_TYPE_LABELS: Record<SizeType, string> = {
  mm: 'Milimita (mm)',
  urefu: 'Urefu (cm / m)',
  uzito: 'Uzito (g / kg)',
  kiatu: 'Size ya Kiatu',
  kawaida: 'Ukubwa (S / M / L / XL)',
};

export const PICTURE_PASSWORD_TILES = [
  { id: 'karafuu', label: 'Karafuu', emoji: '🌿' },
  { id: 'jahazi', label: 'Jahazi', emoji: '⛵' },
  { id: 'mnazi', label: 'Mnazi', emoji: '🌴' },
  { id: 'kanzu', label: 'Kofia', emoji: '🧢' },
  { id: 'simu', label: 'Simu', emoji: '📱' },
  { id: 'viatu', label: 'Viatu', emoji: '👞' },
  { id: 'bahari', label: 'Bahari', emoji: '🌊' },
  { id: 'nyota', label: 'Nyota', emoji: '⭐' },
  { id: 'ufunguo', label: 'Ufunguo', emoji: '🔑' },
] as const;

export const FIELD_LIMITS = {
  idPattern: /^[a-zA-Z0-9_\-]+$/,
  usernameMax: 40,
  fullNameMax: 100,
  locationMax: 100,
  businessNameMax: 120,
  productNameMax: 120,
  descriptionMax: 1000,
  messageTextMax: 2000,
  reportDetailsMax: 1500,
} as const;

export interface LipaAccount {
  id: string;
  lipaNumber: string;
  accountName: string;
  network: string;
}

export interface UserAccount {
  id: string;
  role: UserRole;
  username: string;
  fullName: string;
  phone: string;
  email?: string;
  location: string;
  status: AccountStatus;
  avatarUrl?: string;
  hasPicturePassword?: boolean;
  billingLocked?: boolean;
  createdAt: string;
  updatedAt: string;
  // Merchant specific fields
  merchantId?: string;
  businessName?: string;
  businessLicense?: string;
  tinOrZNumber?: string;
  nidaNumber?: string;
  businessType?: string;
  lipaNumber?: string;
  lipaAccounts?: LipaAccount[];
  featuredByAdmin?: boolean;
  // Driver specific fields
  vehicleType?: VehicleType;
  plateNumber?: string;
}

export interface MerchantPublic {
  id: string;
  ownerId: string;
  fullName: string;
  businessName: string;
  businessType: string;
  location: string;
  lipaNumber: string;
  lipaAccounts?: LipaAccount[];
  phone: string;
  status: 'pending' | 'approved' | 'blocked';
  featuredByAdmin?: boolean;
  billingLocked?: boolean;
  avatarUrl?: string;
  email?: string;
  businessLicense?: string;
  tinOrZNumber?: string;
  nidaNumber?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DriverPublic {
  id: string;
  fullName: string;
  phone: string;
  location: string;
  vehicleType: VehicleType;
  plateNumber: string;
  avatarUrl?: string;
  status: AccountStatus;
  nidaNumber?: string;
  createdAt: string;
}

export interface Product {
  id: string;
  merchantId: string;
  ownerId: string;
  merchantName: string;
  merchantLocation: string;
  merchantLipaNumber: string;
  merchantLipaAccounts?: LipaAccount[];
  merchantPhone: string;
  name: string;
  category: string;
  description: string;
  sizeType: SizeType;
  sizeValue: string;
  priceTzs: number;
  profitTzs?: number;
  profitPeriod?: string;
  imageUrl: string;
  active: boolean;
  featuredByAdmin?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VideoComment {
  id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  text: string;
  createdAt: string;
}

export interface ProductVideo {
  id: string;
  merchantId: string;
  ownerId: string;
  merchantName: string;
  productId: string;
  productName: string;
  productCategory?: string;
  productPriceTzs: number;
  title: string;
  videoUrl: string;
  posterUrl: string;
  likesCount: number;
  likedBy?: string[];
  comments?: VideoComment[];
  boostedByAdmin?: boolean;
  viewsCount?: number;
  createdAt: string;
}

export interface Order {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerLocation: string;
  merchantId: string;
  merchantOwnerId: string;
  merchantName: string;
  lipaNumber: string;
  lipaNetwork?: string;
  merchantPhone: string;
  productId: string;
  productName: string;
  productCategory?: string;
  productImage: string;
  selectedSize: string;
  quantity: number;
  unitPriceTzs: number;
  totalTzs: number;
  paymentStatus: 'pending_payment' | 'paid_confirmed';
  deliveryStatus: 'preparing' | 'on_the_way' | 'delivered';
  deliveryEta: string;
  receiptNumber: string;
  paymentNote?: string;
  createdAt: string;
  updatedAt: string;
}

export type DeliveryWorkflowStatus =
  | 'requested'
  | 'driver_quoted'
  | 'customer_countered'
  | 'accepted'
  | 'picked_up'
  | 'delivered'
  | 'cancelled';

export interface DeliveryItem {
  id: string;
  deliveryCode: string;
  orderId?: string;
  receiptNumber?: string;
  requesterId: string;
  requesterRole: UserRole;
  customerId: string;
  customerName: string;
  customerPhone: string;
  merchantId?: string;
  merchantOwnerId?: string;
  merchantName?: string;
  driverId: string;
  driverSnapshot: {
    id: string;
    fullName: string;
    phone: string;
    vehicleType: VehicleType;
    plateNumber: string;
    avatarUrl?: string;
    location: string;
  };
  vehicleType: VehicleType;
  pickupLocation: string;
  dropoffLocation: string;
  cargoSummary: string;
  status: DeliveryWorkflowStatus;
  driverProposedFeeTzs?: number;
  customerCounterFeeTzs?: number;
  agreedFeeTzs?: number;
  driverPaid: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PromoAd {
  id: string;
  title: string;
  subtitle: string;
  kind: 'image' | 'video';
  mediaUrl: string;
  posterUrl?: string;
  linkedProductId?: string;
  externalUrl?: string;
  ctaLabel?: string;
  active: boolean;
  createdAt: string;
}

export interface WalletEntry {
  id: string;
  merchantId: string;
  ownerId: string;
  orderId: string;
  receiptNumber: string;
  productName: string;
  quantity: number;
  amountTzs: number;
  profitTzs: number;
  createdAt: string;
}

export interface ChatRoom {
  id: string;
  type: RoomType;
  title: string;
  subtitle: string;
  avatarUrl?: string;
  participants: string[];
  createdAt: string;
}

export interface ChatReaction {
  emoji: string;
  userIds: string[];
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  mediaType: MediaType;
  mediaUrl?: string;
  replyToId?: string;
  replyPreview?: {
    senderName: string;
    text: string;
  };
  pinned: boolean;
  deleted: boolean;
  reactions: Record<string, string[]>;
  readBy?: string[];
  createdAt: string;
}

export interface ReportItem {
  id: string;
  reporterId: string;
  reporterName: string;
  reporterPhone: string;
  merchantId: string;
  merchantName: string;
  orderId?: string;
  reason: string;
  details: string;
  status: 'open' | 'resolved';
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  channel: 'notification' | 'sms';
  title: string;
  body: string;
  read: boolean;
  targetTab?: string;
  targetId?: string;
  createdAt: string;
}

export interface LiveSession {
  id: string;
  hostId: string;
  hostName: string;
  title: string;
  description: string;
  mode: 'device' | 'link';
  externalUrl?: string;
  active: boolean;
  viewerIds: string[];
  comments: Array<{
    id: string;
    userId: string;
    userName: string;
    userRole: UserRole;
    text: string;
    createdAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface IncomingCallPayload {
  callId: string;
  roomId: string;
  roomTitle: string;
  isGroupCall: boolean;
  kind: CallKind;
  callerId: string;
  callerName: string;
  callerRole: UserRole;
  targetUserId?: string;
}
