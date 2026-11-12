import jwt from 'jsonwebtoken';
import { one } from './db.js';

const DEV_SECRET = 'dev-only-secret-change-me';
export const JWT_SECRET = process.env.JWT_SECRET || DEV_SECRET;

if (JWT_SECRET === DEV_SECRET) {
  console.warn('[auth] JWT_SECRET not set — using an insecure development secret.');
}

// Moderators are chosen by email on the server, e.g. ADMIN_EMAILS=you@geu.ac.in (comma-separated),
// so nobody can make themselves one from the app
export const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || '')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);
export const isAdminEmail = (email) => ADMIN_EMAILS.includes(String(email || '').toLowerCase());

export const SUSPENDED = 'This account has been suspended. Contact your campus lost property desk if you think this is a mistake.';

export function signToken(user) {
  return jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '7d' });
}

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please log in first' });
  let id;
  try {
    id = jwt.verify(token, JWT_SECRET).id;
  } catch {
    return res.status(401).json({ error: 'Session expired, please log in again' });
  }
  // Looked up on every request, so a suspension takes effect at once instead of when the token expires
  const user = await one('SELECT id, email, banned FROM users WHERE id = $1', [id]);
  if (!user) return res.status(401).json({ error: 'Session expired, please log in again' });
  if (user.banned) return res.status(403).json({ error: SUSPENDED, suspended: true });
  req.userId = user.id;
  req.isAdmin = isAdminEmail(user.email);
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.isAdmin) return res.status(403).json({ error: 'Only moderators can do this' });
  next();
}
