import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { one, query } from '../db.js';
import { isAdminEmail, requireAuth, signToken, SUSPENDED } from '../auth.js';
import { sendCode } from '../mailer.js';

const router = Router();

// Only allow sign-ups from your institution, e.g. ALLOWED_EMAIL_DOMAIN=geu.ac.in
// Several domains: ALLOWED_EMAIL_DOMAIN=geu.ac.in,gehu.ac.in   (empty = anyone can sign up)
const ALLOWED_DOMAINS = (process.env.ALLOWED_EMAIL_DOMAIN || '')
  .split(',')
  .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
  .filter(Boolean);

// Exact match on the part after "@", so "x@geu.ac.in.evil.com" or "x@notgeu.ac.in" don't pass
const isAllowedEmail = (email) =>
  ALLOWED_DOMAINS.length === 0 || ALLOWED_DOMAINS.includes(email.slice(email.lastIndexOf('@') + 1));
const DOMAIN_ERROR = () => `Only college emails can sign up. Use your ${ALLOWED_DOMAINS.map((d) => '@' + d).join(' or ')} address.`;

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

// Slows down password guessing and stops anyone using the server to spam inboxes.
// Counted per network address AND email, because a whole campus Wi-Fi often shares one address:
// one person's failed logins must not lock out everyone else on the same network.
const limiterOptions = {
  windowMs: 15 * 60 * 1000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' },
};
const perAccount = rateLimit({
  ...limiterOptions,
  limit: 20,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${normEmail(req.body?.email)}`,
});
// A much higher backstop per address, so one network can't hammer many accounts
const perNetwork = rateLimit({ ...limiterOptions, limit: 500 });
const authLimiter = [perNetwork, perAccount];

const publicUser = (u) => ({
  id: u.id, name: u.name, email: u.email, phone: u.phone, notify_email: u.notify_email, is_admin: isAdminEmail(u.email),
});
// Logs the user in, unless a moderator has suspended the account
const startSession = (res, user) => (user.banned
  ? res.status(403).json({ error: SUSPENDED, suspended: true })
  : res.json({ token: signToken(user), user: publicUser(user) }));
const findUser = (email) => one('SELECT * FROM users WHERE email = $1', [normEmail(email)]);
const normEmail = (email) => String(email || '').trim().toLowerCase();
const hashCode = (code) => crypto.createHash('sha256').update(String(code)).digest('hex');

function validPassword(password) {
  return password.length >= 8 && /[a-zA-Z]/.test(password) && /\d/.test(password);
}
const PASSWORD_RULE = 'Password must be at least 8 characters and include a letter and a number';

// Creates a fresh 6-digit code and emails it. Returns { cooldown: seconds } if one was sent too recently.
async function issueCode(user, purpose) {
  const last = await one(
    'SELECT created_at FROM email_codes WHERE user_id = $1 AND purpose = $2 ORDER BY id DESC LIMIT 1', [user.id, purpose]);
  const since = last ? Date.now() - last.created_at : Infinity;
  if (since < RESEND_COOLDOWN_MS) return { cooldown: Math.ceil((RESEND_COOLDOWN_MS - since) / 1000) };

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await query('DELETE FROM email_codes WHERE user_id = $1 AND purpose = $2', [user.id, purpose]);
  await query('INSERT INTO email_codes (user_id, purpose, code_hash, expires_at, created_at) VALUES ($1, $2, $3, $4, $5)',
    [user.id, purpose, hashCode(code), Date.now() + CODE_TTL_MS, Date.now()]);
  await sendCode(user.email, user.name, code, purpose); // throws if the email can't be sent
  return { sent: true };
}

// Returns an error message, or null if the code is correct (the code is then used up)
async function checkCode(user, purpose, code) {
  const row = await one('SELECT * FROM email_codes WHERE user_id = $1 AND purpose = $2 ORDER BY id DESC LIMIT 1', [user.id, purpose]);
  if (!row || row.expires_at < Date.now()) return 'This code has expired. Tap "Resend code" to get a new one.';

  // Use up one attempt BEFORE comparing, in a single statement, so many guesses sent at the same moment
  // can't all read "0 attempts" and slip past the limit
  const used = await one('UPDATE email_codes SET attempts = attempts + 1 WHERE id = $1 AND attempts < $2 RETURNING attempts',
    [row.id, MAX_ATTEMPTS]);
  if (!used) return 'Too many wrong attempts. Tap "Resend code" to get a new one.';

  const ok = crypto.timingSafeEqual(Buffer.from(hashCode(String(code).trim())), Buffer.from(row.code_hash));
  if (!ok) {
    const left = MAX_ATTEMPTS - used.attempts;
    return left > 0 ? `Incorrect code. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong attempts. Tap "Resend code" to get a new one.';
  }
  await query('DELETE FROM email_codes WHERE user_id = $1 AND purpose = $2', [user.id, purpose]);
  return null;
}

const MAIL_FAILED = "We couldn't send the email right now. Tap \"Resend code\" in a minute.";

// Lets the app show "Use your @geu.ac.in email" before the user types anything
router.get('/config', (_req, res) => res.json({ allowedDomains: ALLOWED_DOMAINS }));

router.post('/register', authLimiter, async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = normEmail(req.body.email);
  const phone = String(req.body.phone || '').trim() || null;
  const password = String(req.body.password || '');

  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email and password are required' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email address' });
  }
  if (!isAllowedEmail(email)) return res.status(400).json({ error: DOMAIN_ERROR() });
  if (!validPassword(password)) return res.status(400).json({ error: PASSWORD_RULE });
  if (await findUser(email)) {
    return res.status(409).json({ error: 'An account with this email already exists. Log in, or use "Forgot password".' });
  }

  const user = await one(
    'INSERT INTO users (name, email, phone, password_hash, email_verified) VALUES ($1, $2, $3, $4, FALSE) RETURNING *',
    [name, email, phone, bcrypt.hashSync(password, 10)]);

  try {
    await issueCode(user, 'verify');
    res.status(201).json({ needsVerification: true, email });
  } catch (e) {
    console.error('[mail] send failed:', e.message);
    res.status(201).json({ needsVerification: true, email, warning: MAIL_FAILED });
  }
});

router.post('/login', authLimiter, async (req, res) => {
  const user = await findUser(req.body.email);
  if (!user || !bcrypt.compareSync(String(req.body.password || ''), user.password_hash)) {
    return res.status(401).json({ error: 'Incorrect email or password' });
  }
  if (!user.email_verified) {
    // Send a fresh code (unless one went out in the last minute) and send them to the verify screen
    let warning;
    try { await issueCode(user, 'verify'); } catch { warning = MAIL_FAILED; }
    return res.status(403).json({
      error: `Please verify your email first. We sent a code to ${user.email}.`,
      needsVerification: true, email: user.email, warning,
    });
  }
  startSession(res, user);
});

router.post('/verify', authLimiter, async (req, res) => {
  const user = await findUser(req.body.email);
  if (!user) return res.status(400).json({ error: 'Incorrect code' });
  if (user.email_verified) return res.status(400).json({ error: 'This email is already verified. Please log in.' });

  const error = await checkCode(user, 'verify', req.body.code);
  if (error) return res.status(400).json({ error });

  await query('UPDATE users SET email_verified = TRUE WHERE id = $1', [user.id]);
  startSession(res, user);
});

router.post('/resend', authLimiter, async (req, res) => {
  const purpose = req.body.purpose === 'reset' ? 'reset' : 'verify';
  const user = await findUser(req.body.email);
  // Same reply whether or not the account exists, so this can't be used to discover emails
  const ok = { ok: true, message: 'If that account needs a code, a new one is on its way.' };
  if (!user || (purpose === 'verify' && user.email_verified)) return res.json(ok);

  try {
    const result = await issueCode(user, purpose);
    if (result.cooldown) {
      return res.status(429).json({ error: `Please wait ${result.cooldown}s before asking for another code.`, retryAfter: result.cooldown });
    }
    res.json(ok);
  } catch (e) {
    console.error('[mail] send failed:', e.message);
    res.status(502).json({ error: MAIL_FAILED });
  }
});

router.post('/forgot', authLimiter, async (req, res) => {
  const user = await findUser(req.body.email);
  if (user) {
    try { await issueCode(user, 'reset'); } catch (e) { console.error('[mail] send failed:', e.message); }
  }
  res.json({ ok: true, message: 'If an account exists for that email, we sent a reset code.' });
});

router.post('/reset', authLimiter, async (req, res) => {
  const password = String(req.body.password || '');
  if (!validPassword(password)) return res.status(400).json({ error: PASSWORD_RULE });
  const user = await findUser(req.body.email);
  if (!user) return res.status(400).json({ error: 'Incorrect code' });

  const error = await checkCode(user, 'reset', req.body.code);
  if (error) return res.status(400).json({ error });

  // Receiving the code also proves they own the email
  // Bumping token_version logs out every other device, e.g. if someone else had the old password
  const updated = await one(`UPDATE users SET password_hash = $1, email_verified = TRUE, token_version = token_version + 1
                             WHERE id = $2 RETURNING *`, [bcrypt.hashSync(password, 10), user.id]);
  startSession(res, updated);
});

router.get('/me', requireAuth, async (req, res) => {
  const user = await one('SELECT * FROM users WHERE id = $1', [req.userId]);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ user: publicUser(user) });
});

// Settings the user can change themselves: { notify_email: true|false }
router.patch('/me', requireAuth, async (req, res) => {
  if (typeof req.body.notify_email !== 'boolean') return res.status(400).json({ error: 'notify_email must be true or false' });
  const user = await one('UPDATE users SET notify_email = $1 WHERE id = $2 RETURNING *', [req.body.notify_email, req.userId]);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ user: publicUser(user) });
});

export default router;
