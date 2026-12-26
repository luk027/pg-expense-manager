import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { schema, type Db } from '../db';

/** An in-process Postgres with every migration applied. Used by tests and dev:local only. */
export async function createLocalDatabase(dataDir?: string): Promise<{ db: Db; close: () => Promise<void> }> {
  const client = new PGlite(dataDir);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: 'src/db/migrations' });
  return { db, close: () => client.close() };
}
