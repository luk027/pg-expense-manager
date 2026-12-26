import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { z } from 'zod';
import type { Db } from '../db';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  createdAt: string;
}

export type AppEnv = {
  Bindings: { ENVIRONMENT?: string; DATABASE_URL?: string };
  Variables: { db: Db; user: AuthUser; sessionId: string };
};

export type AppContext = Context<AppEnv>;

/** Throw anywhere, including inside a transaction (which rolls back), to return a JSON error. */
export class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    message: string,
    readonly extra: Record<string, unknown> = {}
  ) {
    super(message);
  }
}

export async function parseBody<T extends z.ZodTypeAny>(c: AppContext, schema: T): Promise<z.output<T>> {
  const body = await c.req.json().catch(() => ({}));
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError(400, result.error.issues[0]?.message ?? 'Invalid request', {
      details: result.error.flatten().fieldErrors,
    });
  }
  return result.data;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value: string) => UUID.test(value);

/** Reads an id from the path. A malformed id can't exist, so it is a 404, not a database error. */
export function idParam(c: AppContext, name: string, label: string): string {
  const value = c.req.param(name) ?? '';
  if (!isUuid(value)) throw new ApiError(404, `${label} not found`);
  return value;
}

/** Keeps a Worker alive for work that should not delay the response. */
export function runInBackground(c: AppContext, work: Promise<unknown>): void {
  const safe = work.catch((err) => console.error('[background]', err));
  try {
    c.executionCtx.waitUntil(safe);
  } catch {
    // Node has no execution context; the promise simply runs on.
  }
}
