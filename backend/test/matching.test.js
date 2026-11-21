import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findMatches, scoreMatch, tokenize } from '../src/matching.js';

const lost = { title: 'Black HP laptop charger', description: '65W, black cable', location: 'Library', date_occurred: '2026-11-10' };

test('tokenize drops short words and stopwords', () => {
  assert.deepEqual([...tokenize('Lost my black HP charger at the Library')], ['black', 'hp', 'charger', 'library']);
});

test('a near-identical found post scores high', () => {
  const found = { title: 'HP charger, black', description: 'black laptop charger', location: 'Library 2nd floor', date_occurred: '2026-11-11' };
  assert.ok(scoreMatch(lost, found) > 0.6);
});

test('an unrelated post scores low', () => {
  const found = { title: 'Red pencil case', description: 'pens inside', location: 'Canteen', date_occurred: '2026-10-01' };
  assert.ok(scoreMatch(lost, found) < 0.1);
});

test('same place and day alone do not count as a strong match', () => {
  const found = { title: 'Blue umbrella', description: '', location: 'Library', date_occurred: '2026-11-10' };
  assert.ok(scoreMatch(lost, found) <= 0.3);
});

test('findMatches ranks best first, filters weak ones and respects the limit', () => {
  const candidates = [
    { id: 1, title: 'Red pencil case', description: '', location: 'Canteen', date_occurred: '2026-10-01' },
    { id: 2, title: 'HP laptop charger', description: 'black', location: 'Library', date_occurred: '2026-11-10' },
    { id: 3, title: 'Black charger', description: '', location: 'Hostel', date_occurred: '2026-11-12' },
  ];
  const result = findMatches(lost, candidates, 1);
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 2);
  assert.ok(!findMatches(lost, candidates).some((m) => m.id === 1));
});
