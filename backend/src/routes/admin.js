import { Router } from 'express';
import { one, parseId as numericId, query } from '../db.js';
import { isAdminEmail, requireAdmin, requireAuth } from '../auth.js';
import { deleteImage, publicImagePath } from '../storage.js';

// Moderation, for the accounts listed in ADMIN_EMAILS
const router = Router();
router.use(requireAuth, requireAdmin);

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

// Usage numbers for moderators (and for evaluating the pilot)
router.get('/stats', async (_req, res) => {
  const [totals, topPlaces, topCategories] = await Promise.all([
    one(`
      SELECT
        (SELECT COUNT(*)::int FROM users WHERE email_verified)                                         AS users,
        (SELECT COUNT(*)::int FROM users WHERE email_verified AND created_at > now() - interval '7 days') AS users_7d,
        (SELECT COUNT(*)::int FROM items)                                                              AS posts,
        (SELECT COUNT(*)::int FROM items WHERE created_at > now() - interval '7 days')                 AS posts_7d,
        (SELECT COUNT(*)::int FROM items WHERE type = 'lost')                                          AS lost,
        (SELECT COUNT(*)::int FROM items WHERE type = 'found')                                         AS found,
        (SELECT COUNT(*)::int FROM items WHERE status = 'resolved')                                    AS returned,
        (SELECT COUNT(*)::int FROM items WHERE image_path IS NOT NULL)                                 AS with_photo,
        (SELECT COUNT(*)::int FROM claims)                                                             AS responses,
        (SELECT COUNT(*)::int FROM claims WHERE status = 'approved')                                   AS approved,
        (SELECT COUNT(*)::int FROM reports)                                                            AS reports,
        (SELECT COUNT(*)::int FROM items WHERE hidden)                                                 AS hidden,
        (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM resolved_at - created_at) / 3600)
           FROM items WHERE resolved_at IS NOT NULL)                                                   AS median_hours_to_return`),
    query(`SELECT initcap(lower(trim(location))) AS name, COUNT(*)::int AS n FROM items
           GROUP BY 1 ORDER BY n DESC, name LIMIT 5`),
    query('SELECT category AS name, COUNT(*)::int AS n FROM items GROUP BY 1 ORDER BY n DESC, name LIMIT 5'),
  ]);
  const median = totals.median_hours_to_return;
  res.json({
    ...totals,
    median_hours_to_return: median == null ? null : Math.round(Number(median) * 10) / 10,
    return_rate: totals.posts ? Math.round((totals.returned / totals.posts) * 100) : 0,
    top_places: topPlaces,
    top_categories: topCategories,
  });
});

// Hide or restore a post. Restoring also clears its reports, so it isn't hidden again by the same ones.
router.patch('/items/:id', async (req, res) => {
  const id = numericId(req.params.id);
  if (typeof req.body.hidden !== 'boolean') return res.status(400).json({ error: 'hidden must be true or false' });
  const item = id && await one('UPDATE items SET hidden = $1, hidden_by_ban = FALSE WHERE id = $2 RETURNING id, hidden', [req.body.hidden, id]);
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

// Suspend or restore an account. Suspending hides that person's visible posts; restoring brings back exactly
// those (posts hidden because of reports stay hidden). Their pending responses are hidden from posters
// while suspended (see items.js and claims.js).
router.patch('/users/:id', async (req, res) => {
  const id = numericId(req.params.id);
  if (typeof req.body.banned !== 'boolean') return res.status(400).json({ error: 'banned must be true or false' });
  const target = id && await one('SELECT id, email FROM users WHERE id = $1', [id]);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.id === req.userId || isAdminEmail(target.email)) {
    return res.status(400).json({ error: 'Moderators cannot be suspended here' });
  }
  await query('UPDATE users SET banned = $1 WHERE id = $2', [req.body.banned, id]);
  if (req.body.banned) {
    await query('UPDATE items SET hidden = TRUE, hidden_by_ban = TRUE WHERE user_id = $1 AND NOT hidden', [id]);
  } else {
    await query('UPDATE items SET hidden = FALSE, hidden_by_ban = FALSE WHERE user_id = $1 AND hidden_by_ban', [id]);
  }
  res.json({ ok: true, banned: req.body.banned });
});

export default router;
