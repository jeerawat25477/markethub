import { describe, expect, test } from "bun:test";
import { FULFILLMENT_STATUSES, ORDER_STATUSES, PAYMENT_STATUSES, PRODUCT_STATUSES, REFUND_STATUSES, RETURN_STATUSES } from "@repo/db/schema";
import { assertTransition, canTransition, MACHINES, TransitionError } from "./state";

describe("state machines", () => {
  test("cover every status the database allows", () => {
    expect(Object.keys(MACHINES.order).sort()).toEqual([...ORDER_STATUSES].sort());
    expect(Object.keys(MACHINES.payment).sort()).toEqual([...PAYMENT_STATUSES].sort());
    expect(Object.keys(MACHINES.fulfillment).sort()).toEqual([...FULFILLMENT_STATUSES].sort());
    expect(Object.keys(MACHINES.refund).sort()).toEqual([...REFUND_STATUSES].sort());
    expect(Object.keys(MACHINES.return).sort()).toEqual([...RETURN_STATUSES].sort());
    expect(Object.keys(MACHINES.product).sort()).toEqual([...PRODUCT_STATUSES].sort());
  });

  test("order", () => {
    expect(canTransition("order", "pending_payment", "paid")).toBe(true);
    expect(canTransition("order", "pending_payment", "cancelled")).toBe(true);
    expect(canTransition("order", "paid", "processing")).toBe(true);
    expect(canTransition("order", "paid", "cancelled")).toBe(true);
    expect(canTransition("order", "processing", "completed")).toBe(true);
    expect(canTransition("order", "processing", "cancelled")).toBe(true);
    expect(canTransition("order", "cancelled", "paid")).toBe(false);
    expect(canTransition("order", "completed", "cancelled")).toBe(false);
    expect(canTransition("order", "pending_payment", "completed")).toBe(false);
  });

  test("payment", () => {
    expect(canTransition("payment", "pending", "succeeded")).toBe(true);
    expect(canTransition("payment", "pending", "failed")).toBe(true);
    expect(canTransition("payment", "succeeded", "refunded")).toBe(true);
    expect(canTransition("payment", "succeeded", "partially_refunded")).toBe(true);
    expect(canTransition("payment", "partially_refunded", "refunded")).toBe(true);
    expect(canTransition("payment", "refunded", "partially_refunded")).toBe(false);
    expect(canTransition("payment", "failed", "succeeded")).toBe(false);
    expect(canTransition("payment", "pending", "refunded")).toBe(false);
    expect(canTransition("payment", "refunded", "succeeded")).toBe(false);
  });

  test("fulfillment moves one step forward only", () => {
    expect(canTransition("fulfillment", "unfulfilled", "packed")).toBe(true);
    expect(canTransition("fulfillment", "packed", "shipped")).toBe(true);
    expect(canTransition("fulfillment", "shipped", "delivered")).toBe(true);
    expect(canTransition("fulfillment", "unfulfilled", "shipped")).toBe(false);
    expect(canTransition("fulfillment", "delivered", "shipped")).toBe(false);
  });

  test("a store part can be cancelled only before it ships", () => {
    expect(canTransition("fulfillment", "unfulfilled", "cancelled")).toBe(true);
    expect(canTransition("fulfillment", "packed", "cancelled")).toBe(true);
    expect(canTransition("fulfillment", "shipped", "cancelled")).toBe(false);
    expect(canTransition("fulfillment", "delivered", "cancelled")).toBe(false);
    expect(canTransition("fulfillment", "cancelled", "packed")).toBe(false);
  });

  test("return", () => {
    for (const [from, to] of [["requested", "approved"], ["requested", "rejected"], ["requested", "cancelled"], ["approved", "shipped_back"], ["approved", "cancelled"], ["shipped_back", "received"], ["received", "refunded"]] as const) {
      expect(canTransition("return", from, to)).toBe(true);
    }
    expect(canTransition("return", "requested", "refunded")).toBe(false);
    expect(canTransition("return", "shipped_back", "cancelled")).toBe(false);
    expect(canTransition("return", "rejected", "approved")).toBe(false);
    expect(canTransition("return", "refunded", "requested")).toBe(false);
  });

  test("refund", () => {
    expect(canTransition("refund", "requested", "approved")).toBe(true);
    expect(canTransition("refund", "requested", "rejected")).toBe(true);
    expect(canTransition("refund", "approved", "succeeded")).toBe(true);
    expect(canTransition("refund", "requested", "succeeded")).toBe(false);
    expect(canTransition("refund", "rejected", "approved")).toBe(false);
  });

  test("assertTransition throws a TransitionError", () => {
    expect(() => assertTransition("order", "cancelled", "paid")).toThrow(TransitionError);
    expect(() => assertTransition("order", "pending_payment", "paid")).not.toThrow();
  });

  test("product: a seller submits, an admin decides, and a live product can be taken down", () => {
    expect(canTransition("product", "draft", "pending_review")).toBe(true);
    expect(canTransition("product", "pending_review", "active")).toBe(true);
    expect(canTransition("product", "pending_review", "rejected")).toBe(true);
    expect(canTransition("product", "pending_review", "draft")).toBe(true);
    expect(canTransition("product", "rejected", "pending_review")).toBe(true);
    expect(canTransition("product", "active", "rejected")).toBe(true);
    expect(canTransition("product", "archived", "draft")).toBe(true);
    // A seller can never go live without review, and a rejected product cannot skip a new review
    expect(canTransition("product", "draft", "active")).toBe(false);
    expect(canTransition("product", "rejected", "active")).toBe(false);
    expect(canTransition("product", "archived", "active")).toBe(false);
    expect(canTransition("product", "rejected", "draft")).toBe(false);
  });
});
