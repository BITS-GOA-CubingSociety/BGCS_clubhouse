import { exampleEvents, examplePlayers, exampleRecords, starterAlgorithms } from "./examples.mjs";
import { ensureActivityCollection, listAccountActivity, saveAccountActivity } from "./activity.mjs";
import { HttpError } from "./http.mjs";

const categories = ["3x3", "2x2", "4x4", "Pyraminx", "3x3 OH"];
const algorithmCategories = ["OLL", "PLL", "F2L", "Beginner", "Other", ...categories];
const baseRating = 1200;
const maxBodySize = 16 * 1024;
const jsonHeaders = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

const query = (db, sql, ...values) => db.prepare(sql).bind(...values);
const find = (db, sql, ...values) => query(db, sql, ...values).first();
const list = async (db, sql, ...values) => (await query(db, sql, ...values).all()).results;
const run = (db, sql, ...values) => query(db, sql, ...values).run();
const json = (data, status = 200) => Response.json(data, { headers: jsonHeaders, status });

async function readBody(request, optional = false) {
  if (!request.body) {
    if (optional) return {};
    throw new HttpError(400, "Enter the required information.");
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBodySize) throw new HttpError(413, "This submission is too large.");
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    if (optional && text.trim() === "") return {};
    const data = JSON.parse(text);
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
    return data;
  } catch (error) {
    if (error instanceof HttpError) {
      await reader.cancel().catch(() => {});
      throw error;
    }
    throw new HttpError(400, "Send a JSON object.");
  } finally {
    reader.releaseLock();
  }
}

function field(value, label, limit, optional = false) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text && !optional) throw new HttpError(400, `Enter ${label}.`);
  if (text.length > limit) throw new HttpError(400, `Keep ${label} to ${limit} characters or fewer.`);
  return text;
}

function choice(value, allowed, label) {
  if (!allowed.includes(value)) throw new HttpError(400, `Choose a valid ${label}.`);
  return value;
}

function requireIdentity(identity) {
  if (!identity) throw new HttpError(401, "Sign in to continue.");
  return identity.id;
}

async function profile(db, identity) {
  if (!identity) return null;
  const row = await find(db, "SELECT name FROM profiles WHERE id = ?", identity.id);
  return { id: identity.id, name: row?.name ?? null };
}

function profileResponse(viewer) {
  return { viewer, requiresSignIn: viewer === null };
}

async function saveProfile(db, identity, body) {
  const id = requireIdentity(identity);
  const name = field(body.name, "a display name", 44);
  await run(db, "INSERT INTO profiles (id, name) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name", id, name);
  return profileResponse({ id, name });
}

const readEvent = `SELECT id, title, description, starts_at AS startsAt,
  location, audience, kind, capacity, 0 AS example FROM events`;

async function eventList(db, identity) {
  const rows = await list(db, `${readEvent} WHERE (? OR audience = 'open') ORDER BY starts_at`, identity ? 1 : 0);
  const showExamples = rows.length === 0 && !(await find(db, "SELECT 1 FROM events LIMIT 1"));
  const events = showExamples ? exampleEvents.filter((event) => identity || event.audience === "open") : rows;
  const counts = await list(db, `SELECT event_id AS id, count(*) AS going,
    max(CASE WHEN viewer_id = ? THEN 1 ELSE 0 END) AS rsvped FROM rsvps GROUP BY event_id`, identity?.id ?? "");
  const byId = new Map(counts.map((row) => [row.id, row]));

  return {
    ...profileResponse(await profile(db, identity)),
    events: events.map((event) => ({
      ...event,
      example: Boolean(event.example),
      going: byId.get(event.id)?.going ?? 0,
      rsvped: Boolean(byId.get(event.id)?.rsvped),
    })),
    canManageEvents: Boolean(identity?.canManageEvents),
  };
}

async function createEvent(db, identity, body) {
  requireIdentity(identity);
  if (!identity.canManageEvents) throw new HttpError(403, "Only organizers can create events.");

  const title = field(body.title, "an event title", 90);
  const description = field(body.description, "an event description", 1200);
  const location = field(body.location, "a location", 120);
  const audience = choice(body.audience, ["campus", "open"], "audience");
  const kind = choice(body.kind, ["workshop", "meetup", "competition"], "event type");
  const date = new Date(field(body.startsAt, "a start date and time", 40));
  if (!Number.isFinite(date.getTime())) throw new HttpError(400, "Enter a valid start date and time.");
  const startsAt = date.toISOString();
  const capacity = [null, undefined, ""].includes(body.capacity) ? null : Number(body.capacity);
  if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 10000)) {
    throw new HttpError(400, "Enter a capacity from 1 to 10,000, or leave it blank.");
  }

  const id = crypto.randomUUID();
  await run(db, `INSERT INTO events (id, title, description, starts_at, location, audience, kind, capacity)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, id, title, description, startsAt, location, audience, kind, capacity);
  return { event: { id, title, description, startsAt, location, audience, kind, capacity, going: 0, rsvped: false, example: false } };
}

async function updateRsvp(db, identity, id, method, body) {
  const viewerId = requireIdentity(identity);
  let event = await find(db, `${readEvent} WHERE id = ?`, id);
  if (!event && id.startsWith("example-") && !(await find(db, "SELECT id FROM events LIMIT 1"))) {
    event = exampleEvents.find((entry) => entry.id === id);
  }
  if (!event) throw new HttpError(404, "This event is no longer listed.");

  if (method === "DELETE") {
    await run(db, "DELETE FROM rsvps WHERE event_id = ? AND viewer_id = ?", id, viewerId);
  } else {
    if (!event.example && new Date(event.startsAt).getTime() <= Date.now()) {
      throw new HttpError(409, "RSVPs closed when this event started.");
    }
    const attendee = await profile(db, identity);
    const name = field(body.name, "your display name", 44, true) || attendee.name || "Guest";
    await run(db, `INSERT OR IGNORE INTO rsvps (event_id, viewer_id, name)
      SELECT ?, ?, ? WHERE ? IS NULL OR (SELECT count(*) FROM rsvps WHERE event_id = ?) < ?`,
      id, viewerId, name, event.capacity, id, event.capacity);
  }

  const counts = await find(db, `SELECT count(*) AS going, max(CASE WHEN viewer_id = ? THEN 1 ELSE 0 END) AS rsvped
    FROM rsvps WHERE event_id = ?`, viewerId, id);
  if (method === "POST" && !counts.rsvped) throw new HttpError(409, "This event is full.");
  return { event: { ...event, ...counts, rsvped: Boolean(counts.rsvped), example: Boolean(event.example) } };
}

const matchSelect = `SELECT m.id, m.category, m.winner_id AS winnerId, m.loser_id AS loserId,
  m.reporter_id AS reporterId, m.practice, m.status, m.date, m.delta,
  wp.name AS winner, lp.name AS loser
  FROM matches m LEFT JOIN profiles wp ON wp.id = m.winner_id
  LEFT JOIN profiles lp ON lp.id = m.loser_id`;

function opponentName(id, name) {
  return name ?? examplePlayers.find((player) => player.id === id)?.name ?? "Cuber";
}

function publicMatch(row, viewerId) {
  const { reporterId, practice, ...match } = row;
  return {
    ...match,
    winner: opponentName(match.winnerId, match.winner),
    loser: opponentName(match.loserId, match.loser),
    example: Boolean(practice),
    canConfirm: match.status === "pending" && viewerId !== reporterId &&
      [match.winnerId, match.loserId].includes(viewerId),
  };
}

function comparePlayers(a, b) {
  return b.rating - a.rating || b.wins - a.wins || a.name.localeCompare(b.name);
}

async function rankings(db, identity, category) {
  const viewer = await profile(db, identity);
  const [realRows, practiceRows, completed, pending] = await Promise.all([
    list(db, `SELECT p.id, p.name, coalesce(r.rating, ?) AS rating, coalesce(r.matches, 0) AS matches,
      coalesce(r.wins, 0) AS wins, coalesce(r.delta, 0) AS delta
      FROM profiles p LEFT JOIN ratings r
      ON p.id = r.player_id AND r.category = ? AND r.practice = 0`, baseRating, category),
    list(db, `SELECT r.player_id AS id, p.name, r.rating, r.matches, r.wins, r.delta
      FROM ratings r LEFT JOIN profiles p ON p.id = r.player_id
      WHERE r.category = ? AND r.practice = 1`, category),
    list(db, `${matchSelect} WHERE m.category = ? AND m.status = 'confirmed' ORDER BY m.date DESC LIMIT 40`, category),
    viewer?.name ? list(db, `${matchSelect} WHERE m.category = ? AND m.status = 'pending' AND m.practice = 0
      AND ? IN (m.winner_id, m.loser_id) ORDER BY m.date DESC`, category, viewer.id) : [],
  ]);

  const practicePlayers = new Map(examplePlayers.map((player) => [player.id, { ...player, matches: 0, wins: 0, delta: 0 }]));
  for (const row of practiceRows) {
    practicePlayers.set(row.id, { ...row, name: opponentName(row.id, row.name), example: !row.name });
  }
  if (viewer?.name && !practicePlayers.has(viewer.id)) {
    practicePlayers.set(viewer.id, { ...viewer, rating: baseRating, matches: 0, wins: 0, delta: 0, example: false });
  }

  return {
    ...profileResponse(viewer),
    category,
    players: realRows.map((row) => ({ ...row, example: false })).sort(comparePlayers),
    practicePlayers: [...practicePlayers.values()].sort(comparePlayers),
    matches: completed.map((row) => publicMatch(row, viewer?.id)),
    pending: pending.map((row) => publicMatch(row, viewer?.id)),
  };
}

async function loadMatch(db, id) {
  const match = await find(db, `${matchSelect} WHERE m.id = ?`, id);
  if (!match) throw new HttpError(404, "That result could not be found.");
  return match;
}

async function applyRating(db, match, viewerId) {
  // The trigger applies both changes in the same statement as confirmation.
  // Retry if another confirmed match changed either input rating.
  for (let attempt = 0; attempt < 4; attempt++) {
    const rows = await list(db, `SELECT player_id AS playerId, rating FROM ratings
      WHERE player_id IN (?, ?) AND category = ? AND practice = ?`,
      match.winnerId, match.loserId, match.category, match.practice);
    const winner = rows.find((row) => row.playerId === match.winnerId)?.rating;
    const loser = rows.find((row) => row.playerId === match.loserId)?.rating;
    if (winner === undefined || loser === undefined) throw new HttpError(409, "A rating could not be loaded.");
    const expectedWin = 1 / (1 + 10 ** ((loser - winner) / 400));
    const delta = Math.round(32 * (1 - expectedWin));
    const changed = await run(db, `UPDATE matches SET status = 'confirmed', delta = ?, date = ?
      WHERE id = ? AND status = 'pending'
      AND ? = (SELECT rating FROM ratings WHERE player_id = winner_id AND category = matches.category AND practice = matches.practice)
      AND ? = (SELECT rating FROM ratings WHERE player_id = loser_id AND category = matches.category AND practice = matches.practice)`,
      delta, new Date().toISOString(), match.id, winner, loser);
    const current = await loadMatch(db, match.id);
    if (changed.meta.changes || current.status === "confirmed") return { match: publicMatch(current, viewerId) };
    if (current.status === "cancelled") throw new HttpError(409, "This result was withdrawn.");
  }
  throw new HttpError(409, "Another rating update landed. Try confirming again.");
}

async function createMatch(db, identity, body) {
  const viewerId = requireIdentity(identity);
  const category = choice(body.category, categories, "puzzle");
  const winnerId = field(body.winner, "a winner", 100);
  const loserId = field(body.loser, "an opponent", 100);
  if (winnerId === loserId) throw new HttpError(400, "Choose two different players.");
  if (![winnerId, loserId].includes(viewerId)) throw new HttpError(403, "Enter results from matches you played.");
  const viewer = await profile(db, identity);
  if (!viewer.name) throw new HttpError(400, "Set your display name before entering a match.");

  const opponentId = winnerId === viewerId ? loserId : winnerId;
  const example = examplePlayers.find((player) => player.id === opponentId);
  if (!example && !(await find(db, "SELECT id FROM profiles WHERE id = ?", opponentId))) {
    throw new HttpError(404, "That opponent does not have a profile.");
  }

  const practice = example ? 1 : 0;
  const id = crypto.randomUUID();
  const date = new Date().toISOString();
  const results = await db.batch([
    query(db, "INSERT OR IGNORE INTO ratings (player_id, category, practice, rating) VALUES (?, ?, ?, ?)",
      viewerId, category, practice, baseRating),
    query(db, "INSERT OR IGNORE INTO ratings (player_id, category, practice, rating) VALUES (?, ?, ?, ?)",
      opponentId, category, practice, example?.rating ?? baseRating),
    query(db, `INSERT OR IGNORE INTO matches (id, category, winner_id, loser_id, reporter_id, practice, status, date)
      VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`, id, category, winnerId, loserId, viewerId, practice, date),
  ]);
  if (!results[2].meta.changes) {
    if (example) {
      const pending = await find(db, `${matchSelect} WHERE m.category = ? AND m.status = 'pending'
        AND m.practice = 1 AND m.reporter_id = ? AND ? IN (m.winner_id, m.loser_id)`,
        category, viewerId, opponentId);
      if (pending) return applyRating(db, pending, viewerId);
    }
    throw new HttpError(409, "There is already a pending result for this matchup.");
  }
  const match = await loadMatch(db, id);
  if (example) return applyRating(db, match, viewerId);
  return { match: publicMatch(match, viewerId) };
}

async function confirmMatch(db, identity, id) {
  const viewerId = requireIdentity(identity);
  const match = await loadMatch(db, id);
  if (match.practice || viewerId === match.reporterId || ![match.winnerId, match.loserId].includes(viewerId)) {
    throw new HttpError(403, "Only the other player can confirm this result.");
  }
  if (match.status === "confirmed") return { match: publicMatch(match, viewerId) };
  if (match.status !== "pending") throw new HttpError(409, "This result is no longer pending.");
  return applyRating(db, match, viewerId);
}

async function cancelMatch(db, identity, id) {
  const viewerId = requireIdentity(identity);
  const match = await loadMatch(db, id);
  if (match.practice || ![match.winnerId, match.loserId].includes(viewerId)) {
    throw new HttpError(403, "Only the players can withdraw this result.");
  }
  if (match.status === "confirmed") throw new HttpError(409, "This result has already been confirmed.");
  await run(db, "UPDATE matches SET status = 'cancelled' WHERE id = ? AND status = 'pending'", id);
  const current = await loadMatch(db, id);
  if (current.status === "confirmed") throw new HttpError(409, "This result has already been confirmed.");
  return { match: publicMatch(current, viewerId) };
}

async function recordList(db, identity, category) {
  const rows = await list(db, `SELECT id, name, category, time_ms / 1000.0 AS time, video_url AS videoUrl,
    description, date FROM records WHERE ? IS NULL OR category = ? ORDER BY time_ms, date LIMIT 100`, category, category);
  const filledCategories = new Set(rows.map((row) => row.category));
  const examples = exampleRecords.filter((row) => (!category || row.category === category) && !filledCategories.has(row.category));
  return {
    ...profileResponse(await profile(db, identity)),
    records: [...rows.map((row) => ({ ...row, example: false })), ...examples],
  };
}

async function createRecord(db, identity, body) {
  const viewerId = requireIdentity(identity);
  const category = choice(body.category, categories, "puzzle");
  const viewer = await profile(db, identity);
  const name = field(body.name || viewer.name, "your display name", 44);
  const time = Number(body.time);
  if (!Number.isFinite(time) || time < 0.1 || time > 7200) {
    throw new HttpError(400, "Enter a time from 0.1 to 7,200 seconds.");
  }
  const timeMs = Math.round(time * 1000);
  const description = field(body.description, "solve notes", 400, true);
  const link = field(body.videoUrl, "the recording link", 1500, true);
  let videoUrl = null;
  if (link) {
    try {
      const url = new URL(link);
      if (url.protocol !== "https:" || url.username || url.password) throw new Error();
      videoUrl = url.href;
    } catch {
      throw new HttpError(400, "Enter a full HTTPS link to the recording.");
    }
  }
  const id = crypto.randomUUID();
  const date = new Date().toISOString();
  await run(db, `INSERT INTO records (id, viewer_id, name, category, time_ms, video_url, description, date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, id, viewerId, name, category, timeMs, videoUrl, description, date);
  return { record: { id, name, category, time: timeMs / 1000, videoUrl, description, date, example: false } };
}

async function algorithmList(db, identity, category) {
  const rows = await list(db, `SELECT id, title, category, sequence, author, description, date
    FROM algorithms WHERE ? IS NULL OR category = ? ORDER BY date DESC LIMIT 100`, category, category);
  const examples = starterAlgorithms.filter((row) => !category || category === row.category);
  return {
    ...profileResponse(await profile(db, identity)),
    algorithms: [...rows.map((row) => ({ ...row, example: false })), ...examples],
  };
}

async function createAlgorithm(db, identity, body) {
  const viewerId = requireIdentity(identity);
  const title = field(body.title, "an algorithm name", 90);
  const category = choice(body.category, algorithmCategories, "case");
  const description = field(body.description, "algorithm notes", 600, true);
  const viewer = await profile(db, identity);
  const author = field(body.author || viewer.name, "your name", 44);
  const sequence = field(body.sequence, "a move sequence", 450).replace(/[’′]/gu, "'").replace(/\s+/gu, " ");
  const move = /^(?:(?:[2-9]\d*)?[URFDLB]w?|[urfdlbMESxyz])(?:2'?|')?$/u;
  if (!sequence.split(" ").every((turn) => move.test(turn))) {
    throw new HttpError(400, "Use space-separated turns such as R U R′ U′ or Rw2.");
  }
  const id = crypto.randomUUID();
  const date = new Date().toISOString();
  await run(db, `INSERT INTO algorithms (id, viewer_id, title, category, sequence, author, description, date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, id, viewerId, title, category, sequence, author, description, date);
  return { algorithm: { id, title, category, sequence, author, description, date, example: false } };
}

export async function handleApi(request, db, identity, auth) {
  try {
    if (!db) throw new HttpError(503, "Club storage is unavailable.");
    const { pathname, searchParams, origin } = new URL(request.url);
    const method = request.method;
    const source = request.headers.get("Origin");
    if (!["GET", "HEAD"].includes(method) && source && source !== origin) {
      throw new HttpError(403, "Send changes from the clubhouse.");
    }
    const category = searchParams.get("category");
    switch (pathname) {
      case "/api/profile":
        if (method === "GET") return json({ ...profileResponse(await profile(db, identity)), auth });
        if (method === "POST") return json({ ...await saveProfile(db, identity, await readBody(request)), auth });
        break;
      case "/api/events":
        if (method === "GET") return json(await eventList(db, identity));
        if (method === "POST") return json(await createEvent(db, identity, await readBody(request)), 201);
        break;
      case "/api/rankings":
        if (method === "GET") return json(await rankings(db, identity, choice(category ?? "3x3", categories, "puzzle")));
        break;
      case "/api/matches":
        if (method === "POST") return json(await createMatch(db, identity, await readBody(request)), 201);
        break;
      case "/api/records":
        if (method === "GET") return json(await recordList(db, identity, category ? choice(category, categories, "puzzle") : null));
        if (method === "POST") return json(await createRecord(db, identity, await readBody(request)), 201);
        break;
      case "/api/algorithms":
        if (method === "GET") return json(await algorithmList(db, identity, category ? choice(category, algorithmCategories, "case") : null));
        if (method === "POST") return json(await createAlgorithm(db, identity, await readBody(request)), 201);
        break;
    }
    const rsvp = /^\/api\/events\/([\w-]+)\/rsvp$/u.exec(pathname);
    if (rsvp && ["POST", "DELETE"].includes(method)) {
      return json(await updateRsvp(db, identity, rsvp[1], method, method === "POST" ? await readBody(request, true) : null));
    }
    const match = /^\/api\/matches\/([\w-]+)(\/confirm)?$/u.exec(pathname);
    if (match?.[2] && method === "POST") return json(await confirmMatch(db, identity, match[1]));
    if (match && !match[2] && method === "DELETE") return json(await cancelMatch(db, identity, match[1]));
    const activity = /^\/api\/activity\/([a-z-]+)(?:\/([\w-]+))?$/u.exec(pathname);
    if (activity && (method === "GET" && !activity[2] || method === "PUT" && activity[2])) {
      const userId = requireIdentity(identity);
      const expected = request.headers.get("X-BGCS-Account");
      if (expected !== null && expected !== userId) throw new HttpError(409, "The active account changed. Sign in again to sync this activity.");
      const [, collection, id] = activity;
      ensureActivityCollection(collection);
      if (method === "GET") return json(await listAccountActivity(db, userId, collection, searchParams.get("cursor")));
      return json(await saveAccountActivity(db, userId, collection, id, await readBody(request)));
    }
    throw new HttpError(404, "That clubhouse route could not be found.");
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    console.error(error);
    return json({ error: "Something went wrong. Try again in a moment." }, 500);
  }
}
