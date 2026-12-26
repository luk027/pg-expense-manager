// Node server that uses the database in .env.
import 'dotenv/config';
import { serve } from '@hono/node-server';
import { createApp } from './app';
import { connect } from './db';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env, or run "npm run dev:local" to work without a database.');
  process.exit(1);
}

const port = Number(process.env.PORT) || 8787;
serve({ fetch: createApp({ db: connect(url, 10).db }).fetch, port, hostname: '0.0.0.0' }, () =>
  console.log(`API ready on http://localhost:${port}`)
);
