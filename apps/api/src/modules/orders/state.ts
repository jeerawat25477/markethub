/**
 * Every status change in the shop goes through here (systemPatterns.md § State machines).
 * One table per machine: from → the statuses it may move to.
 */
import type { FULFILLMENT_STATUSES, ORDER_STATUSES, PAYMENT_STATUSES, REFUND_STATUSES } from "@repo/db/schema";

type OrderStatus = (typeof ORDER_STATUSES)[number];
type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
type FulfillmentStatus = (typeof FULFILLMENT_STATUSES)[number];
type RefundStatus = (typeof REFUND_STATUSES)[number];

export const MACHINES = {
  order: {
    pending_payment: ["paid", "cancelled"],
    paid: ["processing", "cancelled"],
    processing: ["completed"],
    completed: [],
    cancelled: [],
  } satisfies Record<OrderStatus, OrderStatus[]>,
  payment: {
    pending: ["succeeded", "failed"],
    succeeded: ["refunded"],
    failed: [],
    refunded: [],
  } satisfies Record<PaymentStatus, PaymentStatus[]>,
  fulfillment: {
    unfulfilled: ["packed"],
    packed: ["shipped"],
    shipped: ["delivered"],
    delivered: [],
  } satisfies Record<FulfillmentStatus, FulfillmentStatus[]>,
  refund: {
    requested: ["approved", "rejected"],
    approved: ["succeeded"],
    succeeded: [],
    rejected: [],
  } satisfies Record<RefundStatus, RefundStatus[]>,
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
