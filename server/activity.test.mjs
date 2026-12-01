import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { handleApi } from "./api.mjs";
import { openDatabase } from "./database.mjs";

const origin = "https://clubhouse.example";
const organizer = { id: "member-coast", canManageEvents: true };
const cuber = { id: "member-shore", canManageEvents: false };
const timestamp = Date.parse("2026-12-02T12:30:00.000Z");
const createdAt = new Date(timestamp).toISOString();

function api(db, identity = null) {
  return async (path, { method = "GET", body, headers } = {}) => {
    const response = await handleApi(new Request(origin + `/api${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    }), db, identity);
    return { response, body: await response.json() };
  };
}

test("saved member activity is private, revision-safe and available after reopening storage", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "bgcs-activity-test-"));
  const file = join(directory, "account.sqlite");
  let db = openDatabase(file);
  t.after(async () => {
    db.close();
    await rm(directory, { recursive: true, force: true });
  });
  const memberApi = api(db, organizer);
  const otherApi = api(db, cuber);
  const list = "/activity/solves";
  const solvePath = `${list}/solve-1`;
  const solve = { id: "solve-1", puzzle: "3x3", time: 4395.2, penalty: "ok", timestamp, scramble: "R U R' U'" };
  const save = (entry, headers) => memberApi(solvePath, { body: entry, method: "PUT", headers });

  assert.equal((await api(db)(list)).response.status, 401);
  assert.equal((await api(db)(solvePath, { method: "PUT", body: solve })).response.status, 401);
  assert.equal((await memberApi(list, { headers: { "X-BGCS-Account": cuber.id } })).response.status, 409);
  assert.equal((await save(solve, { "X-BGCS-Account": cuber.id })).response.status, 409);
  const first = await save(solve, { "X-BGCS-Account": organizer.id });
  assert.equal(first.response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(first.body.item, { ...solve, revision: 1 });
  assert.deepEqual((await save({ ...solve, penalty: "dnf" })).body.item, first.body.item);
  assert.deepEqual((await otherApi(list)).body, { items: [], nextCursor: null });
  const other = await otherApi(solvePath, { method: "PUT", body: { ...solve, time: 1700 } });
  assert.equal(other.body.item.time, 1700);
  assert.equal((await memberApi(list)).body.items[0].time, solve.time);

  const revisionOne = { ...first.body.item, penalty: "+2", time: 10 };
  const edit = await save(revisionOne);
  assert.deepEqual(edit.body.item, { ...solve, penalty: "+2", revision: 2 });
  assert.deepEqual((await save(revisionOne)).body.item, edit.body.item);
  const concurrent = await Promise.all([
    save({ ...edit.body.item, penalty: "dnf" }), save({ ...edit.body.item, penalty: "ok" }),
  ]);
  assert.equal(concurrent[0].body.item.revision, 3);
  assert.deepEqual(concurrent[1].body.item, concurrent[0].body.item);
  assert.deepEqual((await save(revisionOne)).body.item, concurrent[0].body.item);

  for (const invalid of [
    { ...solve, id: "another-id" }, { ...solve, time: -1 }, { ...solve, time: "200" },
    { ...solve, penalty: "invalid" }, { ...solve, day: "2026-02-30" }, { ...solve, timestamp: 1.5 },
    { ...solve, revision: -1 }, { ...solve, puzzle: "fake-cube" }, { ...solve, scramble: " " },
  ]) {
    assert.equal((await save(invalid)).response.status, 400);
  }

  const attempts = "/activity/shape-attempts";
  const art = "/activity/cube-art";
  const recall = "/activity/recall-attempts";
  const shape = { id: "shape-1", puzzle: "square-1", mode: "physical", timeMs: 2500, moves: null, createdAt };
  const design = { id: "art-1", title: "Tidal pattern", size: 2, cells: "w".repeat(36), createdAt };
  const answer = { id: "recall-1", caseName: "T Perm", correct: false, timestamp };
  for (const [collection, item] of [[attempts, shape], [art, design], [recall, answer]]) {
    const saved = await memberApi(`${collection}/${item.id}`, { body: { ...item, user_id: cuber.id }, method: "PUT" });
    assert.deepEqual(saved.body.item, { ...item, revision: 1 });
    assert.deepEqual((await otherApi(collection)).body.items, []);
  }
  assert.equal((await memberApi(`${art}/art-1`, { method: "PUT", body: { ...design, cells: "k".repeat(36) } })).response.status, 400);
  assert.equal((await memberApi(`${attempts}/shape-1`, { method: "PUT", body: { ...shape, createdAt: "2026-02-30T12:30:00.000Z" } })).response.status, 400);
  assert.equal((await memberApi(`${recall}/recall-1`, { method: "PUT", body: { ...answer, correct: "false" } })).response.status, 400);
  assert.equal((await memberApi(`${list}?cursor=invalid`)).response.status, 400);

  db.close();
  db = openDatabase(file);
  const reopened = api(db, organizer);
  for (const [collection, item] of [[attempts, shape], [art, design], [recall, answer]]) {
    assert.deepEqual((await reopened(collection)).body.items, [{ ...item, revision: 1 }]);
  }
  assert.deepEqual((await reopened(list)).body.items, [concurrent[0].body.item]);
});

test("activity pages preserve old rows and disambiguate entries with the same time", async (t) => {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  const call = api(db, organizer);
  const path = "/activity/recall-attempts";
  for (let i = 0; i < 202; i += 1) {
    const id = `attempt-${String(i).padStart(3, "0")}`;
    const result = await call(`${path}/${id}`, { method: "PUT", body: { id, caseName: "Sune", correct: true, timestamp } });
    assert.equal(result.response.status, 200);
  }
  const first = (await call(path)).body;
  assert.equal(first.items.length, 200);
  assert.equal(first.items[0].id, "attempt-201");
  assert.equal(first.items.at(-1).id, "attempt-002");
  const next = (await call(`${path}?cursor=${encodeURIComponent(first.nextCursor)}`)).body;
  assert.deepEqual(next.items.map((item) => item.id), ["attempt-001", "attempt-000"]);
  assert.equal(next.nextCursor, null);
});

test("event RSVP, Elo, records and algorithm actions reach their existing stored views", async (t) => {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  const organize = api(db, organizer);
  const compete = api(db, cuber);
  const guest = api(db);
  await organize("/profile", { method: "POST", body: { name: "Coast Cuber" } });
  await compete("/profile", { method: "POST", body: { name: "Shore Cuber" } });

  const eventInput = {
    title: "Campus solve night", description: "Meet at the tables", location: "Clubhouse",
    audience: "campus", kind: "meetup", capacity: 10,
    startsAt: new Date(Date.now() + 86400000).toISOString(),
  };
  assert.equal((await compete("/events", { method: "POST", body: eventInput })).response.status, 403);
  const eventResult = await organize("/events", { method: "POST", body: eventInput });
  assert.equal(eventResult.response.status, 201);
  const event = eventResult.body.event;
  assert.deepEqual((await guest("/events")).body.events, []);
  assert.equal((await compete(`/events/${event.id}/rsvp`, { method: "POST" })).body.event.rsvped, true);
  assert.equal((await compete("/events")).body.events[0].going, 1);
  assert.equal((await compete(`/events/${event.id}/rsvp`, { method: "DELETE" })).body.event.going, 0);

  const match = (await organize("/matches", { method: "POST", body: { category: "3x3", winner: organizer.id, loser: cuber.id } })).body.match;
  assert.equal(match.status, "pending");
  assert.equal((await organize(`/matches/${match.id}/confirm`, { method: "POST" })).response.status, 403);
  assert.equal((await compete(`/matches/${match.id}/confirm`, { method: "POST" })).body.match.status, "confirmed");
  const ranking = (await compete("/rankings?category=3x3")).body;
  assert.equal(ranking.players.find(({ id }) => id === organizer.id).rating, 1216);
  assert.equal(ranking.players.find(({ id }) => id === cuber.id).rating, 1184);

  const record = (await compete("/records", {
    method: "POST", body: { category: "3x3", time: 13.24, videoUrl: "https://recordings.example/solve" },
  })).body.record;
  const algorithm = (await compete("/algorithms", {
    method: "POST", body: { title: "Four moves", category: "Beginner", sequence: "R U R' U'" },
  })).body.algorithm;
  assert.equal((await guest("/records?category=3x3")).body.records[0].id, record.id);
  assert.equal((await guest("/algorithms?category=Beginner")).body.algorithms[0].id, algorithm.id);
});
