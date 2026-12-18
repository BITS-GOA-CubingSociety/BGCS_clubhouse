import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@libsql/client';
import { handleApi } from './api.mjs';
import { asClubhouseDatabase } from './libsql.mjs';
import { migrateClubhouseDatabase } from './migrate-libsql.mjs';

test('Vercel database adapter applies all migrations and persists clubhouse features', async (t) => {
  const client = createClient({ url: 'file::memory:' });
  t.after(() => client.close());
  assert.equal((await migrateClubhouseDatabase(client)).length, 3);
  assert.deepEqual(await migrateClubhouseDatabase(client), []);

  const db = asClubhouseDatabase(client);
  const organizer = { id: 'organizer', canManageEvents: true };
  const member = { id: 'member' };
  async function call(path, identity, method = 'GET', body) {
    const request = new Request('https://bgcs.example/api/' + path, {
      method, headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const response = await handleApi(request, db, identity);
    const result = await response.json();
    assert.equal(response.ok, true, JSON.stringify(result));
    return result;
  }
  await call('profile', organizer, 'POST', { name: 'Organizer' });
  await call('profile', member, 'POST', { name: 'Member' });
  const { event } = await call('events', organizer, 'POST', {
    title: 'Cube workshop', description: 'Bring a cube', startsAt: '2099-01-01T12:00:00.000Z',
    audience: 'open', kind: 'workshop', location: 'Campus', capacity: 10,
  });
  await call('events/' + event.id + '/rsvp', member, 'POST', { name: 'Member' });
  assert.equal((await call('events', member)).events[0].rsvped, true);

  const { match } = await call('matches', organizer, 'POST', { winner: organizer.id, loser: member.id, category: '3x3' });
  await call('matches/' + match.id + '/confirm', member, 'POST');
  assert.equal((await call('rankings?category=3x3', organizer)).players[0].rating, 1216);

  const createdAt = '2026-12-17T12:00:00.000Z';
  const mosaic = { id: 'mosaic', title: 'Monsoon', size: 1, cells: 'wyorbgwyb', createdAt };
  const shape = { id: 'slice', puzzle: 'square-1', mode: 'simulator', timeMs: 2000, moves: 2, createdAt };
  const solve = { id: 'solve', puzzle: '3x3', time: 12345, penalty: 'ok', timestamp: Date.parse(createdAt), scramble: "R U R'" };
  for (const [collection, item] of [['cube-art', mosaic], ['shape-attempts', shape], ['solves', solve]]) {
    await call('activity/' + collection + '/' + item.id, member, 'PUT', item);
    assert.deepEqual((await call('activity/' + collection, member)).items, [{ ...item, revision: 1 }]);
    assert.deepEqual((await call('activity/' + collection, organizer)).items, []);
  }
});
