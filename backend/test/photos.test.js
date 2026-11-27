// Photo uploads are shrunk and stripped of metadata (location data) before they are stored
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { startServer } from './helpers.js';

let s;
let user;
const fields = { type: 'found', title: 'Black umbrella', category: 'Umbrella', location: 'Gate 2' };

before(async () => {
  s = await startServer({ port: 4310 });
  user = await s.user('Photo Tester', 'photos@geu.ac.in');
});
after(() => s?.stop());

test('a large photo is shrunk to 1280 px and its metadata is removed', async () => {
  // A 3000 x 2000 photo carrying EXIF data, like one straight from a phone camera
  const original = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#3366cc' } })
    .withExif({ IFD0: { Artist: 'Secret Person', ImageDescription: 'taken at home' } })
    .jpeg({ quality: 95 })
    .toBuffer();
  assert.ok((await sharp(original).metadata()).exif, 'test photo should start with EXIF data');

  const r = await s.upload('/items', { token: user.token, fields, file: { buffer: original, name: 'IMG_0001.png', type: 'image/png' } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.match(r.data.item.image_url, /\.jpg$/);

  const stored = readFileSync(path.join(s.uploadDir, path.basename(r.data.item.image_url)));
  const meta = await sharp(stored).metadata();
  assert.equal(meta.format, 'jpeg');
  assert.equal(Math.max(meta.width, meta.height), 1280);
  assert.equal(meta.exif, undefined, 'EXIF (including any GPS location) must be stripped');
  assert.ok(!stored.includes(Buffer.from('Secret Person')));
});

test('small photos are not enlarged', async () => {
  const small = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#cc3366' } }).png().toBuffer();
  const r = await s.upload('/items', { token: user.token, fields, file: { buffer: small, name: 'small.png', type: 'image/png' } });
  assert.equal(r.status, 201);
  const meta = await sharp(readFileSync(path.join(s.uploadDir, path.basename(r.data.item.image_url)))).metadata();
  assert.equal(meta.width, 400);
});

test('a file that only pretends to be an image is rejected politely', async () => {
  const r = await s.upload('/items', { token: user.token, fields, file: { buffer: Buffer.from('not really a picture'), name: 'fake.jpg', type: 'image/jpeg' } });
  assert.equal(r.status, 400);
  assert.match(r.data.error, /could not be read/);
});
