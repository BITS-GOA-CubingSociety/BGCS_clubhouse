const collections = ['solves', 'shape-attempts', 'cube-art', 'recall-attempts'];
const prefix = 'bgcs-activity-v1';

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch { return false; }
}

const activityTime = (item) => item.timestamp ?? Date.parse(item.createdAt);
const recentFirst = (items) => [...items].sort((a, b) => activityTime(b) - activityTime(a) || b.id.localeCompare(a.id));

export function createActivityStore(api) {
  let viewerRequest;
  let generation = 0;
  const accounts = new Map();
  const guest = new Map();

  function viewer() {
    if (!viewerRequest) {
      const request = api('/api/profile').then(({ viewer }) => viewer).catch((error) => {
        if (viewerRequest === request) viewerRequest = undefined;
        throw error;
      });
      viewerRequest = request;
    }
    return viewerRequest;
  }

  function reset() {
    generation += 1;
    viewerRequest = undefined;
    accounts.clear();
  }

  function guestState(collection) {
    if (!guest.has(collection)) guest.set(collection, new Map());
    const items = guest.get(collection);
    for (const item of read(`${prefix}:guest:${collection}`, [])) items.set(item.id, item);
    return items;
  }

  function guestItems(collection) {
    return recentFirst(guestState(collection).values());
  }

  function accountState(account, collection) {
    const key = `${prefix}:${account.id}:${collection}`;
    if (!accounts.has(key)) {
      accounts.set(key, {
        key, collection, generation, headers: { 'X-BGCS-Account': account.id },
        saved: new Map(read(key, []).map((item) => [item.id, item])), inMemory: new Map(), syncing: null,
      });
    }
    return accounts.get(key);
  }

  function pending(state) {
    const queued = new Map();
    const pendingPrefix = `${state.key}:pending:`;
    try {
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (!key?.startsWith(pendingPrefix)) continue;
        const intent = read(key, null);
        if (intent?.item?.id) queued.set(intent.item.id, intent);
      }
    } catch { /* A browser can disable persistent storage. */ }
    for (const [id, intent] of state.inMemory) queued.set(id, intent);
    return queued;
  }

  function enqueue(state, intent) {
    const { id } = intent.item;
    if (write(`${state.key}:pending:${id}`, intent)) state.inMemory.delete(id);
    else state.inMemory.set(id, intent);
  }

  function clearPending(state, id) {
    state.inMemory.delete(id);
    try { localStorage.removeItem(`${state.key}:pending:${id}`); }
    catch { /* An acknowledged result remains on the server. */ }
  }

  function snapshot(state) {
    const items = new Map(state.saved);
    const queue = pending(state);
    for (const [id, intent] of queue) items.set(id, intent.item);
    return { items: recentFirst(items.values()), signedIn: true, pending: queue.size };
  }

  function flush(state) {
    if (state.syncing) return state.syncing;
    state.syncing = (async () => {
      for (const [id, sent] of pending(state)) {
        if (state.generation !== generation) return;
        try {
          const { item } = await api(`/api/activity/${state.collection}/${encodeURIComponent(id)}`, {
            method: 'PUT', body: sent.item, headers: state.headers,
          });
          if (state.generation !== generation) return;
          state.saved.set(id, item);
          write(state.key, recentFirst(state.saved.values()).slice(0, 200));
          const latest = pending(state).get(id);
          if (latest?.token === sent.token) clearPending(state, id);
          else if (latest && item.revision === (sent.item.revision ?? 0) + 1 && item.penalty === sent.item.penalty) {
            enqueue(state, { ...latest, item: { ...latest.item, revision: item.revision } });
          }
        } catch (error) {
          if (error.status === 401 || error.status === 409) reset();
          if (error.status === 400 || error.status === 422) {
            if (pending(state).get(id)?.token === sent.token) clearPending(state, id);
            throw error;
          }
          return;
        }
      }
    })().finally(() => { state.syncing = null; });
    return state.syncing;
  }

  async function list(collection) {
    const account = await viewer();
    if (!account) return { items: guestItems(collection), signedIn: false, pending: 0 };
    const state = accountState(account, collection);
    const items = new Map();
    let cursor;
    try {
      await flush(state);
      do {
        if (state.generation !== generation) return { items: [], signedIn: false, pending: 0 };
        const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
        const page = await api(`/api/activity/${collection}${query}`, { headers: state.headers });
        for (const item of page.items) items.set(item.id, item);
        cursor = page.nextCursor;
      } while (cursor);
      if (state.generation !== generation) return { items: [], signedIn: false, pending: 0 };
      for (const item of state.saved.values()) {
        if (!items.has(item.id) || items.get(item.id).revision < item.revision) items.set(item.id, item);
      }
      state.saved = items;
      write(state.key, recentFirst(items.values()).slice(0, 200));
    } catch (error) {
      if (error.status === 401 || error.status === 409) {
        reset();
        return { items: [], signedIn: false, pending: 0 };
      }
      return { ...snapshot(state), offline: true };
    }
    return snapshot(state);
  }

  async function save(collection, item) {
    const account = await viewer();
    if (!account) {
      const items = guestState(collection);
      items.set(item.id, item);
      if (!write(`${prefix}:guest:${collection}`, recentFirst(items.values()))) throw new Error('Browser storage could not save this result.');
      return 'guest';
    }
    const state = accountState(account, collection);
    const revision = Math.max(item.revision ?? 0, state.saved.get(item.id)?.revision ?? 0);
    enqueue(state, { token: crypto.randomUUID(), item: { ...item, revision } });
    const syncing = state.syncing;
    await flush(state);
    if (syncing && pending(state).has(item.id) && state.generation === generation) await flush(state);
    return pending(state).has(item.id) ? 'queued' : 'saved';
  }

  async function savedItem(collection, id) {
    const account = await viewer();
    if (!account) return guestState(collection).get(id);
    const state = accountState(account, collection);
    return pending(state).get(id)?.item ?? state.saved.get(id);
  }

  async function resume() {
    try {
      const account = await viewer();
      if (account) await Promise.allSettled(collections.map((collection) => flush(accountState(account, collection))));
    } catch { /* The next page load or online event retries. */ }
  }

  return { viewer, list, save, savedItem, guestItems, reset, resume };
}
