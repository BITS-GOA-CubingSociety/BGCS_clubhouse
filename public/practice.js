const puzzles = {
  "3x3": { name: "3×3 Cube", groups: [["U", "D"], ["R", "L"], ["F", "B"]], length: 20 },
  "2x2": { name: "2×2 Cube", groups: [["U"], ["R"], ["F"]], length: 11 },
  "4x4": { name: "4×4 Cube", groups: [["U", "D", "Uw"], ["R", "L", "Rw"], ["F", "B", "Fw"]], length: 40 },
  pyraminx: { name: "Pyraminx", groups: [["U"], ["L"], ["R"], ["B"]], length: 9 }
};

const cases = [
  { name: "Sune", type: "OLL", cue: "One oriented corner. The seven-move right-hand case.", moves: "R U R' U R U2 R'" },
  { name: "T Perm", type: "PLL", cue: "A pair of adjacent corners and a pair of opposite edges swap.", moves: "R U R' U' R' F R2 U' R' U' R U R' F'" },
  { name: "Anti-Sune", type: "OLL", cue: "The other one-corner orientation case, starting with a double U turn.", moves: "R U2 R' U' R U' R'" },
  { name: "Jb Perm", type: "PLL", cue: "The J permutation with the F' setup in this version.", moves: "R U R' F' R U R' U' R' F R2 U' R' U'" }
];

const historyKey = "bgcs-practice-history-v1";
const puzzleKey = "bgcs-practice-puzzle-v1";
const holdDuration = 350;
const penalties = ["ok", "+2", "dnf"];
const overlays = {
  idle: "Hold Space or press and hold to start",
  holding: "Keep holding",
  ready: "Release to start",
  running: "Press Space or tap to stop"
};

function stored(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function storeValue(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function readHistory() {
  const entries = stored(historyKey, []);
  if (!Array.isArray(entries)) return [];
  return entries.filter((entry) => (
    entry && typeof entry.id === "string" && Object.hasOwn(puzzles, entry.puzzle)
    && Number.isFinite(entry.time) && entry.time >= 0 && penalties.includes(entry.penalty)
  ));
}

function mergeHistory(...groups) {
  return [...new Map(groups.flat().map((entry) => [entry.id, entry])).values()]
    .sort((a, b) => b.timestamp - a.timestamp);
}

function newSolve(time, details) {
  return { id: crypto.randomUUID(), time, penalty: "ok", ...details };
}

function saveDeviceSolve(solve) {
  return storeValue(historyKey, mergeHistory(readHistory(), [solve]));
}

function storageStatus(status) {
  if (status === "saved") return "Saved to your account.";
  if (status === "queued") return "Waiting to sync.";
  return "Saved on this device.";
}

export function goaDay(now = new Date()) {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"
  });
  const parts = Object.fromEntries(date.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function seededRandom(seed) {
  let state = 2166136261;
  for (const character of seed) state = Math.imul(state ^ character.charCodeAt(0), 16777619);
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

export function makeScramble(puzzle, random = Math.random) {
  const { groups, length } = puzzles[puzzle];
  const turns = puzzle === "pyraminx" ? ["", "'"] : ["", "'", "2"];
  const pick = (list) => list[Math.floor(random() * list.length)];
  const moves = [];
  let previousGroup;

  for (let i = 0; i < length; i += 1) {
    const group = pick(groups.filter((choice) => choice !== previousGroup));
    moves.push(pick(group) + pick(turns));
    previousGroup = group;
  }

  if (puzzle === "pyraminx") {
    for (const tip of ["u", "l", "r", "b"]) {
      if (random() < 0.67) moves.push(tip + pick(turns));
    }
  }
  return moves.join(" ");
}

export function dailyScramble(day = goaDay()) {
  return makeScramble("3x3", seededRandom(`bgcs-daily-v1:${day}`));
}

function resultTime(entry) {
  if (entry.penalty === "dnf") return Infinity;
  return entry.time + (entry.penalty === "+2" ? 2000 : 0);
}

export function averageOfFive(entries) {
  if (entries.length < 5) return null;
  const times = entries.slice(0, 5).map(resultTime).sort((a, b) => a - b);
  return (times[1] + times[2] + times[3]) / 3;
}

function formatTime(ms) {
  if (ms === null) return "—";
  if (!Number.isFinite(ms)) return "DNF";
  const hundredths = Math.floor(ms / 10);
  const minutes = Math.floor(hundredths / 6000);
  const seconds = Math.floor(hundredths / 100) % 60;
  const fraction = String(hundredths % 100).padStart(2, "0");
  return minutes
    ? `${minutes}:${String(seconds).padStart(2, "0")}.${fraction}`
    : `${seconds}.${fraction}`;
}

function bestTime(entries) {
  const best = Math.min(...entries.map(resultTime));
  return Number.isFinite(best) ? best : null;
}

function bindTimer({
  on, pad, onState, onTime, onSolve, onStart = () => {}, onCancel = () => {},
  canUse = () => true, beforeHold = () => true, globalShortcut = false
}) {
  let state = "idle";
  let startedAt = 0;
  let holdStartedAt = 0;
  let holdTimeout = 0;
  let frame = 0;
  let keyboardHolding = false;

  function setState(next) {
    state = next;
    pad.dataset.state = state;
    onState(state);
  }

  function reset(clearClock = true) {
    window.clearTimeout(holdTimeout);
    window.cancelAnimationFrame(frame);
    keyboardHolding = false;
    setState("idle");
    if (clearClock) onTime("0.00");
  }

  function tick() {
    onTime(formatTime(performance.now() - startedAt));
    frame = window.requestAnimationFrame(tick);
  }

  function start() {
    onStart();
    startedAt = performance.now();
    setState("running");
    tick();
  }

  function stop() {
    const time = performance.now() - startedAt;
    reset(false);
    onTime(formatTime(time));
    onSolve(time);
  }

  function press() {
    if (state === "running") stop();
    else if (state === "idle" && beforeHold()) {
      holdStartedAt = performance.now();
      setState("holding");
      holdTimeout = window.setTimeout(() => setState("ready"), holdDuration);
      return true;
    }
    return false;
  }

  function release() {
    if (state !== "ready" && state !== "holding") return;
    window.clearTimeout(holdTimeout);
    if (performance.now() - holdStartedAt >= holdDuration) start();
    else reset(false);
  }

  function cancelHold() {
    if (state === "holding" || state === "ready") reset(false);
  }

  const interactive = "input, textarea, select, button, a, summary, [contenteditable]";
  on(globalShortcut ? window : pad, "keydown", (event) => {
    if (!canUse() || event.defaultPrevented) return;
    if (event.code === "Escape" && state !== "idle") {
      reset();
      onCancel();
    }
    if (event.code !== "Space" || event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.target !== pad && event.target.closest?.(interactive)) return;
    event.preventDefault();
    if (!event.repeat) keyboardHolding = press();
  });
  on(window, "keyup", (event) => {
    if (event.code !== "Space" || !keyboardHolding) return;
    event.preventDefault();
    keyboardHolding = false;
    release();
  });
  on(window, "blur", cancelHold);
  on(pad, "blur", () => {
    if (keyboardHolding) cancelHold();
  });
  on(pad, "pointerdown", (event) => {
    if (!canUse() || !event.isPrimary || event.button !== 0) return;
    pad.setPointerCapture?.(event.pointerId);
    press();
  });
  on(pad, "pointerup", (event) => {
    if (event.isPrimary) release();
  });
  on(pad, "pointercancel", cancelHold);
  on(pad, "click", (event) => {
    if (!canUse() || event.detail !== 0) return;
    if (state === "running") stop();
    else if (state === "idle" && beforeHold()) start();
  });

  reset();
  return reset;
}

export function mountHomeTimer(container, { toast = () => {}, activity } = {}) {
  const pad = container.querySelector("[data-home-pad]");
  const clock = container.querySelector("[data-home-clock]");
  const status = container.querySelector("[data-home-state]");
  const hint = container.querySelector("[data-home-hint]");
  const scramble = container.querySelector("[data-home-scramble]");
  const shuffle = container.querySelector("[data-home-shuffle]");
  const announcement = container.querySelector("[data-home-announce]");
  const saveNote = container.querySelector("[data-home-save]");
  const stages = { idle: "Ready", holding: "Hold", ready: "Release", running: "Solving" };
  const controller = new AbortController();
  const on = (element, event, listener) => element.addEventListener(event, listener, { signal: controller.signal });
  const shuffleScramble = () => { scramble.textContent = makeScramble("3x3"); };
  let timestamp;
  let latestSave = 0;

  if (activity && saveNote) {
    activity.viewer().then((account) => {
      if (!latestSave && !controller.signal.aborted) {
        saveNote.textContent = account ? "Solves sync to your account." : "Sign in to sync your solves.";
      }
    }).catch(() => {
      if (!latestSave && !controller.signal.aborted) saveNote.textContent = "Account storage is unavailable.";
    });
  }

  const resetTimer = bindTimer({
    on, pad,
    onState(state) {
      container.dataset.state = state;
      status.textContent = stages[state];
      hint.textContent = state === "idle" ? "Press and hold here, or hold Space when focused" : overlays[state];
      shuffle.disabled = state !== "idle";
    },
    onTime(value) {
      clock.textContent = value;
    },
    onStart() {
      timestamp = Date.now();
    },
    async onSolve(time) {
      const entry = newSolve(time, { puzzle: "3x3", timestamp, scramble: scramble.textContent });
      const request = ++latestSave;
      announcement.textContent = `${formatTime(time)} seconds.`;
      if (saveNote) saveNote.textContent = "Saving solve…";
      shuffleScramble();
      let status;
      try { status = activity ? await activity.save("solves", entry) : saveDeviceSolve(entry) ? "guest" : null; }
      catch { status = saveDeviceSolve(entry) ? "guest" : null; }
      if (controller.signal.aborted || request !== latestSave) return;
      if (!status) toast("This solve could not be saved.");
      if (saveNote) saveNote.textContent = status ? storageStatus(status) : "This solve could not be saved.";
      announcement.textContent = `${formatTime(time)} seconds. ${status ? storageStatus(status) : "Session result."}`;
    },
    onCancel() {
      announcement.textContent = "Solve cancelled.";
    }
  });
  shuffleScramble();
  on(shuffle, "click", () => {
    shuffleScramble();
    announcement.textContent = "New scramble ready.";
    pad.focus({ preventScroll: true });
  });

  return () => {
    controller.abort();
    resetTimer();
  };
}

function normalizeMoves(value) {
  return value.trim().replace(/[’′‘]/g, "'").replace(/\s+/g, " ").replace(/([RLUDFB]2)'/g, "$1");
}

async function copyText(value) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      // Some browser contexts only allow the selection-based copy path.
    }
  }
  const field = document.createElement("textarea");
  field.value = value;
  field.className = "practice-copy-field";
  field.setAttribute("readonly", "");
  const focused = document.activeElement;
  document.body.append(field);
  field.select();
  const copied = document.execCommand("copy");
  field.remove();
  focused?.focus();
  if (!copied) throw new Error("Clipboard unavailable");
}

export function renderPractice(container, { toast = () => {}, view = "timer", activity } = {}) {
  const savedPuzzle = stored(puzzleKey, "3x3");
  let puzzle = Object.hasOwn(puzzles, savedPuzzle) ? savedPuzzle : "3x3";
  let scramble = makeScramble(puzzle);
  let day = goaDay();
  let entries = activity ? [] : readHistory();
  let mode = "timer";
  let activeSolve;
  let showAll = false;
  let disposed = false;
  let caseIndex = 0;
  let completedCases = 0;
  let matchedCase = false;
  let solveRequest = 0;
  let signedIn = false;
  let storageMessage = activity ? "Loading your solve history…" : "Solves stay on this device.";
  const inProgress = new Map();
  let cameraRequest = 0;
  let stream;
  let recorder;
  let downloadUrl;

  container.innerHTML = `
    <section class="practice" aria-labelledby="practice-heading">
      <header class="practice-intro">
        <div>
          <h1 id="practice-heading">Practice Lab<span>.</span></h1>
          <p>Time your solves, take on the daily scramble, and drill your algorithms.</p>
        </div>
        <div class="practice-modes" role="group" aria-label="Practice mode">
          <button data-mode="timer" type="button" aria-pressed="true">Timer</button>
          <button data-mode="daily" type="button" aria-pressed="false">Daily challenge</button>
          <button data-mode="recall" type="button" aria-pressed="false">Algorithm recall</button>
        </div>
      </header>
      <div class="practice-workspace" data-practice="workspace">
        <div class="practice-stage">
          <div class="practice-controls">
            <label data-practice="regular">Puzzle
              <select data-practice="puzzle">
                ${Object.entries(puzzles).map(([key, { name }]) => `<option value="${key}">${name}</option>`).join("")}
              </select>
            </label>
            <div class="practice-daily-label" data-practice="daily-label" hidden>
              <span>Daily challenge</span>
              <time data-practice="daily-date"></time>
            </div>
            <button class="practice-action practice-shuffle" type="button" data-practice="shuffle">New scramble</button>
          </div>
          <div class="practice-scramble">
            <div class="practice-scramble-header">
              <span>Scramble</span>
              <button type="button" class="practice-action" data-practice="copy">Copy</button>
            </div>
            <p data-practice="scramble"></p>
          </div>
          <button type="button" class="practice-pad" data-practice="pad" data-state="idle" aria-label="Solve timer. Hold and release to start. Press to stop.">
            <span class="practice-pad-marker" aria-hidden="true"><span></span> <span data-practice="state">Ready to practice</span></span>
            <span class="practice-clock" data-practice="clock" aria-hidden="true">0.00</span>
            <span class="practice-pad-hint" data-practice="hint"></span>
          </button>
          <div class="practice-stage-footer">
            <span data-practice="timing-note"></span>
            <span class="practice-sr-only" data-practice="announce" aria-live="polite"></span>
            <details class="practice-camera" data-practice="camera">
              <summary>Record a solve</summary>
              <div class="practice-camera-body">
                <p>Use your camera and download a video when you finish.</p>
                <video data-practice="video" muted autoplay playsinline hidden></video>
                <div class="practice-camera-actions">
                  <button type="button" class="practice-action" data-practice="enable">Enable camera</button>
                  <button type="button" class="practice-action practice-action-accent" data-practice="record" hidden>Start recording</button>
                  <button type="button" class="practice-action" data-practice="close-camera" hidden>Close camera</button>
                  <a class="practice-action practice-action-accent" data-practice="download" hidden>Download video</a>
                </div>
                <p class="practice-camera-status" data-practice="camera-status" role="status"></p>
              </div>
            </details>
          </div>
        </div>
        <aside class="practice-sidebar" aria-label="Solve statistics">
          <div>
            <dl class="practice-stats">
              <div><dt>Personal best</dt><dd data-practice="pb">—</dd></div>
              <div><dt>Latest ao5</dt><dd data-practice="ao5">—</dd></div>
            </dl>
            <a class="practice-action practice-submit-best" data-practice="submit-best" hidden>Submit personal best</a>
          </div>
          <section class="practice-history" aria-labelledby="practice-history-heading">
            <div class="practice-history-header">
              <h2 id="practice-history-heading">Solve history</h2>
              <span data-practice="solve-count">0 solves</span>
            </div>
            <p class="practice-empty" data-practice="empty">Your times will show up here after your first solve.</p>
            <table data-practice="table" hidden>
              <thead><tr><th scope="col">Solve</th><th scope="col">Time</th><th scope="col">Penalty</th></tr></thead>
              <tbody data-practice="history"></tbody>
            </table>
            <button data-practice="more" class="practice-action practice-history-more" type="button" hidden>Show all solves</button>
            <button data-practice="import" class="practice-action practice-history-more" type="button" hidden>Import solves from this device</button>
          </section>
        </aside>
      </div>
      <section class="practice-recall" data-practice="recall" aria-label="Algorithm recall drill" hidden>
        <div class="practice-recall-case">
          <p data-practice="case-type"></p>
          <h2 data-practice="case-name"></h2>
          <p data-practice="case-cue"></p>
          <span data-practice="case-score"></span>
        </div>
        <form class="practice-recall-form" data-practice="recall-form">
          <label for="practice-answer">Enter the moves you remember</label>
          <input id="practice-answer" data-practice="answer" type="text" placeholder="R U R' …" autocomplete="off" spellcheck="false" autocapitalize="off">
          <p data-practice="recall-result" role="status">Use spaces between moves and a prime mark for inverse turns.</p>
          <p data-practice="recall-storage"></p>
          <div class="practice-recall-actions">
            <button type="submit" class="practice-action practice-action-accent">Check moves</button>
            <button data-practice="reveal" class="practice-action" type="button">Reveal answer</button>
            <button data-practice="next" class="practice-action" type="button">Next case</button>
          </div>
        </form>
      </section>
    </section>
  `;

  const root = container.querySelector(".practice");
  const parts = Object.fromEntries(
    Array.from(root.querySelectorAll("[data-practice]"), (element) => [element.dataset.practice, element])
  );
  const modes = Array.from(root.querySelectorAll("[data-mode]"));
  const controller = new AbortController();
  const on = (element, event, listener) => element.addEventListener(event, listener, { signal: controller.signal });

  function currentEntries() {
    return mode === "daily"
      ? entries.filter((entry) => entry.day === day)
      : entries.filter((entry) => !entry.day && entry.puzzle === puzzle);
  }

  function updateHistory() {
    const results = currentEntries();
    const visible = showAll ? results : results.slice(0, 8);
    const best = bestTime(results);
    parts.pb.textContent = formatTime(best);
    parts.ao5.textContent = formatTime(averageOfFive(results));
    const submitBest = parts["submit-best"];
    const seconds = best === null ? 0 : best / 1000;
    submitBest.hidden = seconds < 0.1 || seconds > 7200;
    if (!submitBest.hidden) {
      const params = new URLSearchParams({ time: seconds.toFixed(3), category: mode === "daily" ? "3x3" : puzzle });
      submitBest.href = `#records?${params}`;
    }
    parts["solve-count"].textContent = `${results.length} ${results.length === 1 ? "solve" : "solves"}`;
    parts.empty.hidden = results.length > 0;
    parts.table.hidden = results.length === 0;
    parts.more.hidden = results.length <= 8;
    parts.more.textContent = showAll ? "Show recent solves" : "Show all solves";
    parts.import.hidden = !signedIn || !deviceSolvesToImport().length;

    const focused = parts.history.contains(document.activeElement) ? document.activeElement.dataset.entry : null;
    parts.history.replaceChildren(...visible.map((entry, i) => {
      const row = document.createElement("tr");
      const index = row.insertCell();
      const time = row.insertCell();
      const penalty = row.insertCell();
      const number = results.length - i;
      index.textContent = String(number);
      index.title = typeof entry.scramble === "string" ? entry.scramble : "";
      time.textContent = formatTime(resultTime(entry));
      time.title = entry.penalty === "ok" ? "" : `Raw time ${formatTime(entry.time)}`;

      const select = document.createElement("select");
      select.setAttribute("aria-label", `Penalty for solve ${number}`);
      select.dataset.entry = entry.id;
      select.add(new Option("OK", "ok"));
      select.add(new Option("+2", "+2"));
      select.add(new Option("DNF", "dnf"));
      select.value = entry.penalty;
      penalty.append(select);
      return row;
    }));
    if (focused) {
      Array.from(parts.history.querySelectorAll("select")).find((select) => select.dataset.entry === focused)?.focus();
    }
  }

  function updateScramble() {
    parts.scramble.textContent = mode === "daily" ? dailyScramble(day) : scramble;
    parts["daily-date"].dateTime = day;
    parts["daily-date"].textContent = new Date(`${day}T12:00:00+05:30`).toLocaleDateString("en-IN", {
      month: "short", day: "numeric", timeZone: "Asia/Kolkata"
    });
  }

  function updateStorageNote() {
    const dailyNote = mode === "daily" ? "New scramble at midnight in Goa. " : "";
    parts["timing-note"].textContent = dailyNote + storageMessage;
  }

  function deviceSolvesToImport() {
    const current = new Set(entries.map(({ id }) => id));
    return mergeHistory(readHistory(), activity?.guestItems("solves") ?? [])
      .filter((entry) => !current.has(entry.id) && Number.isSafeInteger(entry.timestamp) && typeof entry.scramble === "string");
  }

  async function loadSolves() {
    if (!activity) return;
    const request = ++solveRequest;
    try {
      const result = await activity.list("solves");
      if (disposed || request !== solveRequest) return;
      signedIn = result.signedIn;
      entries = mergeHistory(signedIn ? [] : readHistory(), result.items, [...inProgress.values()]);
      storageMessage = result.pending ? "Solves are waiting to sync." : result.offline ? "Showing cached solve history."
        : signedIn ? "Solves sync to your account." : "Sign in to sync your solves.";
    } catch {
      if (disposed || request !== solveRequest) return;
      entries = mergeHistory(readHistory(), entries);
      storageMessage = "Account history is temporarily unavailable.";
    }
    updateStorageNote();
    updateHistory();
  }

  async function persistSolve(entry) {
    entries = mergeHistory(entries, [entry]);
    inProgress.set(entry.id, entry);
    updateHistory();
    let status;
    let canonical;
    try {
      status = activity ? await activity.save("solves", entry) : saveDeviceSolve(entry) ? "guest" : null;
      if (status === "saved") canonical = await activity.savedItem("solves", entry.id);
      if (status === "guest" && readHistory().some((saved) => saved.id === entry.id)) saveDeviceSolve(entry);
    } catch {
      status = saveDeviceSolve(entry) ? "guest" : null;
    }
    if (inProgress.get(entry.id) !== entry) return status;
    inProgress.delete(entry.id);
    if (disposed) return status;
    if (canonical) entries = mergeHistory(entries, [canonical]);
    storageMessage = status ? storageStatus(status) : "This solve could not be saved.";
    updateStorageNote();
    updateHistory();
    return status;
  }

  const stages = { idle: "Ready to practice", holding: "Get set", ready: "Ready", running: "Timing" };
  const resetTimer = bindTimer({
    on, pad: parts.pad, globalShortcut: true,
    canUse: () => mode !== "recall",
    beforeHold() {
      if (mode !== "daily" || day === goaDay()) return true;
      day = goaDay();
      updateScramble();
      updateHistory();
      toast("Today’s scramble is ready. Look it over before starting.");
      return false;
    },
    onState(state) {
      parts.hint.textContent = overlays[state];
      parts.state.textContent = stages[state];
      parts.puzzle.disabled = state !== "idle";
      parts.shuffle.disabled = state !== "idle";
      parts.copy.disabled = state !== "idle";
    },
    onTime(value) {
      parts.clock.textContent = value;
    },
    onStart() {
      activeSolve = { puzzle, timestamp: Date.now(), scramble };
      if (mode === "daily") {
        activeSolve = { ...activeSolve, puzzle: "3x3", day, scramble: dailyScramble(day) };
      }
    },
    async onSolve(time) {
      const previousBest = bestTime(currentEntries());
      if (mode === "daily") day = goaDay();
      const isBest = previousBest !== null && time < previousBest;
      if (isBest) toast(`New personal best · ${formatTime(time)} s`);
      const save = persistSolve(newSolve(time, activeSolve));
      if (mode === "timer") scramble = makeScramble(puzzle);
      updateScramble();
      const status = await save;
      if (!disposed) parts.announce.textContent = `${formatTime(time)} seconds. ${status ? storageStatus(status) : "Session result."}`;
    },
    onCancel() {
      parts.announce.textContent = "Solve cancelled.";
    }
  });

  function updateCase() {
    const current = cases[caseIndex];
    parts["case-type"].textContent = current.type;
    parts["case-name"].textContent = current.name;
    parts["case-cue"].textContent = current.cue;
    parts["case-score"].textContent = `${completedCases} ${completedCases === 1 ? "match" : "matches"} this session`;
    parts.answer.value = "";
    parts["recall-result"].textContent = "Use spaces between moves and a prime mark for inverse turns.";
    parts["recall-result"].classList.remove("practice-recall-answer");
    matchedCase = false;
  }

  async function loadRecall() {
    if (!activity) return;
    try {
      const { items, signedIn, pending, offline } = await activity.list("recall-attempts");
      if (disposed || mode !== "recall") return;
      const correct = items.filter((attempt) => attempt.correct).length;
      const location = pending ? "Waiting to sync" : offline ? "Cached history" : signedIn ? "Account history" : "Device history";
      parts["recall-storage"].textContent = `${location} · ${correct} of ${items.length} matched`;
    } catch {
      if (!disposed && mode === "recall") parts["recall-storage"].textContent = "Recall history is temporarily unavailable.";
    }
  }

  function changeMode(value) {
    if (mode === value) return;
    mode = value;
    showAll = false;
    resetTimer();
    if (mode === "daily") day = goaDay();
    if (mode === "recall") {
      closeCamera();
      parts.camera.open = false;
    }
    for (const button of modes) button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    parts.workspace.hidden = mode === "recall";
    parts.recall.hidden = mode !== "recall";
    parts.regular.hidden = mode !== "timer";
    parts.shuffle.hidden = mode !== "timer";
    parts["daily-label"].hidden = mode !== "daily";
    updateStorageNote();
    updateHistory();
    updateScramble();
    if (mode === "recall") loadRecall();
  }

  function closeCamera() {
    cameraRequest += 1;
    if (recorder?.state === "recording") recorder.stop();
    stream?.getTracks().forEach((track) => track.stop());
    stream = undefined;
    parts.video.srcObject = null;
    parts.video.hidden = true;
    parts.enable.hidden = false;
    parts.enable.disabled = false;
    parts.record.hidden = true;
    parts["close-camera"].hidden = true;
    parts["camera-status"].textContent = "";
  }

  on(parts.enable, "click", async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      parts["camera-status"].textContent = "Video recording is unavailable in this browser.";
      return;
    }
    const request = ++cameraRequest;
    parts.enable.disabled = true;
    parts["camera-status"].textContent = "Waiting for camera permission…";
    try {
      const camera = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      if (disposed || request !== cameraRequest) {
        camera.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = camera;
      parts.video.srcObject = stream;
      parts.video.hidden = false;
      parts.enable.hidden = true;
      parts.record.hidden = false;
      parts["close-camera"].hidden = false;
      parts["camera-status"].textContent = "";
    } catch {
      if (disposed || request !== cameraRequest) return;
      parts.enable.disabled = false;
      parts["camera-status"].textContent = "Could not access the camera. Check your browser permissions.";
    }
  });

  on(parts.record, "click", () => {
    if (!stream) return;
    if (recorder?.state === "recording") {
      recorder.stop();
      return;
    }
    const chunks = [];
    try {
      recorder = new MediaRecorder(stream);
      const activeRecorder = recorder;
      activeRecorder.addEventListener("dataavailable", (event) => {
        if (event.data.size) chunks.push(event.data);
      });
      activeRecorder.addEventListener("stop", () => {
        if (disposed || recorder !== activeRecorder) return;
        parts.record.textContent = "Start recording";
        if (!chunks.length) {
          parts["camera-status"].textContent = "The recording did not produce a video.";
          return;
        }
        const type = activeRecorder.mimeType || chunks[0].type || "video/webm";
        if (downloadUrl) URL.revokeObjectURL(downloadUrl);
        downloadUrl = URL.createObjectURL(new Blob(chunks, { type }));
        parts.download.href = downloadUrl;
        parts.download.download = `bgcs-solve-${goaDay()}.${type.includes("mp4") ? "mp4" : "webm"}`;
        parts.download.hidden = false;
        parts["camera-status"].textContent = "Video ready to download.";
      }, { once: true });
      activeRecorder.addEventListener("error", () => {
        if (disposed || recorder !== activeRecorder) return;
        parts.record.textContent = "Start recording";
        parts["camera-status"].textContent = "Recording stopped because the camera returned an error.";
      }, { once: true });
      activeRecorder.start();
      parts.record.textContent = "Stop recording";
      parts["camera-status"].textContent = "Recording…";
      parts.pad.focus({ preventScroll: true });
    } catch {
      parts["camera-status"].textContent = "The camera opened, but recording could not start.";
    }
  });
  on(parts["close-camera"], "click", closeCamera);
  on(parts.camera, "toggle", () => {
    if (!parts.camera.open) closeCamera();
  });

  for (const button of modes) on(button, "click", () => changeMode(button.dataset.mode));

  on(parts.puzzle, "change", () => {
    puzzle = parts.puzzle.value;
    storeValue(puzzleKey, puzzle);
    scramble = makeScramble(puzzle);
    showAll = false;
    resetTimer();
    updateScramble();
    updateHistory();
  });
  on(parts.shuffle, "click", () => {
    scramble = makeScramble(puzzle);
    resetTimer();
    updateScramble();
    parts.pad.focus({ preventScroll: true });
  });
  on(parts.copy, "click", async () => {
    try {
      await copyText(parts.scramble.textContent);
      toast("Scramble copied.");
    } catch {
      toast("Clipboard unavailable. You can select the scramble and copy it.");
    }
  });
  on(parts.more, "click", () => {
    showAll = !showAll;
    updateHistory();
  });
  on(parts.import, "click", async () => {
    parts.import.disabled = true;
    const items = deviceSolvesToImport();
    let imported = 0;
    for (const item of items) {
      const status = await persistSolve(item);
      if (status === "saved" || status === "queued") imported += 1;
    }
    if (disposed) return;
    parts.import.disabled = false;
    await loadSolves();
    toast(`${imported} of ${items.length} device solves added to your account history.`);
  });
  on(parts.history, "change", (event) => {
    const select = event.target.closest("select[data-entry]");
    if (!select || !penalties.includes(select.value)) return;
    const entry = entries.find((solve) => solve.id === select.dataset.entry);
    if (entry) persistSolve({ ...entry, penalty: select.value });
  });

  on(parts["recall-form"], "submit", async (event) => {
    event.preventDefault();
    const current = cases[caseIndex];
    const answer = normalizeMoves(parts.answer.value);
    parts["recall-result"].classList.remove("practice-recall-answer");
    if (!answer) {
      parts["recall-result"].textContent = "Enter the moves first.";
      return;
    }
    const correct = answer === normalizeMoves(current.moves);
    if (correct) {
      if (!matchedCase) completedCases += 1;
      matchedCase = true;
      parts["case-score"].textContent = `${completedCases} ${completedCases === 1 ? "match" : "matches"} this session`;
      parts["recall-result"].textContent = "That matches the stored sequence.";
    } else {
      parts["recall-result"].textContent = "That sequence differs from this version. Try again or reveal the stored moves.";
    }
    if (!activity) return;
    try {
      await activity.save("recall-attempts", { id: crypto.randomUUID(), caseName: current.name, correct, timestamp: Date.now() });
      await loadRecall();
    } catch {
      if (!disposed && mode === "recall") parts["recall-storage"].textContent = "This attempt could not be saved.";
    }
  });
  on(parts.reveal, "click", () => {
    parts["recall-result"].classList.add("practice-recall-answer");
    parts["recall-result"].textContent = cases[caseIndex].moves;
  });
  on(parts.next, "click", () => {
    caseIndex = (caseIndex + 1) % cases.length;
    updateCase();
    parts.answer.focus();
  });

  on(window, "storage", (event) => {
    if (event.key !== historyKey || signedIn) return;
    if (activity) { loadSolves(); return; }
    entries = readHistory();
    updateHistory();
  });
  on(window, "online", () => {
    loadSolves();
    if (mode === "recall") loadRecall();
  });

  parts.puzzle.value = puzzle;
  updateScramble();
  updateHistory();
  updateStorageNote();
  updateCase();
  if (["daily", "recall"].includes(view)) changeMode(view);
  loadSolves();

  return () => {
    disposed = true;
    controller.abort();
    resetTimer();
    closeCamera();
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  };
}
