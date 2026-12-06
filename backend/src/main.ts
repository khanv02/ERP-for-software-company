import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';

const app = new Hono();

app.use(
  '*',
  cors({
    origin: process.env.FRONTEND_URL ?? 'http://localhost:3000',
    credentials: true,
  }),
);

app.get('/health', (c) => c.json({ status: 'ok', service: 'erp-backend' }));

const port = Number(process.env.PORT ?? 4000);
console.log(`Backend listening on http://localhost:${port}`);

serve({ fetch: app.fetch, port });
