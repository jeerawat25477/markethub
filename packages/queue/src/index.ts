import { Queue, type ConnectionOptions } from "bullmq";
import IORedis from "ioredis";
import { Type as T, type Static, type TSchema } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import { FormatRegistry } from "@sinclair/typebox";

if (!FormatRegistry.Has("email")) FormatRegistry.Set("email", (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v));

export const QUEUES = {
  email: "email",
  /** Scheduled housekeeping (repeatable jobs). */
  maintenance: "maintenance",
  /** Mock payment gateway: delivers signed webhooks to the API. */
  payments: "payments",
  /** Seller uploads: thumbnails and file clean-up. */
  media: "media",
  /** Seller CSV imports. */
  imports: "imports",
} as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export const EmailJob = T.Object({
  to: T.String({ format: "email" }),
  subject: T.String({ minLength: 1 }),
  text: T.String(),
  html: T.Optional(T.String()),
});
export type EmailJob = Static<typeof EmailJob>;

/** The mock gateway reporting a payment result to the API (ADR-002). */
export const MockWebhookJob = T.Object({
  eventId: T.String({ minLength: 1 }),
  providerRef: T.String({ minLength: 1 }),
  outcome: T.Union([T.Literal("succeeded"), T.Literal("failed")]),
  amount: T.Integer({ minimum: 1 }),
});
export type MockWebhookJob = Static<typeof MockWebhookJob>;

/** Read an uploaded image's size and write its WebP thumbnail. */
export const MediaProcessJob = T.Object({ mediaAssetId: T.String({ minLength: 1 }) });
export type MediaProcessJob = Static<typeof MediaProcessJob>;
/** Remove files that no longer belong to anything. */
export const MediaDeleteJob = T.Object({ keys: T.Array(T.String({ minLength: 1 }), { minItems: 1 }) });
export type MediaDeleteJob = Static<typeof MediaDeleteJob>;
/** Run a seller's CSV import (the API does the work; the worker calls it). */
export const CatalogImportJob = T.Object({ importId: T.String({ minLength: 1 }) });
export type CatalogImportJob = Static<typeof CatalogImportJob>;

/**
 * Outbox routing: an `outbox_events.type` maps to the queue and job that handle it.
 * Producers write the event in the same DB transaction as their data; the
 * dispatcher in apps/worker moves it into BullMQ.
 */
export const OUTBOX_ROUTES = {
  "email.send": { queue: QUEUES.email, job: "send", schema: EmailJob },
  "payment.mock_webhook": { queue: QUEUES.payments, job: "deliver", schema: MockWebhookJob },
  "media.process": { queue: QUEUES.media, job: "process", schema: MediaProcessJob },
  "media.delete": { queue: QUEUES.media, job: "delete", schema: MediaDeleteJob },
  "catalog.import": { queue: QUEUES.imports, job: "run", schema: CatalogImportJob },
} as const satisfies Record<string, { queue: QueueName; job: string; schema: TSchema }>;
export type OutboxEventType = keyof typeof OUTBOX_ROUTES;
export type OutboxPayload<E extends OutboxEventType> = Static<(typeof OUTBOX_ROUTES)[E]["schema"]>;

export function isOutboxEventType(type: string): type is OutboxEventType {
  return Object.hasOwn(OUTBOX_ROUTES, type);
}

/** Throws with readable messages when a payload does not match its schema. */
export function assertPayload<S extends TSchema>(schema: S, data: unknown): Static<S> {
  if (Value.Check(schema, data)) return data;
  const problems = [...Value.Errors(schema, data)].map((e) => `${e.path || "/"} ${e.message}`);
  throw new TypeError(`Invalid job payload: ${problems.join("; ")}`);
}

export function redisConnection(url: string): ConnectionOptions {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    username: u.username || undefined,
    password: u.password || undefined,
    tls: u.protocol === "rediss:" ? {} : undefined,
    maxRetriesPerRequest: null, // required by BullMQ workers
  };
}

/** Plain Redis client for health checks and ad-hoc commands. */
export const createRedis = (url: string) => new IORedis(url, { maxRetriesPerRequest: 1, lazyConnect: true });

export const createQueue = <D = unknown>(name: QueueName, url: string) =>
  new Queue<D>(name, {
    connection: redisConnection(url),
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: "exponential", delay: 2_000 },
      removeOnComplete: { age: 24 * 3600, count: 1000 },
      removeOnFail: { age: 7 * 24 * 3600 },
    },
  });
export * from "./webhook-signature";
