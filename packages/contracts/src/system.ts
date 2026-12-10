import { Type as T, type Static } from "@sinclair/typebox";

export const HealthCheck = T.Object({
  ok: T.Boolean(),
  latencyMs: T.Number(),
  error: T.Optional(T.String()),
});

export const HealthResponse = T.Object({
  status: T.Union([T.Literal("ok"), T.Literal("degraded")]),
  service: T.String(),
  checks: T.Record(T.String(), HealthCheck),
});
export type HealthResponse = Static<typeof HealthResponse>;

export const TestEmailBody = T.Object({
  to: T.String({ format: "email" }),
});
export type TestEmailBody = Static<typeof TestEmailBody>;

export const TestEmailResponse = T.Object({ outboxEventId: T.String() });

export const ErrorResponse = T.Object({ error: T.String() });
