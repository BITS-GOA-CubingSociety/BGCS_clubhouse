import assert from 'node:assert/strict';
import test from 'node:test';
import { createActivityStore } from '../public/activity.js';
import { handleApi } from './api.mjs';
import { openDatabase } from './database.mjs';

function browserStorage() {
  const values = new Map();
  return {
    get length() { return values.size; },
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test('member activity restores across devices and queues offline without crossing accounts', async (t) => {
  const db = openDatabase(':memory:');
  const nativeStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const useBrowser = (storage) => Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => {
    if (nativeStorage) Object.defineProperty(globalThis, 'localStorage', nativeStorage);
    else delete globalThis.localStorage;
    db.close();
  });

  let identity = null;
  let online = true;
  async function api(path, { method = 'GET', body, headers = {} } = {}) {
    if (!online) throw new TypeError('Offline');
    const request = new Request(new URL(path, 'https://example.com'), {
      method, headers: { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const response = await handleApi(request, db, identity);
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
    return result;
  }

  const solve = (id, penalty = 'ok') => ({ id, puzzle: '3x3', time: 18345, penalty, timestamp: Date.now(), scramble: "R U' F2" });
  const firstDevice = browserStorage();
  useBrowser(firstDevice);
  const clubhouse = createActivityStore(api);
  assert.equal(await clubhouse.save('solves', solve('guest-solve')), 'guest');
  assert.equal((await clubhouse.list('solves')).items[0].id, 'guest-solve');

  identity = { id: 'first-member' };
  clubhouse.reset();
  assert.deepEqual((await clubhouse.list('solves')).items, []);
  assert.equal(await clubhouse.save('solves', solve('first-solve')), 'saved');
  const firstSolve = await clubhouse.savedItem('solves', 'first-solve');
  online = false;
  assert.equal(await clubhouse.save('solves', solve('offline-solve')), 'queued');
  assert.equal(await clubhouse.save('solves', { ...firstSolve, penalty: '+2' }), 'queued');
  assert.equal((await clubhouse.list('solves')).pending, 2);

  online = true;
  await createActivityStore(api).resume();
  useBrowser(browserStorage());
  const otherDevice = createActivityStore(api);
  const restored = await otherDevice.list('solves');
  assert.equal(restored.pending, 0);
  assert.equal(restored.items.length, 2);
  assert.equal(restored.items.find((item) => item.id === 'first-solve').penalty, '+2');

  identity = { id: 'second-member' };
  assert.equal(await otherDevice.save('solves', solve('stale-tab')), 'queued');
  assert.deepEqual((await otherDevice.list('solves')).items, []);
});
