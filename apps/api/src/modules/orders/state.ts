/**
 * Every status change in the shop goes through here (systemPatterns.md § State machines).
 * One table per machine: from → the statuses it may move to.
 */
import type { FULFILLMENT_STATUSES, ORDER_STATUSES, PAYMENT_STATUSES, PRODUCT_STATUSES, REFUND_STATUSES, RETURN_STATUSES } from "@repo/db/schema";

type OrderStatus = (typeof ORDER_STATUSES)[number];
type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
type FulfillmentStatus = (typeof FULFILLMENT_STATUSES)[number];
type RefundStatus = (typeof REFUND_STATUSES)[number];
type ReturnStatus = (typeof RETURN_STATUSES)[number];
type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const MACHINES = {
  order: {
    pending_payment: ["paid", "cancelled"],
    paid: ["processing", "cancelled"],
    // processing → cancelled when every store part was cancelled after the first pack elsewhere
    processing: ["completed", "cancelled"],
    completed: [],
    cancelled: [],
  } satisfies Record<OrderStatus, OrderStatus[]>,
  payment: {
    pending: ["succeeded", "failed"],
    succeeded: ["partially_refunded", "refunded"],
    failed: [],
    partially_refunded: ["refunded"],
    refunded: [],
  } satisfies Record<PaymentStatus, PaymentStatus[]>,
  fulfillment: {
    unfulfilled: ["packed", "cancelled"],
    packed: ["shipped", "cancelled"],
    shipped: ["delivered"],
    delivered: [],
    cancelled: [],
  } satisfies Record<FulfillmentStatus, FulfillmentStatus[]>,
  refund: {
    requested: ["approved", "rejected"],
    approved: ["succeeded"],
    succeeded: [],
    rejected: [],
  } satisfies Record<RefundStatus, RefundStatus[]>,
  return: {
    requested: ["approved", "rejected", "cancelled"],
    approved: ["shipped_back", "cancelled"],
    shipped_back: ["received"],
    received: ["refunded"],
    rejected: [],
    cancelled: [],
    refunded: [],
  } satisfies Record<ReturnStatus, ReturnStatus[]>,
  // ADR-045: a seller submits, an admin approves or rejects; an admin can take a live product down
  // (active → rejected); "draft" from active/archived is the seller unpublishing or restoring.
  product: {
    draft: ["pending_review", "archived"],
    pending_review: ["active", "rejected", "draft", "archived"],
    active: ["rejected", "draft", "archived"],
    rejected: ["pending_review", "archived"],
    archived: ["draft"],
  } satisfies Record<ProductStatus, ProductStatus[]>,
} as const;

export type Machine = keyof typeof MACHINES;
export type StatusOf<M extends Machine> = keyof (typeof MACHINES)[M] & string;

export function canTransition<M extends Machine>(machine: M, from: StatusOf<M>, to: StatusOf<M>): boolean {
  const next = (MACHINES[machine] as Record<string, readonly string[]>)[from];
  return next?.includes(to) ?? false;
}

export class TransitionError extends Error {
  constructor(
    readonly machine: Machine,
    readonly from: string,
    readonly to: string,
  ) {
    super(`${machine}: ${from} → ${to} is not allowed`);
  }
}

export function assertTransition<M extends Machine>(machine: M, from: StatusOf<M>, to: StatusOf<M>): void {
  if (!canTransition(machine, from, to)) throw new TransitionError(machine, from, to);
}
