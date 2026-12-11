/**
 * Admin dashboard (Phase 7A): product review, stores, users, orders and money (read-only),
 * payouts, reviews, audit log and job queues. Every list is { items, page, pageCount, total }
 * except the audit log, which pages by cursor.
 */
import { Type as T, type Static, type TSchema } from "@sinclair/typebox";
import { MoneyDto } from "./catalog";
import { FulfillmentStatus, OrderStatus, PaymentStatus } from "./orders";
import { ReturnStatus } from "./returns";

const Nullable = <S extends TSchema>(s: S) => T.Union([s, T.Null()]);
const Text = (maxLength: number, minLength = 1) => T.String({ minLength, maxLength, pattern: "\\S" });
const PageNo = T.Optional(T.Number({ minimum: 1, maximum: 1000 }));
const Search = T.Optional(T.String({ maxLength: 100 }));
const Paged = <S extends TSchema>(item: S) => T.Object({ items: T.Array(item), page: T.Integer(), pageCount: T.Integer(), total: T.Integer() });
const Ref = T.Object({ id: T.String(), name: T.String() });
const Person = T.Object({ id: T.String(), name: T.String(), email: T.String() });

export const AdminIdParams = T.Object({ id: T.String({ format: "uuid" }) });
/** Better Auth user ids are not uuids. */
export const AdminUserIdParams = T.Object({ id: T.String({ minLength: 1, maxLength: 64 }) });
export const ReasonBody = T.Object({ reason: Text(300, 3) });
export type ReasonBody = Static<typeof ReasonBody>;

// ---- Product review (ADR-045) ----

export const ADMIN_PRODUCT_TABS = ["pending_review", "active", "rejected"] as const;
export const AdminProductTab = T.Union([T.Literal("pending_review"), T.Literal("active"), T.Literal("rejected")]);
export type AdminProductTab = Static<typeof AdminProductTab>;
export const AdminProductQuery = T.Object({ status: T.Optional(AdminProductTab), q: Search, page: PageNo });

export const AdminProductRow = T.Object({
  id: T.String(),
  slug: T.String(),
  title: T.String(),
  status: AdminProductTab,
  store: T.Object({ id: T.String(), name: T.String(), slug: T.String() }),
  image: Nullable(T.String()),
  priceFrom: Nullable(MoneyDto),
  submittedAt: Nullable(T.String()),
  updatedAt: T.String(),
  rejectReason: Nullable(T.String()),
});
export type AdminProductRow = Static<typeof AdminProductRow>;
export const AdminProductList = T.Composite([
  Paged(AdminProductRow),
  T.Object({ counts: T.Object({ pending_review: T.Integer(), active: T.Integer(), rejected: T.Integer() }) }),
]);
export type AdminProductList = Static<typeof AdminProductList>;

export const AdminProductDetail = T.Composite([
  AdminProductRow,
  T.Object({
    description: T.String(),
    category: T.Object({ nameTh: T.String(), nameEn: T.String() }),
    brand: Nullable(T.String()),
    images: T.Array(T.Object({ url: T.String(), alt: T.String() })),
    variants: T.Array(
      T.Object({ sku: T.String(), options: T.Record(T.String(), T.String()), price: MoneyDto, compareAt: Nullable(MoneyDto), available: T.Integer(), isActive: T.Boolean() }),
    ),
    reviewedAt: Nullable(T.String()),
    reviewedBy: Nullable(T.String()),
    isFeatured: T.Boolean(),
  }),
]);
export type AdminProductDetail = Static<typeof AdminProductDetail>;

// ---- Stores and payouts (ADR-046, ADR-047) ----

export const StoreStatus = T.Union([T.Literal("active"), T.Literal("suspended")]);
export const AdminStoreQuery = T.Object({ status: T.Optional(StoreStatus), q: Search, page: PageNo });
export const AdminStoreRow = T.Object({
  id: T.String(),
  slug: T.String(),
  name: T.String(),
  status: StoreStatus,
  owner: Nullable(Person),
  activeProducts: T.Integer(),
  sales: MoneyDto,
  pending: MoneyDto,
  available: MoneyDto,
  suspendedReason: Nullable(T.String()),
  createdAt: T.String(),
});
export type AdminStoreRow = Static<typeof AdminStoreRow>;
export const AdminStoreList = Paged(AdminStoreRow);
export type AdminStoreList = Static<typeof AdminStoreList>;

export const PayoutDto = T.Object({
  id: T.String(),
  store: Ref,
  amount: MoneyDto,
  reference: T.String(),
  note: Nullable(T.String()),
  createdBy: Nullable(T.String()),
  createdAt: T.String(),
});
export type PayoutDto = Static<typeof PayoutDto>;
export const PayoutList = Paged(PayoutDto);
export type PayoutList = Static<typeof PayoutList>;
export const PayoutQuery = T.Object({ store: T.Optional(T.String({ format: "uuid" })), page: PageNo });
/** Amount in satang; at most the store's available balance. */
export const PayoutBody = T.Object({
  amount: T.Integer({ minimum: 1, maximum: 100_000_000_00 }),
  reference: Text(100),
  note: T.Optional(T.String({ maxLength: 500 })),
});
export type PayoutBody = Static<typeof PayoutBody>;

export const AdminStoreDetail = T.Composite([
  AdminStoreRow,
  T.Object({
    suspendedAt: Nullable(T.String()),
    members: T.Array(T.Object({ id: T.String(), name: T.String(), email: T.String(), role: T.String() })),
    payouts: T.Array(PayoutDto),
    counts: T.Object({ orders: T.Integer(), openReturns: T.Integer(), productsToReview: T.Integer() }),
  }),
]);
export type AdminStoreDetail = Static<typeof AdminStoreDetail>;

// ---- Users and roles ----

export const UserRole = T.Union([T.Literal("customer"), T.Literal("seller"), T.Literal("admin")]);
export type UserRole = Static<typeof UserRole>;
export const AdminUserQuery = T.Object({
  q: Search,
  role: T.Optional(UserRole),
  banned: T.Optional(T.Union([T.Literal("1"), T.Literal("0")])),
  page: PageNo,
});
export const AdminUserRow = T.Object({
  id: T.String(),
  name: T.String(),
  email: T.String(),
  role: UserRole,
  emailVerified: T.Boolean(),
  banned: T.Boolean(),
  banReason: Nullable(T.String()),
  store: Nullable(Ref),
  createdAt: T.String(),
});
export type AdminUserRow = Static<typeof AdminUserRow>;
export const AdminUserList = Paged(AdminUserRow);
export type AdminUserList = Static<typeof AdminUserList>;
export const AdminUserDetail = T.Composite([
  AdminUserRow,
  T.Object({
    sessions: T.Integer(),
    orders: T.Array(T.Object({ id: T.String(), number: T.String(), status: OrderStatus, total: MoneyDto, createdAt: T.String() })),
  }),
]);
export type AdminUserDetail = Static<typeof AdminUserDetail>;
export const RoleBody = T.Object({ role: UserRole });
export const RoleMatrix = T.Object({
  permissions: T.Array(T.String()),
  roles: T.Array(T.Object({ role: UserRole, permissions: T.Array(T.String()) })),
});
export type RoleMatrix = Static<typeof RoleMatrix>;

// ---- Orders, payments, refunds (read-only) ----

export const AdminOrderQuery = T.Object({ status: T.Optional(OrderStatus), q: Search, page: PageNo });
export const AdminOrderRow = T.Object({
  id: T.String(),
  number: T.String(),
  status: OrderStatus,
  paymentStatus: Nullable(PaymentStatus),
  customer: Person,
  total: MoneyDto,
  refunded: MoneyDto,
  stores: T.Integer(),
  createdAt: T.String(),
});
export type AdminOrderRow = Static<typeof AdminOrderRow>;
export const AdminOrderList = Paged(AdminOrderRow);
export type AdminOrderList = Static<typeof AdminOrderList>;

export const LedgerLine = T.Object({ type: T.String(), bucket: T.String(), amount: MoneyDto, createdAt: T.String() });
export const AuditEntryDto = T.Object({
  id: T.String(),
  actorType: T.Union([T.Literal("user"), T.Literal("system")]),
  actor: Nullable(Person),
  action: T.String(),
  entity: T.String(),
  entityId: T.String(),
  data: T.Record(T.String(), T.Unknown()),
  createdAt: T.String(),
});
export type AuditEntryDto = Static<typeof AuditEntryDto>;

export const AdminOrderDetail = T.Object({
  id: T.String(),
  number: T.String(),
  status: OrderStatus,
  cancelReason: Nullable(T.String()),
  customer: Person,
  total: MoneyDto,
  createdAt: T.String(),
  paidAt: Nullable(T.String()),
  payment: Nullable(
    T.Object({
      id: T.String(),
      provider: T.String(),
      providerRef: T.String(),
      status: PaymentStatus,
      amount: MoneyDto,
      events: T.Array(T.Object({ type: T.String(), receivedAt: T.String() })),
    }),
  ),
  refunds: T.Array(T.Object({ id: T.String(), amount: MoneyDto, status: T.String(), reason: T.String(), store: Nullable(T.String()), createdAt: T.String() })),
  sellerOrders: T.Array(
    T.Object({
      id: T.String(),
      store: Ref,
      status: FulfillmentStatus,
      total: MoneyDto,
      commission: MoneyDto,
      items: T.Array(T.Object({ title: T.String(), sku: T.String(), quantity: T.Integer(), unitPrice: MoneyDto })),
      shipments: T.Array(T.Object({ carrier: T.String(), trackingNumber: T.String(), status: T.String(), shippedAt: T.String() })),
      returns: T.Array(T.Object({ id: T.String(), status: ReturnStatus, createdAt: T.String() })),
      ledger: T.Array(LedgerLine),
    }),
  ),
  audit: T.Array(AuditEntryDto),
});
export type AdminOrderDetail = Static<typeof AdminOrderDetail>;

export const AdminPaymentQuery = T.Object({ status: T.Optional(PaymentStatus), page: PageNo });
export const AdminPaymentRow = T.Object({
  id: T.String(),
  order: T.Object({ id: T.String(), number: T.String() }),
  provider: T.String(),
  providerRef: T.String(),
  status: PaymentStatus,
  amount: MoneyDto,
  refunded: MoneyDto,
  createdAt: T.String(),
});
export const AdminPaymentList = Paged(AdminPaymentRow);
export type AdminPaymentList = Static<typeof AdminPaymentList>;
export const AdminRefundQuery = T.Object({ page: PageNo });
export const AdminRefundRow = T.Object({
  id: T.String(),
  order: T.Object({ id: T.String(), number: T.String() }),
  store: Nullable(T.String()),
  amount: MoneyDto,
  status: T.String(),
  reason: T.String(),
  fromReturn: T.Boolean(),
  createdAt: T.String(),
});
export const AdminRefundList = Paged(AdminRefundRow);
export type AdminRefundList = Static<typeof AdminRefundList>;

// ---- Returns a store left waiting (ADR-048) ----

/** Days a store has to answer a return request, and to confirm a parcel sent back, before an admin may act. */
export const RETURN_ANSWER_DAYS = 3;
export const RETURN_RECEIVE_DAYS = 7;
export const AdminReturnQuery = T.Object({ status: T.Optional(ReturnStatus), stale: T.Optional(T.Literal("1")), page: PageNo });
export const AdminReturnRow = T.Object({
  id: T.String(),
  order: T.Object({ id: T.String(), number: T.String() }),
  store: Ref,
  status: ReturnStatus,
  reason: T.String(),
  units: T.Integer(),
  createdAt: T.String(),
  updatedAt: T.String(),
  /** The store is past its deadline for this step: an admin may act for it. */
  stale: T.Boolean(),
});
export type AdminReturnRow = Static<typeof AdminReturnRow>;
export const AdminReturnList = Paged(AdminReturnRow);
export type AdminReturnList = Static<typeof AdminReturnList>;

// ---- Stock ----

export const AdminMovementQuery = T.Object({ q: Search, reason: T.Optional(T.String({ maxLength: 40 })), page: PageNo });
export const AdminMovementRow = T.Object({
  id: T.String(),
  sku: T.String(),
  title: T.String(),
  store: T.String(),
  reason: T.String(),
  deltaOnHand: T.Integer(),
  deltaReserved: T.Integer(),
  order: Nullable(T.Object({ id: T.String(), number: T.String() })),
  note: Nullable(T.String()),
  createdAt: T.String(),
});
export const AdminMovementList = Paged(AdminMovementRow);
export type AdminMovementList = Static<typeof AdminMovementList>;
export const AdminReservationQuery = T.Object({ status: T.Optional(T.String({ maxLength: 20 })), page: PageNo });
export const AdminReservationRow = T.Object({
  id: T.String(),
  sku: T.String(),
  title: T.String(),
  quantity: T.Integer(),
  status: T.String(),
  order: T.Object({ id: T.String(), number: T.String() }),
  expiresAt: T.String(),
  createdAt: T.String(),
});
export const AdminReservationList = Paged(AdminReservationRow);
export type AdminReservationList = Static<typeof AdminReservationList>;

// ---- Reviews ----

export const AdminReviewQuery = T.Object({ status: T.Optional(T.Union([T.Literal("visible"), T.Literal("hidden")])), q: Search, page: PageNo });
export const AdminReviewRow = T.Object({
  id: T.String(),
  product: T.Object({ slug: T.String(), title: T.String() }),
  store: T.String(),
  author: Person,
  rating: T.Integer(),
  body: T.String(),
  status: T.Union([T.Literal("visible"), T.Literal("hidden")]),
  hiddenReason: Nullable(T.String()),
  sellerReply: Nullable(T.String()),
  createdAt: T.String(),
});
export type AdminReviewRow = Static<typeof AdminReviewRow>;
export const AdminReviewList = Paged(AdminReviewRow);
export type AdminReviewList = Static<typeof AdminReviewList>;

// ---- Audit log ----

export const AuditQuery = T.Object({
  entity: T.Optional(T.String({ maxLength: 40 })),
  entityId: T.Optional(T.String({ maxLength: 64 })),
  action: T.Optional(T.String({ maxLength: 60 })),
  actor: T.Optional(T.String({ maxLength: 64 })),
  cursor: T.Optional(T.String({ maxLength: 200 })),
});
export const AuditList = T.Object({ items: T.Array(AuditEntryDto), nextCursor: Nullable(T.String()) });
export type AuditList = Static<typeof AuditList>;

// ---- Queues ----

export const QueueNameParams = T.Object({ name: T.String({ maxLength: 40 }) });
export const QueueJobParams = T.Object({ name: T.String({ maxLength: 40 }), jobId: T.String({ maxLength: 200 }) });
export const QueueStat = T.Object({
  name: T.String(),
  counts: T.Object({ waiting: T.Integer(), active: T.Integer(), delayed: T.Integer(), failed: T.Integer(), completed: T.Integer() }),
  schedulers: T.Array(T.Object({ key: T.String(), pattern: Nullable(T.String()), next: Nullable(T.String()) })),
});
export const QueueOverview = T.Object({
  queues: T.Array(QueueStat),
  outbox: T.Object({ pending: T.Integer(), failed: T.Integer(), oldestPendingAt: Nullable(T.String()) }),
});
export type QueueOverview = Static<typeof QueueOverview>;
export const FailedJobDto = T.Object({
  id: T.String(),
  name: T.String(),
  reason: T.String(),
  attempts: T.Integer(),
  failedAt: Nullable(T.String()),
  data: T.String(),
});
export type FailedJobDto = Static<typeof FailedJobDto>;
export const FailedJobList = T.Object({ items: T.Array(FailedJobDto), total: T.Integer() });
export type FailedJobList = Static<typeof FailedJobList>;
export const RetryResult = T.Object({ retried: T.Integer() });

// ---- Dashboard ----

export const DashboardQuery = T.Object({ days: T.Optional(T.Union([T.Literal("7"), T.Literal("30"), T.Literal("90")])) });
export const Dashboard = T.Object({
  days: T.Integer(),
  /** Paid in the range, minus refunds made in the range. */
  netSales: MoneyDto,
  paidOrders: T.Integer(),
  newCustomers: T.Integer(),
  activeProducts: T.Integer(),
  commission: MoneyDto,
  /** One point per Bangkok calendar day, oldest first. Amounts in satang. */
  daily: T.Array(T.Object({ date: T.String(), sales: T.Integer(), orders: T.Integer() })),
  todo: T.Object({ applications: T.Integer(), productsToReview: T.Integer(), staleReturns: T.Integer(), failedJobs: T.Integer() }),
});
export type Dashboard = Static<typeof Dashboard>;
