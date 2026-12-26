import type { ExtractTablesWithRelations } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

export { schema };

/** Works for postgres.js, PGlite (tests, local dev) and transactions. */
export type Db = PgDatabase<any, typeof schema, ExtractTablesWithRelations<typeof schema>>;

export interface DbConnection {
  db: Db;
  close: () => Promise<void>;
}

export function connect(connectionString: string, maxConnections = 1): DbConnection {
  const client = postgres(connectionString, {
    max: maxConnections,
    idle_timeout: 20,
    connect_timeout: 10,
    // Neon's pooled endpoint does not support named prepared statements.
    prepare: false,
  });
  return {
    db: drizzle(client, { schema }),
    close: () => client.end({ timeout: 5 }),
  };
}
