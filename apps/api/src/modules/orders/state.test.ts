import { describe, expect, test } from "bun:test";
import { FULFILLMENT_STATUSES, ORDER_STATUSES, PAYMENT_STATUSES, REFUND_STATUSES } from "@repo/db/schema";
import { assertTransition, canTransition, MACHINES, TransitionError } from "./state";

describe("state machines", () => {
  test("cover every status the database allows", () => {
    expect(Object.keys(MACHINES.order).sort()).toEqual([...ORDER_STATUSES].sort());
    expect(Object.keys(MACHINES.payment).sort()).toEqual([...PAYMENT_STATUSES].sort());
    expect(Object.keys(MACHINES.fulfillment).sort()).toEqual([...FULFILLMENT_STATUSES].sort());
    expect(Object.keys(MACHINES.refund).sort()).toEqual([...REFUND_STATUSES].sort());
  });

  test("order", () => {
    expect(canTransition("order", "pending_payment", "paid")).toBe(true);
    expect(canTransition("order", "pending_payment", "cancelled")).toBe(true);
    expect(canTransition("order", "paid", "processing")).toBe(true);
    expect(canTransition("order", "paid", "cancelled")).toBe(true);
    expect(canTransition("order", "processing", "completed")).toBe(true);
    expect(canTransition("order", "cancelled", "paid")).toBe(false);
    expect(canTransition("order", "completed", "cancelled")).toBe(false);
    expect(canTransition("order", "pending_payment", "completed")).toBe(false);
  });

  test("payment", () => {
    expect(canTransition("payment", "pending", "succeeded")).toBe(true);
    expect(canTransition("payment", "pending", "failed")).toBe(true);
    expect(canTransition("payment", "succeeded", "refunded")).toBe(true);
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
});
