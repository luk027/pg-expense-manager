// Runs the API on an empty in-process Postgres. Nothing is saved, and Neon is never touched.
import { serve } from '@hono/node-server';
import { createApp } from './app';
import { createLocalDatabase } from './local/database';

const port = Number(process.env.PORT) || 8787;
const { db } = await createLocalDatabase();

serve({ fetch: createApp({ db }).fetch, port, hostname: '0.0.0.0' }, () => {
  console.log(`Local API ready on http://localhost:${port}`);
  console.log('It starts empty, so create an account in the app. Data is lost when it stops.');
});
