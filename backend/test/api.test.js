// End-to-end API tests against a private test server (see helpers.js). Run with: npm test
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, waitFor } from './helpers.js';

let s;
let asha; let bilal; let chen; let dev; let mod;
const found = { type: 'found', title: 'Blue steel water bottle', category: 'Bottle & Tiffin', location: 'Main canteen', description: 'Steel bottle with stickers' };

before(async () => {
  s = await startServer();
  asha = await s.user('Asha', 'asha@geu.ac.in');
  bilal = await s.user('Bilal', 'bilal@geu.ac.in');
  chen = await s.user('Chen', 'chen@geu.ac.in');
  dev = await s.user('Dev', 'dev@geu.ac.in');
  mod = await s.user('Mod', 'mod@geu.ac.in');
});
after(() => s?.stop());

describe('accounts', () => {
  test('only college emails can sign up', async () => {
    const r = await s.api('/auth/register', { method: 'POST', body: { name: 'X', email: 'x@gmail.com', password: 'test1234' } });
    assert.equal(r.status, 400);
    const lookalike = await s.api('/auth/register', { method: 'POST', body: { name: 'X', email: 'x@geu.ac.in.evil.com', password: 'test1234' } });
    assert.equal(lookalike.status, 400);
  });

  test('weak passwords are rejected', async () => {
    const r = await s.api('/auth/register', { method: 'POST', body: { name: 'X', email: 'weak@geu.ac.in', password: 'short' } });
    assert.equal(r.status, 400);
  });

  test('unverified accounts cannot log in', async () => {
    await s.api('/auth/register', { method: 'POST', body: { name: 'New', email: 'new@geu.ac.in', password: 'test1234' } });
    const r = await s.api('/auth/login', { method: 'POST', body: { email: 'new@geu.ac.in', password: 'test1234' } });
    assert.equal(r.status, 403);
    assert.equal(r.data.needsVerification, true);
  });

  test('wrong password and wrong code are rejected', async () => {
    assert.equal((await s.api('/auth/login', { method: 'POST', body: { email: 'asha@geu.ac.in', password: 'nope12345' } })).status, 401);
    assert.equal((await s.api('/auth/verify', { method: 'POST', body: { email: 'new@geu.ac.in', code: '000000' } })).status, 400);
  });

  test('protected routes need a login', async () => {
    assert.equal((await s.api('/items')).status, 401);
  });
});

describe('posts, responses and privacy', () => {
  let item; let claim;

  test('posting validates input', async () => {
    const r = await s.api('/items', { method: 'POST', token: asha.token, body: { ...found, category: 'Not a category' } });
    assert.equal(r.status, 400);
    const long = await s.api('/items', { method: 'POST', token: asha.token, body: { ...found, description: 'a'.repeat(1001) } });
    assert.equal(long.status, 400);
  });

  test('a valid post appears in the feed and search', async () => {
    const r = await s.api('/items', { method: 'POST', token: asha.token, body: found });
    assert.equal(r.status, 201);
    item = r.data.item;
    const feed = await s.api('/items?q=stickers', { token: bilal.token });
    assert.ok(feed.data.items.some((i) => i.id === item.id));
  });

  test('responses need a real description and cannot target your own post', async () => {
    assert.equal((await s.api(`/items/${item.id}/claims`, { method: 'POST', token: bilal.token, body: { message: 'mine' } })).status, 400);
    assert.equal((await s.api(`/items/${item.id}/claims`, { method: 'POST', token: asha.token, body: { message: 'this is my own post' } })).status, 400);
  });

  test('responding emails the poster but shares no contact details', async () => {
    const before = s.mails().length;
    const r = await s.api(`/items/${item.id}/claims`, { method: 'POST', token: bilal.token, body: { message: 'It has a Batman sticker on the cap' } });
    assert.equal(r.status, 201);
    claim = r.data.claim;
    const mail = await waitFor(() => s.mails().slice(before).find((l) => l.includes('asha@geu.ac.in')));
    assert.ok(mail, 'poster should be emailed');
    assert.equal((await s.api('/claims/pending-count', { token: asha.token })).data.count, 1);

    const forBilal = await s.api(`/items/${item.id}`, { token: bilal.token });
    assert.equal(forBilal.data.poster_contact, undefined, 'no contact before approval');
    const forAsha = await s.api(`/items/${item.id}`, { token: asha.token });
    assert.equal(forAsha.data.claims[0].claimant_email, null, 'no contact before approval');
  });

  test('only the poster can approve, and approval reveals contacts to both', async () => {
    assert.equal((await s.api(`/claims/${claim.id}`, { method: 'PATCH', token: bilal.token, body: { status: 'approved' } })).status, 403);
    const before = s.mails().length;
    assert.equal((await s.api(`/claims/${claim.id}`, { method: 'PATCH', token: asha.token, body: { status: 'approved' } })).status, 200);
    assert.ok(await waitFor(() => s.mails().slice(before).find((l) => l.includes('bilal@geu.ac.in'))), 'responder should be emailed');
    assert.equal((await s.api(`/items/${item.id}`, { token: bilal.token })).data.poster_contact.email, 'asha@geu.ac.in');
    assert.equal((await s.api(`/items/${item.id}`, { token: asha.token })).data.claims[0].claimant_email, 'bilal@geu.ac.in');
  });

  test('a matching post emails the owner of the similar post', async () => {
    const before = s.mails().length;
    await s.api('/items', { method: 'POST', token: chen.token, body: { type: 'lost', title: 'Steel water bottle, blue', category: 'Bottle & Tiffin', location: 'Canteen', description: 'stickers on it' } });
    assert.ok(await waitFor(() => s.mails().slice(before).find((l) => l.includes('asha@geu.ac.in'))), 'owner of the similar post should be emailed');
  });

  test('turning emails off stops notifications', async () => {
    const r = await s.api('/auth/me', { method: 'PATCH', token: asha.token, body: { notify_email: false } });
    assert.equal(r.data.user.notify_email, false);
    const before = s.mails().length;
    await s.api('/items', { method: 'POST', token: dev.token, body: { type: 'lost', title: 'Blue steel bottle', category: 'Bottle & Tiffin', location: 'Main canteen', description: 'stickers' } });
    await new Promise((r2) => setTimeout(r2, 500));
    assert.ok(!s.mails().slice(before).some((l) => l.includes('asha@geu.ac.in')));
  });

  test('marking returned takes the post out of the open feed', async () => {
    await s.api(`/items/${item.id}/status`, { method: 'PATCH', token: asha.token, body: { status: 'resolved' } });
    const feed = await s.api('/items', { token: bilal.token });
    assert.ok(!feed.data.items.some((i) => i.id === item.id));
  });
});

describe('abuse protection and moderation', () => {
  let target;

  before(async () => {
    target = (await s.api('/items', { method: 'POST', token: bilal.token, body: { type: 'lost', title: 'Spammy post', category: 'Other', location: 'Somewhere' } })).data.item;
  });

  test('CORS only allows the app and local development', async () => {
    const origin = async (o) => (await fetch(`${s.base}/health`, { headers: { origin: o } })).headers.get('access-control-allow-origin');
    assert.equal(await origin('https://lostfound-mobile.vercel.app'), 'https://lostfound-mobile.vercel.app');
    assert.equal(await origin('http://localhost:8081'), 'http://localhost:8081');
    assert.equal(await origin('https://evil.example.com'), null);
  });

  test('reports: one per person, not on your own post, valid reasons only', async () => {
    assert.equal((await s.api(`/items/${target.id}/report`, { method: 'POST', token: asha.token, body: { reason: 'spam' } })).status, 201);
    assert.equal((await s.api(`/items/${target.id}/report`, { method: 'POST', token: asha.token, body: { reason: 'spam' } })).status, 409);
    assert.equal((await s.api(`/items/${target.id}/report`, { method: 'POST', token: bilal.token, body: { reason: 'spam' } })).status, 400);
    assert.equal((await s.api(`/items/${target.id}/report`, { method: 'POST', token: chen.token, body: { reason: 'whatever' } })).status, 400);
  });

  test('three reports hide the post and email the moderator', async () => {
    const before = s.mails().length;
    await s.api(`/items/${target.id}/report`, { method: 'POST', token: chen.token, body: { reason: 'fake' } });
    const r = await s.api(`/items/${target.id}/report`, { method: 'POST', token: dev.token, body: { reason: 'offensive' } });
    assert.equal(r.data.hidden, true);
    assert.ok(await waitFor(() => s.mails().slice(before).find((l) => l.includes('mod@geu.ac.in'))));
    assert.equal((await s.api(`/items/${target.id}`, { token: asha.token })).status, 404, 'hidden from others');
    assert.equal((await s.api(`/items/${target.id}`, { token: bilal.token })).data.item.hidden, true, 'poster still sees it');
  });

  test('only moderators can moderate', async () => {
    assert.equal((await s.api('/admin/reports', { token: asha.token })).status, 403);
    const q = await s.api('/admin/reports', { token: mod.token });
    assert.equal(q.data.items.find((i) => i.id === target.id).report_count, 3);
  });

  test('restoring a post clears its reports', async () => {
    await s.api(`/admin/items/${target.id}`, { method: 'PATCH', token: mod.token, body: { hidden: false } });
    assert.equal((await s.api(`/items/${target.id}`, { token: asha.token })).status, 200);
    assert.ok(!(await s.api('/admin/reports', { token: mod.token })).data.items.some((i) => i.id === target.id));
  });

  test('suspension takes effect immediately and can be undone', async () => {
    assert.equal((await s.api(`/admin/users/${mod.user.id}`, { method: 'PATCH', token: mod.token, body: { banned: true } })).status, 400);
    await s.api(`/admin/users/${bilal.user.id}`, { method: 'PATCH', token: mod.token, body: { banned: true } });
    assert.equal((await s.api('/auth/me', { token: bilal.token })).status, 403);
    assert.equal((await s.api('/auth/login', { method: 'POST', body: { email: 'bilal@geu.ac.in', password: 'test1234' } })).status, 403);
    await s.api(`/admin/users/${bilal.user.id}`, { method: 'PATCH', token: mod.token, body: { banned: false } });
    assert.equal((await s.api('/auth/me', { token: bilal.token })).status, 200);
  });

  test('bursts of writes are slowed down', async () => {
    const statuses = [];
    for (let i = 0; i < 7; i++) {
      statuses.push((await s.api('/items', { method: 'POST', token: dev.token, body: { type: 'found', title: `Burst ${i}`, category: 'Keys', location: 'Gate' } })).status);
    }
    assert.ok(statuses.includes(429), `expected a 429, got ${statuses}`);
  });

  test('moderators get usage stats, including time to return', async () => {
    assert.equal((await s.api('/admin/stats', { token: asha.token })).status, 403);
    const { status, data } = await s.api('/admin/stats', { token: mod.token });
    assert.equal(status, 200);
    assert.equal(data.users, 5);
    assert.equal(data.returned, 1);
    assert.ok(data.posts >= 5 && data.return_rate > 0);
    assert.ok(typeof data.median_hours_to_return === 'number' && data.median_hours_to_return >= 0);
    assert.equal(data.top_categories[0].name.length > 0, true);
  });

  test('the server logged no unexpected errors', () => {
    assert.ok(!/Something went wrong|\n\s+at /.test(s.output()), s.output().slice(-1500));
  });
});
