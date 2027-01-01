export type Role = 'superadmin' | 'admin' | 'warehouse' | 'finance' | 'supervisor' | 'salesman';

export interface Base {
  id: string;
  createdAt: string;
  updatedAt?: string;
  deletedAt?: string | null;
}

export interface User extends Base {
  name: string;
  username: string;
  passwordHash: string;
  role: Role;
  phone: string;
  active: boolean;
}

export interface Product extends Base {
  sku: string;
  brand: string;
  variant: string;
  description: string;
  pricePerPack: number;
  pricePerSlop: number;
  baseUnit: string;
  basePerPack: number;
  packPerSlop: number;
  active: boolean;
}

export interface Territory extends Base {
  code: string;
  name: string;
  description: string;
  lat: number;
  lng: number;
}

export interface Salesman extends Base {
  userId: string;
  name: string;
  username: string;
  phone: string;
  address: string;
  territoryId: string;
  dailyTargetSlop: number;
  active: boolean;
}

export type OutletStatus = 'Aktif' | 'Diarsipkan';

export interface Outlet extends Base {
  code: string;
  photoId?: string | null;
  name: string;
  owner: string;
  phone: string;
  address: string;
  lat: number;
  lng: number;
  salesmanId: string;
  territoryId: string;
  status: OutletStatus;
  registeredAt: string;
  notes: string;
  archivedAt?: string | null;
}

export interface StockBalance extends Base {
  productId: string;
  qtyPack: number;
}

export interface SalesmanStock extends Base {
  salesmanId: string;
  productId: string;
  qtyPack: number;
}

export type MovementType = 'PRODUCTION_RECEIVE' | 'STOCK_ISSUE' | 'SALE_DEDUCTION' | 'STOCK_RETURN' | 'ADJUSTMENT';

export interface Movement extends Base {
  ts: string;
  date: string;
  type: MovementType;
  productId: string;
  location: 'WAREHOUSE' | 'SALESMAN';
  salesmanId: string | null;
  delta: number;
  balanceAfter: number;
  refNo: string;
  userId: string;
  userName: string;
  note: string;
}

export type RequestStatus = 'Draft' | 'Submitted' | 'Processing' | 'Ready' | 'Issued' | 'Rejected' | 'Cancelled';

export interface RequestItem {
  productId: string;
  requestedPack: number;
  issuedPack: number | null;
}

export interface StockRequest extends Base {
  no: string;
  date: string;
  salesmanId: string;
  status: RequestStatus;
  items: RequestItem[];
  notes: string;
  submittedAt: string | null;
  processedBy: string | null;
  processedByName: string | null;
  processedAt: string | null;
  readyAt: string | null;
  issuedAt: string | null;
  deliveredByName: string | null;
  receivedByName: string | null;
  rejectReason: string;
}

export interface ReturnItem {
  productId: string;
  qtyPack: number;
  receivedPack: number | null;
}

export interface StockReturn extends Base {
  no: string;
  date: string;
  salesmanId: string;
  status: 'Submitted' | 'Confirmed' | 'Rejected';
  items: ReturnItem[];
  note: string;
  submittedAt: string;
  confirmedAt: string | null;
  confirmedBy: string | null;
  confirmedByName: string | null;
  rejectReason: string;
}

export interface ProductionReceipt extends Base {
  no: string;
  date: string;
  productId: string;
  producedPack: number;
  receivedPack: number | null;
  productionNote: string;
  status: 'Draft' | 'Diterima';
  note: string;
  confirmedAt: string | null;
  confirmedBy: string | null;
  confirmedByName: string | null;
}

export interface SaleItem {
  productId: string;
  unit: 'pack' | 'slop';
  qty: number;
  qtyPack: number;
  price: number;
  subtotal: number;
}

export type SaleStatus = 'Lunas' | 'Belum Lunas' | 'Dibayar Sebagian' | 'Dibatalkan';

export interface Sale extends Base {
  no: string;
  date: string;
  ts: string;
  salesmanId: string;
  outletId: string;
  items: SaleItem[];
  total: number;
  paid: number;
  balance: number;
  status: SaleStatus;
  notes: string;
  visitId: string | null;
  createdBy: string;
  voidedAt?: string | null;
  voidReason?: string;
}

export type PaymentMethod = 'Cash' | 'Bank Transfer';

export interface Proof {
  name: string;
  size: number;
  type: string;
}

export interface Payment extends Base {
  no: string;
  date: string;
  ts: string;
  kind: 'PENJUALAN' | 'PENAGIHAN';
  saleId: string;
  saleNo: string;
  outletId: string;
  salesmanId: string;
  amount: number;
  method: PaymentMethod;
  note: string;
  proof: Proof | null;
  userId: string;
  userName: string;
}

export interface Receivable extends Base {
  saleId: string;
  saleNo: string;
  outletId: string;
  salesmanId: string;
  date: string;
  totalBill: number;
  totalPaid: number;
  remaining: number;
  status: 'Lunas' | 'Sebagian' | 'Belum Dibayar' | 'Dibatalkan';
}

export type DepositStatus = 'Draft' | 'Submitted' | 'Under Review' | 'Approved' | 'Rejected';

export interface Deposit extends Base {
  no: string;
  date: string;
  salesmanId: string;
  amount: number;
  expected: number;
  diff: number;
  method: 'Transfer' | 'Tunai';
  proof: Proof | null;
  status: DepositStatus;
  note: string;
  submittedAt: string | null;
  verifiedBy: string | null;
  verifiedByName: string | null;
  verifiedAt: string | null;
  financeNote: string;
}

export type VisitResult =
  | 'Berhasil Menjual'
  | 'Toko Tutup'
  | 'Pemilik Tidak Ada'
  | 'Tidak Ingin Membeli'
  | 'Stok Masih Tersedia'
  | 'Alasan Lainnya';

export interface Visit extends Base {
  photoId?: string | null;
  photoIds?: string[];
  outletId: string;
  salesmanId: string;
  date: string;
  ts: string;
  lat: number;
  lng: number;
  result: VisitResult;
  note: string;
  saleId: string | null;
}

export interface WorkSession extends Base {
  salesmanId: string;
  date: string;
  startAt: string;
  endAt: string | null;
  status: 'Aktif' | 'Selesai';
  source: 'GPS' | 'SIMULASI';
  startLat: number;
  startLng: number;
  endLat: number | null;
  endLng: number | null;
  durationMin: number;
  intervalSec: number;
  lastAt: string | null;
}

export interface TrackPoint extends Base {
  salesmanId: string;
  sessionId: string;
  ts: string;
  lat: number;
  lng: number;
  source: 'GPS' | 'SIMULASI';
}

export interface Target extends Base {
  salesmanId: string;
  dailyTargetSlop: number;
  effectiveFrom: string;
  note: string;
  updatedBy: string;
}

export interface DailyClosing extends Base {
  salesmanId: string;
  date: string;
  closedAt: string;
  status: string;
}

export interface FinanceHandover extends Base {
  date: string;
  salesmanId: string;
  amount: number;
  expected: number;
  depositId: string;
  returnId: string | null;
  returnedPack: number;
  recordedByName: string;
  note: string;
}

export interface AppNotification extends Base {
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'danger';
  roles: Role[];
  userId: string | null;
  readBy: string[];
  link: string | null;
  key?: string;
}

export interface AuditLog extends Base {
  userId: string;
  userName: string;
  role: string;
  module: string;
  action: string;
  entityId: string;
  description: string;
  changes: string;
}

export interface Settings {
  id: string;
  companyName: string;
  gpsIntervalSec: number;
  lowStockThreshold: number;
  depositAccount: string;
  accentColor: string;
}
