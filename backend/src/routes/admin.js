import { Router } from 'express';
import { one, query } from '../db.js';
import { isAdminEmail, requireAdmin, requireAuth } from '../auth.js';
import { deleteImage, publicImagePath } from '../storage.js';

// Moderation, for the accounts listed in ADMIN_EMAILS
const router = Router();
router.use(requireAuth, requireAdmin);

const numericId = (id) => (/^\d+$/.test(String(id)) ? Number(id) : null);

// Posts that were reported or are hidden, most urgent first, with what reporters said
router.get('/reports', async (_req, res) => {
  const items = await query(`
    SELECT i.id, i.title, i.type, i.category, i.location, i.image_path, i.hidden, i.status, i.created_at, i.user_id,
           u.name AS poster_name, u.email AS poster_email, u.banned AS poster_banned,
           COUNT(r.id)::int AS report_count,
           MAX(r.created_at) AS last_reported,
           COALESCE(json_agg(json_build_object('reason', r.reason, 'note', r.note) ORDER BY r.created_at DESC)
                    FILTER (WHERE r.id IS NOT NULL), '[]') AS reports
    FROM items i
    JOIN users u ON u.id = i.user_id
    LEFT JOIN reports r ON r.item_id = i.id
    GROUP BY i.id, u.id
    HAVING COUNT(r.id) > 0 OR i.hidden
    ORDER BY i.hidden DESC, COUNT(r.id) DESC, MAX(r.created_at) DESC NULLS LAST
    LIMIT 200`);
  res.json({ items: items.map((i) => ({ ...i, image_url: publicImagePath(i.image_path) })) });
});

// Hide or restore a post. Restoring also clears its reports, so it isn't hidden again by the same ones.
router.patch('/items/:id', async (req, res) => {
  const id = numericId(req.params.id);
  if (typeof req.body.hidden !== 'boolean') return res.status(400).json({ error: 'hidden must be true or false' });
  const item = id && await one('UPDATE items SET hidden = $1 WHERE id = $2 RETURNING id, hidden', [req.body.hidden, id]);
  if (!item) return res.status(404).json({ error: 'Item not found' });
  if (!req.body.hidden) await query('DELETE FROM reports WHERE item_id = $1', [id]);
  res.json({ item });
});

router.delete('/items/:id', async (req, res) => {
  const id = numericId(req.params.id);
  const item = id && await one('DELETE FROM items WHERE id = $1 RETURNING image_path', [id]);
  if (!item) return res.status(404).json({ error: 'Item not found' });
  await deleteImage(item.image_path);
  res.json({ ok: true });
});

// Suspend or restore an account. Suspending also hides all of that person's posts.
router.patch('/users/:id', async (req, res) => {
  const id = numericId(req.params.id);
  if (typeof req.body.banned !== 'boolean') return res.status(400).json({ error: 'banned must be true or false' });
  const target = id && await one('SELECT id, email FROM users WHERE id = $1', [id]);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.id === req.userId || isAdminEmail(target.email)) {
    return res.status(400).json({ error: 'Moderators cannot be suspended here' });
  }
  await query('UPDATE users SET banned = $1 WHERE id = $2', [req.body.banned, id]);
  if (req.body.banned) await query('UPDATE items SET hidden = TRUE WHERE user_id = $1', [id]);
  res.json({ ok: true, banned: req.body.banned });
});

export default router;
