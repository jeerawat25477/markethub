/** A refusal the client can act on: becomes `{ error: code }` with the HTTP status. */
export class DomainError extends Error {
  constructor(
    readonly code: string,
    readonly status: 400 | 403 | 404 | 409 | 422 | 429,
  ) {
    super(code);
  }
}

/** Runs a handler body and turns a DomainError into its JSON error response. */
export async function guarded<T>(run: () => Promise<T>, status: (code: never, body: never) => unknown): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof DomainError) return status(err.status as never, { error: err.code } as never) as never;
    throw err;
  }
}

/** Postgres unique violation (23505), optionally on a named constraint. */
export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  const e = (err as { cause?: unknown })?.cause ?? err;
  const pg = e as { code?: string; constraint_name?: string; constraint?: string };
  if (pg?.code !== "23505") return false;
  return !constraint || (pg.constraint_name ?? pg.constraint) === constraint;
}
