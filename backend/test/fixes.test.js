// Regression tests for the problems found in the pre-demo review
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';

let s;
let owner; let finder; let r1; let r2; let r3; let mod; let dater; let r4;
const post = (token, body) => s.api('/items', { method: 'POST', token, body: { type: 'found', title: 'Grey hoodie', category: 'Clothing', location: 'Auditorium', ...body } });
// The newest code printed for an email (codes are printed instead of emailed in tests)
const latestCode = (email) => [...s.output().matchAll(new RegExp(`To: ${email.replace(/[.+]/g, '\\$&')} \\| [^|]+\\| CODE: (\\d{6})`, 'g'))].at(-1)?.[1];

before(async () => {
  s = await startServer({ port: 4320 });
  owner = await s.user('Owner', 'owner@geu.ac.in');
  finder = await s.user('Finder', 'finder@geu.ac.in');
  r1 = await s.user('R1', 'r1@geu.ac.in');
  r2 = await s.user('R2', 'r2@geu.ac.in');
  r3 = await s.user('R3', 'r3@geu.ac.in');
  mod = await s.user('Mod', 'mod@geu.ac.in');
  // Separate accounts for the busier tests, so the 6-writes-a-minute burst limit doesn't interfere
  dater = await s.user('Dater', 'dater@geu.ac.in');
  r4 = await s.user('R4', 'r4@geu.ac.in');
});
after(() => s?.stop());

test('ids too large for the database give 404, not a server error', async () => {
  assert.equal((await s.api('/items/99999999999', { token: owner.token })).status, 404);
  assert.equal((await s.api('/claims/99999999999', { method: 'PATCH', token: owner.token, body: { status: 'approved' } })).status, 404);
  assert.equal((await s.api('/admin/items/99999999999', { method: 'PATCH', token: mod.token, body: { hidden: true } })).status, 404);
});

test('dates must be real YYYY-MM-DD dates and not in the future', async () => {
  for (const bad of ['12/05/2026', '2026-02-30', '2999-01-01', 'abc 1', '5']) {
    const r = await post(dater.token, { date_occurred: bad });
    assert.equal(r.status, 400, `${bad} should be rejected`);
  }
  assert.equal((await post(r4.token, { date_occurred: '2026-01-15' })).status, 201);
});

test('guesses sent at the same moment cannot get past the 5-attempt limit', async () => {
  await s.api('/auth/register', { method: 'POST', body: { name: 'Racer', email: 'racer@geu.ac.in', password: 'test1234' } });
  const code = latestCode('racer@geu.ac.in');
  const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
  const replies = await Promise.all(Array.from({ length: 12 }, () =>
    s.api('/auth/verify', { method: 'POST', body: { email: 'racer@geu.ac.in', code: wrong } })));
  const checked = replies.filter((r) => /Incorrect code/.test(r.data.error || '')).length;
  assert.ok(checked <= 5, `only 5 guesses may be checked, got ${checked}`);
  // The code is now used up, even the right one
  const right = await s.api('/auth/verify', { method: 'POST', body: { email: 'racer@geu.ac.in', code } });
  assert.equal(right.status, 400);
});

test('failed logins for one account do not lock out others on the same network', async () => {
  let last;
  for (let i = 0; i < 21; i++) last = await s.api('/auth/login', { method: 'POST', body: { email: 'r3@geu.ac.in', password: 'wrong1234' } });
  assert.equal(last.status, 429, 'the targeted account is slowed down');
  const other = await s.api('/auth/login', { method: 'POST', body: { email: 'r2@geu.ac.in', password: 'test1234' } });
  assert.equal(other.status, 200, 'another student on the same network can still log in');
});

test('resetting the password logs out other devices', async () => {
  const oldToken = finder.token;
  await s.api('/auth/forgot', { method: 'POST', body: { email: 'finder@geu.ac.in' } });
  const code = latestCode('finder@geu.ac.in');
  const r = await s.api('/auth/reset', { method: 'POST', body: { email: 'finder@geu.ac.in', code, password: 'newpass123' } });
  assert.equal(r.status, 200);
  assert.equal((await s.api('/auth/me', { token: oldToken })).status, 401, 'old session ended');
  assert.equal((await s.api('/auth/me', { token: r.data.token })).status, 200, 'new session works');
  finder = r.data;
});

test('a suspended person\'s responses are hidden from posters and cannot be approved', async () => {
  const item = (await post(owner.token, { title: 'Blue wallet', category: 'Wallet & Cash' })).data.item;
  const claim = (await s.api(`/items/${item.id}/claims`, { method: 'POST', token: r1.token, body: { message: 'It has my library card inside' } })).data.claim;
  assert.equal((await s.api('/claims/pending-count', { token: owner.token })).data.count, 1);

  await s.api(`/admin/users/${r1.user.id}`, { method: 'PATCH', token: mod.token, body: { banned: true } });
  assert.equal((await s.api(`/items/${item.id}`, { token: owner.token })).data.claims.length, 0);
  assert.equal((await s.api('/claims/pending-count', { token: owner.token })).data.count, 0);
  assert.equal((await s.api(`/claims/${claim.id}`, { method: 'PATCH', token: owner.token, body: { status: 'approved' } })).status, 404);

  await s.api(`/admin/users/${r1.user.id}`, { method: 'PATCH', token: mod.token, body: { banned: false } });
  assert.equal((await s.api(`/items/${item.id}`, { token: owner.token })).data.claims.length, 1);
});

test('lifting a suspension restores posts hidden by it, but not posts hidden by reports', async () => {
  const reported = (await post(r2.token, { title: 'Reported post' })).data.item;
  const normal = (await post(r2.token, { title: 'Normal post' })).data.item;
  for (const u of [r1, r3, r4]) {
    await s.api(`/items/${reported.id}/report`, { method: 'POST', token: u.token, body: { reason: 'spam' } });
  }
  await s.api(`/admin/users/${r2.user.id}`, { method: 'PATCH', token: mod.token, body: { banned: true } });
  assert.equal((await s.api(`/items/${normal.id}`, { token: owner.token })).status, 404);
  await s.api(`/admin/users/${r2.user.id}`, { method: 'PATCH', token: mod.token, body: { banned: false } });
  assert.equal((await s.api(`/items/${normal.id}`, { token: owner.token })).status, 200, 'restored');
  assert.equal((await s.api(`/items/${reported.id}`, { token: owner.token })).status, 404, 'still hidden by reports');
});

test('"My responses" leaves out posts hidden by moderation', async () => {
  const item = (await post(owner.token, { title: 'Red umbrella', category: 'Umbrella' })).data.item;
  await s.api(`/items/${item.id}/claims`, { method: 'POST', token: r3.token, body: { message: 'Mine has a wooden handle' } });
  assert.ok((await s.api('/claims/mine', { token: r3.token })).data.claims.some((c) => c.item_id === item.id));
  await s.api(`/admin/items/${item.id}`, { method: 'PATCH', token: mod.token, body: { hidden: true } });
  assert.ok(!(await s.api('/claims/mine', { token: r3.token })).data.claims.some((c) => c.item_id === item.id));
});

test('category counts cover all open, visible posts', async () => {
  const { data } = await s.api('/items/category-counts', { token: owner.token });
  const feed = (await s.api('/items', { token: owner.token })).data.items;
  const fromFeed = feed.filter((i) => i.category === 'Clothing').length;
  assert.equal(data.counts.Clothing, fromFeed);
  assert.equal(data.counts.Umbrella, undefined, 'the hidden umbrella post is not counted');
});
