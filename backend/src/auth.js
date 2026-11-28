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

// v is the user's token_version: changing the password bumps it, which ends sessions on other devices
export function signToken(user) {
  return jwt.sign({ id: user.id, v: user.token_version || 0 }, JWT_SECRET, { expiresIn: '7d' });
}

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please log in first' });
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Session expired, please log in again' });
  }
  // Looked up on every request, so a suspension or password change takes effect at once
  const user = await one('SELECT id, email, banned, token_version FROM users WHERE id = $1', [payload.id]);
  if (!user || (payload.v || 0) !== user.token_version) return res.status(401).json({ error: 'Session expired, please log in again' });
  if (user.banned) return res.status(403).json({ error: SUSPENDED, suspended: true });
  req.userId = user.id;
  req.isAdmin = isAdminEmail(user.email);
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.isAdmin) return res.status(403).json({ error: 'Only moderators can do this' });
  next();
}
