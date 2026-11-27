import express from 'express';
import cors from 'cors';
import multer from 'multer';
import authRoutes from './routes/auth.js';
import itemRoutes from './routes/items.js';
import claimRoutes from './routes/claims.js';
import adminRoutes from './routes/admin.js';
import { initDb, one, usingHostedDb } from './db.js';
import { UPLOAD_DIR, usingCloudStorage } from './storage.js';
import { mailInfo } from './mailer.js';

// An unreachable database (e.g. a paused Supabase project) used to make the server hang silently.
// Retry a few times with clear logs, then exit so the host shows a failed start.
for (let attempt = 1; ; attempt++) {
  try {
    await initDb();
    break;
  } catch (e) {
    console.error(`[db] Could not reach the database (attempt ${attempt} of 5): ${e.message}`);
    if (attempt === 5) {
      console.error('[db] Giving up. On Supabase\'s free plan, check that the project is not paused.');
      process.exit(1);
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
}
console.log(`[db] ${usingHostedDb ? 'Hosted Postgres (DATABASE_URL)' : 'Local PGlite in backend/data/pgdata'}`);
console.log(`[photos] ${usingCloudStorage ? 'Supabase Storage' : 'Local disk (backend/uploads)'}`);

// SEED_DEMO=true loads the demo users and items when the database is empty (e.g. a brand-new database).
if (process.env.SEED_DEMO === 'true' && (await one('SELECT COUNT(*)::int AS n FROM users')).n === 0) {
  const { seedDemo } = await import('./seed.js');
  await seedDemo();
}

const app = express();
// Behind a hosting proxy, use the visitor's real IP (for rate limiting) instead of the proxy's.
// TRUST_PROXY=1 means "trust one proxy hop".
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
// Browsers may call the API only from the app's own site (and from local development).
// Phone apps send no Origin header and are not affected. Extra sites: CORS_ORIGINS=https://a.com,https://b.com
const allowedOrigins = (process.env.CORS_ORIGINS || 'https://lostfound-mobile.vercel.app')
  .split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean);
const isLocalOrigin = (origin) =>
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(origin);
app.use(cors({ origin: (origin, done) => done(null, !origin || isLocalOrigin(origin) || allowedOrigins.includes(origin)) }));
app.use(express.json({ limit: '50kb' }));

// Reports which storage is in use (no addresses or keys), handy for checking a deployment
// It also touches the database, so the daily keep-alive check stops a free Supabase project from pausing.
app.get('/api/health', async (_req, res) => res.json({
  ok: true,
  db: usingHostedDb ? 'hosted-postgres' : 'local-pglite',
  db_reachable: await one('SELECT 1 AS up').then(() => true, () => false),
  photos: usingCloudStorage ? 'supabase' : 'local',
  email: mailInfo,
}));
app.use('/api/auth', authRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/claims', claimRoutes);
app.use('/api/admin', adminRoutes);
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));

app.use((_req, res) => res.status(404).json({ error: 'Not found' }));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Image must be smaller than 10 MB' : err.message;
    return res.status(400).json({ error: msg });
  }
  if (err.message === 'Only image files are allowed') return res.status(400).json({ error: err.message });
  if (err.status === 400) return res.status(400).json({ error: err.message }); // e.g. an unreadable photo
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
});

const PORT = Number(process.env.PORT) || 4000;
// 0.0.0.0 so a phone on the same Wi-Fi can reach the API
app.listen(PORT, '0.0.0.0', () => console.log(`Lost & Found API running on http://localhost:${PORT}`));
