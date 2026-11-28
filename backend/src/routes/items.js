import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import { prepareImage } from '../images.js';
import { CATEGORIES, one, parseId, query } from '../db.js';
import { rateLimit } from 'express-rate-limit';
import { requireAuth } from '../auth.js';
import { findMatches } from '../matching.js';
import { notifyHidden, notifyMatches, notifyNewResponse } from '../notify.js';
import { deleteImage, publicImagePath, saveImage } from '../storage.js';

// Photos are kept in memory, validated, then handed to storage (Supabase or local disk)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // photos are shrunk after upload, so allow large phone photos
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are allowed'));
  },
});

const router = Router();
router.use(requireAuth);

// Abuse limits. Bursts are limited in memory; daily caps are counted in the database so restarts don't reset them.
const writeBurst = rateLimit({
  windowMs: 60 * 1000,
  limit: 6,
  keyGenerator: (req) => `user:${req.userId}`,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'You\'re going a bit fast. Wait a minute and try again.' },
});
const POSTS_PER_DAY = 10;
const RESPONSES_PER_DAY = 20;
const AUTO_HIDE_REPORTS = 3; // distinct people reporting a post hides it until a moderator decides
const REPORT_REASONS = ['spam', 'offensive', 'fake', 'personal_info', 'other'];
const countToday = async (table, column, userId) =>
  (await one(`SELECT COUNT(*)::int AS n FROM ${table} WHERE ${column} = $1 AND created_at > now() - interval '1 day'`, [userId])).n;

const ITEM_SELECT = `
  SELECT i.*, u.name AS poster_name,
         (SELECT COUNT(*)::int FROM claims c JOIN users cu ON cu.id = c.claimant_id
          WHERE c.item_id = i.id AND c.status = 'pending' AND NOT cu.banned) AS pending_claims
  FROM items i JOIN users u ON u.id = i.user_id`;

const withImageUrl = (item) => ({ ...item, image_url: publicImagePath(item.image_path) });

// Invalid ids (non-numeric or too large) would make Postgres throw, so treat them as "not found"
const getItem = (id) => (parseId(id) ? one(`${ITEM_SELECT} WHERE i.id = $1`, [parseId(id)]) : undefined);

// A real calendar date as YYYY-MM-DD, not in the future (a day of slack for time zones)
function validDate(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const real = d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  return real && +m[1] >= 2000 && d.getTime() <= Date.now() + 86_400_000;
}

// Hidden posts are seen only by their poster and moderators
const canSee = (item, req) => item && (!item.hidden || item.user_id === req.userId || req.isAdmin);

// Open, visible posts of the opposite type, same category, by other people
const candidatesFor = (item) => query(
  `${ITEM_SELECT} WHERE i.type = $1 AND i.category = $2 AND i.status = 'open' AND NOT i.hidden AND i.user_id != $3`,
  [item.type === 'lost' ? 'found' : 'lost', item.category, item.user_id]);

router.get('/categories', (_req, res) => res.json({ categories: CATEGORIES }));

// Open posts per category, for Explore (not limited like the feed)
router.get('/category-counts', async (_req, res) => {
  const rows = await query("SELECT category, COUNT(*)::int AS n FROM items WHERE status = 'open' AND NOT hidden GROUP BY category");
  res.json({ counts: Object.fromEntries(rows.map((r) => [r.category, r.n])) });
});

// Numbers for the home screen
router.get('/stats', async (_req, res) => {
  const row = await one(`
    SELECT COALESCE(SUM((type = 'lost' AND status = 'open')::int), 0)::int  AS lost_open,
           COALESCE(SUM((type = 'found' AND status = 'open')::int), 0)::int AS found_open,
           COALESCE(SUM((status = 'resolved')::int), 0)::int                AS reunited
    FROM items WHERE NOT hidden`);
  res.json(row);
});

// Feed: GET /api/items?type=lost|found&category=Keys&q=blue&status=open
router.get('/', async (req, res) => {
  const where = ['NOT i.hidden'];
  const params = [];
  const add = (value) => { params.push(value); return `$${params.length}`; };
  const { type, category, q } = req.query;
  const status = req.query.status || 'open';

  if (type === 'lost' || type === 'found') where.push(`i.type = ${add(type)}`);
  if (category && CATEGORIES.includes(category)) where.push(`i.category = ${add(category)}`);
  if (status !== 'all') where.push(`i.status = ${add(status)}`);
  if (q) {
    const like = add(`%${String(q).trim()}%`);
    where.push(`(i.title ILIKE ${like} OR i.description ILIKE ${like} OR i.location ILIKE ${like})`);
  }

  const items = await query(`${ITEM_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
               ORDER BY i.created_at DESC, i.id DESC LIMIT 100`, params);
  res.json({ items: items.map(withImageUrl) });
});

router.get('/mine', async (req, res) => {
  const items = await query(`${ITEM_SELECT} WHERE i.user_id = $1 ORDER BY i.created_at DESC, i.id DESC`, [req.userId]);
  res.json({ items: items.map(withImageUrl) });
});

router.get('/:id', async (req, res) => {
  const item = await getItem(req.params.id);
  if (!canSee(item, req)) return res.status(404).json({ error: 'Item not found' });

  const isOwner = item.user_id === req.userId;
  const response = { item: { ...withImageUrl(item), is_mine: isOwner } };
  if (!isOwner) {
    response.reported_by_me = Boolean(await one('SELECT 1 FROM reports WHERE item_id = $1 AND reporter_id = $2', [item.id, req.userId]));
  }

  if (isOwner) {
    // Owner sees every response (except from suspended accounts); contact details only for the ones they approved.
    response.claims = await query(`
      SELECT c.id, c.message, c.status, c.created_at, u.name AS claimant_name,
             CASE WHEN c.status = 'approved' THEN u.email END AS claimant_email,
             CASE WHEN c.status = 'approved' THEN u.phone END AS claimant_phone
      FROM claims c JOIN users u ON u.id = c.claimant_id
      WHERE c.item_id = $1 AND NOT u.banned ORDER BY c.created_at DESC`, [item.id]);
  } else {
    const mine = await one('SELECT id, message, status, created_at FROM claims WHERE item_id = $1 AND claimant_id = $2', [item.id, req.userId]);
    response.my_claim = mine || null;
    if (mine?.status === 'approved') {
      response.poster_contact = await one('SELECT email, phone FROM users WHERE id = $1', [item.user_id]);
    }
  }
  res.json(response);
});

router.get('/:id/matches', async (req, res) => {
  const item = await getItem(req.params.id);
  if (!canSee(item, req)) return res.status(404).json({ error: 'Item not found' });
  res.json({ matches: findMatches(item, await candidatesFor(item)).map(withImageUrl) });
});

router.post('/', writeBurst, upload.single('image'), async (req, res) => {
  const b = req.body;
  const type = b.type;
  const title = String(b.title || '').trim();
  const description = String(b.description || '').trim();
  const category = b.category;
  const location = String(b.location || '').trim();
  const date = String(b.date_occurred || '').trim() || new Date().toISOString().slice(0, 10);

  const fail = (msg) => res.status(400).json({ error: msg });
  if (type !== 'lost' && type !== 'found') return fail('Type must be "lost" or "found"');
  if (!title) return fail('Title is required');
  if (title.length > 80) return fail('Title must be 80 characters or fewer');
  if (!CATEGORIES.includes(category)) return fail('Choose a valid category');
  if (!location) return fail('Location is required');
  if (location.length > 100) return fail('Location must be 100 characters or fewer');
  if (description.length > 1000) return fail('Description must be 1000 characters or fewer');
  if (!validDate(date)) return fail('Date must be a real date like 2026-11-28, and not in the future');
  if (await countToday('items', 'user_id', req.userId) >= POSTS_PER_DAY) {
    return res.status(429).json({ error: `You can post up to ${POSTS_PER_DAY} items a day. Please try again tomorrow.` });
  }

  let imagePath = null;
  if (req.file) {
    // Shrunk and stripped of location data before it is stored (see images.js)
    imagePath = await saveImage(await prepareImage(req.file.buffer), `${crypto.randomBytes(12).toString('hex')}.jpg`);
  }

  const { id } = await one(`
    INSERT INTO items (user_id, type, title, description, category, location, date_occurred, image_path)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [req.userId, type, title, description, category, location, date, imagePath]);

  const item = await getItem(id);
  res.status(201).json({ item: withImageUrl(item) });

  // After replying: email owners of posts this one looks like a match for
  candidatesFor(item)
    .then((candidates) => notifyMatches(item, findMatches(item, candidates)))
    .catch((e) => console.error('[notify] matches failed:', e.message));
});

router.patch('/:id/status', async (req, res) => {
  const item = await getItem(req.params.id);
  if (!item) return res.status(404).json({ error: 'Item not found' });
  if (item.user_id !== req.userId) return res.status(403).json({ error: 'Only the poster can change this' });
  const { status } = req.body;
  if (status !== 'open' && status !== 'resolved') return res.status(400).json({ error: 'Invalid status' });
  // resolved_at records how long items take to get back to their owners (moderator stats)
  await query(`UPDATE items SET status = $1, resolved_at = CASE WHEN $1 = 'resolved' THEN now() END WHERE id = $2`, [status, item.id]);
  res.json({ item: withImageUrl(await getItem(item.id)) });
});

router.delete('/:id', async (req, res) => {
  const item = await getItem(req.params.id);
  if (!item) return res.status(404).json({ error: 'Item not found' });
  if (item.user_id !== req.userId) return res.status(403).json({ error: 'Only the poster can delete this' });
  await query('DELETE FROM items WHERE id = $1', [item.id]);
  await deleteImage(item.image_path);
  res.json({ ok: true });
});

// Respond to someone else's post ("This is mine" / "I found this")
router.post('/:id/claims', writeBurst, async (req, res) => {
  const item = await getItem(req.params.id);
  if (!canSee(item, req)) return res.status(404).json({ error: 'Item not found' });
  if (item.user_id === req.userId) return res.status(400).json({ error: 'You cannot respond to your own post' });
  if (item.status !== 'open') return res.status(400).json({ error: 'This item is already resolved' });

  const message = String(req.body.message || '').trim();
  if (message.length < 10) {
    return res.status(400).json({
      error: item.type === 'found'
        ? 'Describe the item in at least 10 characters so the finder can verify it is yours'
        : 'Tell the owner where you found it (at least 10 characters)',
    });
  }
  if (message.length > 1000) return res.status(400).json({ error: 'Keep your message under 1000 characters' });
  if (await one('SELECT 1 FROM claims WHERE item_id = $1 AND claimant_id = $2', [item.id, req.userId])) {
    return res.status(409).json({ error: 'You have already responded to this post' });
  }
  if (await countToday('claims', 'claimant_id', req.userId) >= RESPONSES_PER_DAY) {
    return res.status(429).json({ error: `You can send up to ${RESPONSES_PER_DAY} responses a day. Please try again tomorrow.` });
  }
  const claim = await one('INSERT INTO claims (item_id, claimant_id, message) VALUES ($1, $2, $3) RETURNING *', [item.id, req.userId, message]);
  res.status(201).json({ claim });

  one('SELECT name FROM users WHERE id = $1', [req.userId])
    .then((responder) => notifyNewResponse(item, responder.name))
    .catch((e) => console.error('[notify] response failed:', e.message));
});

// Report a post: { reason: spam | offensive | fake | personal_info | other, note? }
router.post('/:id/report', writeBurst, async (req, res) => {
  const item = await getItem(req.params.id);
  if (!canSee(item, req)) return res.status(404).json({ error: 'Item not found' });
  if (item.user_id === req.userId) return res.status(400).json({ error: 'You cannot report your own post' });
  const { reason } = req.body;
  if (!REPORT_REASONS.includes(reason)) return res.status(400).json({ error: 'Choose a reason' });
  const note = String(req.body.note || '').trim().slice(0, 500);

  const inserted = await one(`
    INSERT INTO reports (item_id, reporter_id, reason, note) VALUES ($1, $2, $3, $4)
    ON CONFLICT (item_id, reporter_id) DO NOTHING RETURNING id`, [item.id, req.userId, reason, note]);
  if (!inserted) return res.status(409).json({ error: 'You have already reported this post' });

  const { n } = await one('SELECT COUNT(*)::int AS n FROM reports WHERE item_id = $1', [item.id]);
  const hideNow = !item.hidden && n >= AUTO_HIDE_REPORTS;
  if (hideNow) await query('UPDATE items SET hidden = TRUE WHERE id = $1', [item.id]);
  res.status(201).json({ ok: true, hidden: item.hidden || hideNow });

  if (hideNow) notifyHidden(item, n).catch((e) => console.error('[notify] hidden failed:', e.message));
});

export default router;
