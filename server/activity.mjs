import { HttpError } from "./http.mjs";

const activityPageSize = 200;
const activityIdPattern = /^[A-Za-z0-9_-]{1,80}$/u;
const activityTimestampMax = Date.UTC(9999, 11, 31, 23, 59, 59, 999);
const activityDayPattern = /^\d{4}-\d{2}-\d{2}$/u;
const activityIsoPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;
const activityMaxTime = 86400000;
const timedPuzzles = new Set(["3x3", "2x2", "4x4", "pyraminx"]);
const shapePuzzles = new Set(["square-1", "mirror-blocks", "fisher", "axis", "windmill"]);
const solvePenalties = new Set(["ok", "+2", "dnf"]);

function validActivityTimestamp(timestamp) {
  return Number.isSafeInteger(timestamp) && timestamp >= 0 && timestamp <= activityTimestampMax;
}

function validActivityTime(time) {
  return Number.isFinite(time) && time >= 0 && time <= activityMaxTime;
}

function activityText(value, max, message) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized || normalized.length > max) throw new HttpError(400, message);
  return normalized;
}

function validActivityDay(day) {
  if (typeof day !== "string" || !activityDayPattern.test(day)) return false;
  const date = new Date(`${day}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(day);
}

function activityDate(createdAt) {
  if (typeof createdAt !== "string" || !activityIsoPattern.test(createdAt)) {
    throw new HttpError(400, "Use an ISO creation date for this activity.");
  }
  const date = new Date(createdAt);
  const timestamp = date.getTime();
  if (!validActivityTimestamp(timestamp) || date.toISOString() !== createdAt) {
    throw new HttpError(400, "Enter a valid activity creation date.");
  }
  return timestamp;
}

const activityValidators = {
  solves(item) {
    const { id, puzzle, time, penalty, timestamp, day } = item;
    if (!timedPuzzles.has(puzzle) || !validActivityTime(time) || !solvePenalties.has(penalty) ||
      !validActivityTimestamp(timestamp) || (day != null && (!validActivityDay(day) || puzzle !== "3x3"))) {
      throw new HttpError(400, "Enter a valid solve time, puzzle and penalty.");
    }
    const scramble = activityText(item.scramble, 256, "Enter a scramble of up to 256 characters.");
    return { item: { id, puzzle, time, penalty, timestamp, scramble, ...(day != null ? { day } : {}) }, timestamp };
  },
  "shape-attempts"(item) {
    const { id, puzzle, mode, timeMs, createdAt } = item;
    const moves = item.moves ?? null;
    if (!shapePuzzles.has(puzzle) || !["physical", "simulator"].includes(mode) || !validActivityTime(timeMs) ||
      (moves !== null && (!Number.isInteger(moves) || moves < 0 || moves > 10000))) {
      throw new HttpError(400, "Enter a valid shape attempt with a supported puzzle, time and move count.");
    }
    return { item: { id, puzzle, mode, timeMs, moves, createdAt }, timestamp: activityDate(createdAt) };
  },
  "cube-art"(item) {
    const { id, size, cells, createdAt } = item;
    const title = activityText(item.title, 90, "Enter a design title of up to 90 characters.");
    if (!Number.isInteger(size) || size < 1 || size > 4 || typeof cells !== "string" ||
      cells.length !== (size * 3) ** 2 || !/^[wyorbg]+$/u.test(cells)) {
      throw new HttpError(400, "Enter a valid mosaic size and sticker colors.");
    }
    return { item: { id, title, size, cells, createdAt }, timestamp: activityDate(createdAt) };
  },
  "recall-attempts"(item) {
    const { id, correct, timestamp } = item;
    const caseName = activityText(item.caseName, 80, "Enter a recall case name of up to 80 characters.");
    if (typeof correct !== "boolean" || !validActivityTimestamp(timestamp)) {
      throw new HttpError(400, "Enter the recall result and a valid time.");
    }
    return { item: { id, caseName, correct, timestamp }, timestamp };
  },
};

export function ensureActivityCollection(collection) {
  if (!Object.hasOwn(activityValidators, collection)) throw new HttpError(404, "That activity collection could not be found.");
}

function activityCursor(value) {
  if (value === null) return [null, null];
  const groups = /^(\d{1,15}):([A-Za-z0-9_-]{1,80})$/u.exec(value);
  if (!groups || !validActivityTimestamp(Number(groups[1]))) throw new HttpError(400, "Use a valid activity cursor.");
  return [Number(groups[1]), groups[2]];
}

const activityItemFields = "item_json AS contents, revision, created_at AS timestamp, item_id AS id";

function readActivityItem(row) {
  return { ...JSON.parse(row.contents), revision: row.revision };
}

export async function listAccountActivity(db, userId, collection, cursor) {
  const [timestamp, itemId] = activityCursor(cursor);
  const order = "ORDER BY created_at DESC, item_id DESC LIMIT ?";
  const filter = "FROM account_activity WHERE user_id = ? AND collection = ?";
  const statement = itemId === null
    ? db.prepare(`SELECT ${activityItemFields} ${filter} ${order}`).bind(userId, collection, activityPageSize + 1)
    : db.prepare(`SELECT ${activityItemFields} ${filter} AND (created_at, item_id) < (?, ?) ${order}`)
      .bind(userId, collection, timestamp, itemId, activityPageSize + 1);
  const { results } = await statement.all();
  const page = results.slice(0, activityPageSize);
  const tail = page.at(-1);
  return {
    items: page.map(readActivityItem),
    nextCursor: results.length > page.length ? `${tail.timestamp}:${tail.id}` : null,
  };
}

export async function saveAccountActivity(db, userId, collection, id, input) {
  if (!activityIdPattern.test(id) || input.id !== id) throw new HttpError(400, "Use the same valid activity ID in the URL and entry.");
  const revision = input.revision ?? 0;
  if (!Number.isSafeInteger(revision) || revision < 0) throw new HttpError(400, "Use a valid activity revision.");
  const { item, timestamp } = activityValidators[collection](input);
  let saved;
  if (revision === 0) {
    saved = await db.prepare(`INSERT INTO account_activity (user_id, collection, item_id, item_json, created_at, revision)
      VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT(user_id, collection, item_id) DO NOTHING RETURNING ${activityItemFields}`)
      .bind(userId, collection, id, JSON.stringify(item), timestamp).first();
  } else if (collection === "solves") {
    saved = await db.prepare(`UPDATE account_activity SET item_json = json_set(item_json, '$.penalty', ?), revision = revision + 1
      WHERE user_id = ? AND collection = ? AND item_id = ? AND revision = ?
        AND json_extract(item_json, '$.penalty') != ? RETURNING ${activityItemFields}`)
      .bind(item.penalty, userId, collection, id, revision, item.penalty).first();
  }
  // If the original write completed or another device won the race, return the current entry.
  saved ??= await db.prepare(`SELECT ${activityItemFields} FROM account_activity WHERE user_id = ? AND collection = ? AND item_id = ?`)
    .bind(userId, collection, id).first();
  if (!saved) throw new HttpError(409, "This activity has not been saved yet.");
  return { item: readActivityItem(saved) };
}
