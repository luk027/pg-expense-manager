// Runs the API on an in-process Postgres filled with demo data. Nothing is saved, and Neon is never touched.
import { serve } from '@hono/node-server';
import { createApp } from './app';
import { createLocalDatabase } from './local/database';
import { addDemoData, DEMO_PASSWORD } from './local/demo-data';

const port = Number(process.env.PORT) || 8787;
const { db } = await createLocalDatabase();
const app = createApp({ db });
await addDemoData(app, db);

serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, () => {
  console.log(`Local API ready on http://localhost:${port} (data is lost when it stops)`);
  console.log(`Demo sign-in: rahul@example.com (admin), aman@, kunal@ or sameer@example.com. Password: ${DEMO_PASSWORD}`);
});
