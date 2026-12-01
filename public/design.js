const colors = {
  w: { name: 'Ivory', hex: '#faf5dd' },
  y: { name: 'Yellow', hex: '#e9f45f' },
  o: { name: 'Orange', hex: '#e78b53' },
  r: { name: 'Red', hex: '#d06353' },
  b: { name: 'Blue', hex: '#5e81cd' },
  g: { name: 'Green', hex: '#6ab086' },
};

const puzzles = {
  'mirror-blocks': ['Mirror Blocks', 'Start with the thinnest center and match the four edges to its height. Feel for a flat layer before moving on.'],
  fisher: ['Fisher Cube', 'Choose a face as your reference. On each move, follow the mechanism’s layer cut through the puzzle.'],
  windmill: ['Windmill Cube', 'Find the offset seams on the solved cube first. After scrambling, use those seams to identify a whole layer before turning it.'],
  axis: ['Axis Cube', 'Line up a turn on its slanted cut before applying pressure. Restore a corner and its adjacent edges as a reference for the surrounding pieces.'],
  'square-1': ['Square-1', 'Line up the right-half slice cut on both layers before slicing. Alternate wide corners and narrow edges to restore square faces.'],
};

const cases = {
  'one-slice': ['One slice', [[-1, 1]]],
  'two-slices': ['Two slices', [[-1, 1], [0, -3]]],
  'three-slices': ['Three slices', [[-1, 1], [0, -3], [0, -1]]],
};
const cubeShape = ['011233455677', '998bbaddcffe'];
const physicalSetups = [
  "R U R' U' F2 R2",
  "U2 F R' U F' R",
  "F2 U R U' R2 F",
  "R2 U' F R U2 F'",
];
const draftKey = 'bgcs-cube-art-draft-v1';
const dateLabel = new Intl.DateTimeFormat('en-IN', { month: 'short', day: 'numeric', timeZone: 'Asia/Kolkata' });

function readSaved(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

function saveLocal(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage is optional. */ }
}

function fromHash() {
  const query = new URLSearchParams(location.hash.split('?')[1]);
  const [size, cells] = (query.get('mosaic') ?? '').split('.');
  if (validMosaic(Number(size), cells)) return { size: Number(size), cells, title: '' };
  const face = query.get('face');
  return validMosaic(1, face) ? { size: 1, cells: face, title: '' } : null;
}

function validMosaic(size, cells) {
  return Number.isInteger(size) && size >= 1 && size <= 4
    && typeof cells === 'string' && cells.length === 9 * size * size && /^[wyorbg]+$/u.test(cells);
}

function presetCells(preset, size) {
  const edge = size * 3;
  return Array.from({ length: edge ** 2 }, (_, i) => {
    const row = Math.floor(i / edge);
    const col = i % edge;
    const y = (row + .5) / edge;
    const x = (col + .5) / edge;
    if (preset === 'monsoon') {
      const crest = .45 + Math.sin(x * Math.PI * 2 - .6) * .18;
      if (y < crest - .12) return 'w';
      if (y < crest) return 'y';
      return Math.floor((y - crest) * 13) % 5 === 3 ? 'g' : 'b';
    }
    if (preset === 'sunset') {
      const distance = Math.hypot(x - .48, y - .43);
      if (distance < .19) return 'w';
      if (y > .74) return row % 3 === 0 ? 'g' : 'b';
      return y < .28 ? 'r' : y < .58 ? 'o' : 'y';
    }
    if (preset === 'diamond') {
      const distance = Math.abs(x - .5) + Math.abs(y - .5);
      return distance < .19 ? 'w' : distance < .39 ? 'y' : distance < .59 ? 'g' : 'b';
    }
    return 'w';
  }).join('');
}

function patchCell(cells, index, color) {
  return cells.slice(0, index) + color + cells.slice(index + 1);
}

function resizeCells(cells, oldSize, nextSize) {
  const oldEdge = oldSize * 3;
  const nextEdge = nextSize * 3;
  return Array.from({ length: nextEdge ** 2 }, (_, index) => {
    const row = Math.floor(index / nextEdge);
    const col = index % nextEdge;
    return row < oldEdge && col < oldEdge ? cells[row * oldEdge + col] : 'w';
  }).join('');
}

function toCanvas(size, cells) {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 958;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = '#1b3128';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const margin = 42;
  const gutter = size === 1 ? 0 : 12;
  const cube = (canvas.width - 2 * margin - (size - 1) * gutter) / size;
  const inset = Math.min(12, cube / 25);
  const sticker = (cube - 4 * inset) / 3;
  for (let i = 0; i < size ** 2; i += 1) {
    const cubeRow = Math.floor(i / size);
    const cubeCol = i % size;
    const x = margin + cubeCol * (cube + gutter);
    const y = margin + cubeRow * (cube + gutter);
    context.fillStyle = '#0f1e16';
    context.beginPath();
    context.roundRect(x, y, cube, cube, inset * 1.1);
    context.fill();
    for (let j = 0; j < 9; j += 1) {
      const row = Math.floor(j / 3);
      const col = j % 3;
      const color = cells[(cubeRow * 3 + row) * (size * 3) + cubeCol * 3 + col];
      context.fillStyle = colors[color].hex;
      context.beginPath();
      context.roundRect(x + inset + col * (sticker + inset), y + inset + row * (sticker + inset), sticker, sticker, inset * .7);
      context.fill();
    }
  }
  context.fillStyle = '#f4f0e6';
  context.font = '600 22px monospace';
  context.fillText(`BGCS CUBE ART  ·  ${size} × ${size} CUBES`, margin, 918);
  return canvas.toDataURL('image/png');
}

function addText(parent, tag, text, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  parent.append(node);
  return node;
}

function formatTime(time) {
  const seconds = Math.floor(time / 1000);
  const fraction = String(Math.floor(time / 10) % 100).padStart(2, '0');
  return seconds < 60 ? `${seconds}.${fraction}` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}.${fraction}`;
}

function activityFeed(activity, collection, onChange, signal) {
  let items = [];
  let signedIn = null;
  let loadError = false;

  function update() {
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (!signal.aborted) onChange({ items, signedIn, loadError });
  }

  if (activity) {
    activity.list(collection).then((response) => {
      signedIn = response.signedIn;
      items = [...new Map([...response.items, ...items].map((entry) => [entry.id, entry])).values()];
      update();
    }).catch(() => {
      loadError = true;
      update();
    });
  }

  return async (item) => {
    if (!activity) throw new Error('Activity storage is unavailable.');
    const status = await activity.save(collection, item);
    const existing = items.findIndex((entry) => entry.id === item.id);
    if (existing === -1) items = [item, ...items];
    signedIn = status !== 'guest';
    update();
    return status;
  };
}

function scopeLabel(signedIn, loadError, noun, count) {
  if (loadError) return `Could not load saved ${noun}.`;
  if (signedIn === null) return `Loading your ${noun}…`;
  const empty = count ? '' : `No ${noun} saved yet. `;
  return empty + (signedIn ? 'Your BITS account' : 'This browser · sign in to sync new activity');
}

function saveMessage(status, name) {
  if (status === 'saved') return `${name} saved to your BITS account.`;
  if (status === 'queued') return `${name} kept here and queued to sync.`;
  return `${name} saved on this browser.`;
}

function mountArt(root, activity, toast, signal) {
  const saved = readSaved(draftKey);
  const oldFace = readSaved('bgcs-design-face-v1');
  const original = fromHash() ?? (validMosaic(saved?.size, saved?.cells) ? saved : (
    validMosaic(1, oldFace) ? { size: 1, cells: oldFace, title: '' } : { size: 3, cells: presetCells('monsoon', 3), title: '' }
  ));
  let { size, cells } = original;
  let selected = 'b';
  let focusIndex = 0;
  let saving = false;
  let pendingItem = null;
  let items = [];
  let boardSize = 0;
  const undoHistory = [];
  const grid = root.querySelector('[data-mosaic]');
  const palette = [...root.querySelectorAll('[data-color]')];
  const undo = root.querySelector('[data-undo]');
  const sizeControl = root.querySelector('[data-size]');
  const preset = root.querySelector('[data-preset]');
  const title = root.querySelector('[data-title]');
  const saveButton = root.querySelector('[data-save-art]');
  const shareField = root.querySelector('[data-share-link]');
  const message = root.querySelector('[data-art-message]');
  const scope = root.querySelector('[data-art-scope]');
  const library = root.querySelector('[data-art-list]');
  const inventory = root.querySelector('[data-inventory]');
  const quantity = root.querySelector('[data-quantity]');
  const colorName = root.querySelector('[data-color-name]');
  title.value = original.title ?? '';

  const storeArt = activityFeed(activity, 'cube-art', (state) => {
    items = state.items;
    scope.textContent = scopeLabel(state.signedIn, state.loadError, 'designs', items.length);
    library.replaceChildren();
    for (const [index, item] of items.entries()) {
      if (!validMosaic(item.size, item.cells)) continue;
      const row = addText(library, 'li', '');
      const button = addText(row, 'button', item.title, 'design-saved-item');
      button.type = 'button';
      button.dataset.openDesign = index;
      addText(button, 'small', `${item.size} × ${item.size} cubes  ·  ${dateLabel.format(new Date(item.createdAt))}`);
    }
    library.hidden = library.children.length === 0;
  }, signal);

  function rebuildGrid() {
    const edge = size * 3;
    grid.style.setProperty('--cube-count', size);
    grid.dataset.size = size;
    grid.replaceChildren();
    for (let cube = 0; cube < size ** 2; cube += 1) {
      const cubeRow = Math.floor(cube / size);
      const cubeCol = cube % size;
      const block = document.createElement('div');
      block.className = 'design-art-cube';
      block.setAttribute('role', 'group');
      block.setAttribute('aria-label', `Cube row ${cubeRow + 1}, column ${cubeCol + 1}`);
      for (let j = 0; j < 9; j += 1) {
        const row = cubeRow * 3 + Math.floor(j / 3);
        const col = cubeCol * 3 + j % 3;
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.dataset.sticker = row * edge + col;
        block.append(cell);
      }
      grid.append(block);
    }
    boardSize = size;
  }

  function render() {
    const edge = size * 3;
    if (size !== boardSize) rebuildGrid();
    for (const tile of grid.querySelectorAll('[data-sticker]')) {
      const index = Number(tile.dataset.sticker);
      const { name, hex } = colors[cells[index]];
      tile.style.setProperty('--sticker-color', hex);
      tile.setAttribute('aria-label', `Sticker row ${Math.floor(index / edge) + 1}, column ${index % edge + 1}, ${name}`);
      tile.tabIndex = index === focusIndex ? 0 : -1;
    }
    for (const swatch of palette) swatch.setAttribute('aria-pressed', String(swatch.dataset.color === selected));
    colorName.textContent = colors[selected].name;
    quantity.textContent = `${size ** 2} ${size === 1 ? 'cube' : 'cubes'} · ${edge ** 2} visible stickers`;
    inventory.replaceChildren();
    for (const [key, color] of Object.entries(colors)) {
      const stat = addText(inventory, 'div', '');
      const label = addText(stat, 'dt', color.name);
      label.style.setProperty('--sticker-color', color.hex);
      addText(stat, 'dd', cells.split(key).length - 1);
    }
    sizeControl.value = size;
    undo.disabled = !undoHistory.length;
  }

  function rememberDraft() {
    saveLocal(draftKey, { size, cells, title: title.value });
    shareField.hidden = true;
    if (fromHash()) window.history.replaceState(window.history.state, '', `${location.pathname}${location.search}#design/cube-art`);
  }

  function replaceDraft(nextSize, nextCells) {
    if (nextSize === size && nextCells === cells) return;
    undoHistory.push({ size, cells });
    if (undoHistory.length > 30) undoHistory.shift();
    size = nextSize;
    cells = nextCells;
    focusIndex = Math.min(focusIndex, cells.length - 1);
    rememberDraft();
    render();
  }

  root.addEventListener('click', async (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const { color, sticker, openDesign } = button.dataset;
    if (color) {
      selected = color;
      render();
    } else if (sticker !== undefined) {
      focusIndex = Number(sticker);
      preset.value = '';
      replaceDraft(size, patchCell(cells, focusIndex, selected));
    } else if (button === undo && undoHistory.length) {
      ({ size, cells } = undoHistory.pop());
      focusIndex = Math.min(focusIndex, cells.length - 1);
      preset.value = '';
      rememberDraft();
      render();
    } else if (openDesign !== undefined) {
      const item = items[Number(openDesign)];
      if (!item) return;
      title.value = item.title;
      preset.value = '';
      replaceDraft(item.size, item.cells);
      rememberDraft();
      message.textContent = 'Design opened in the editor.';
      title.focus();
    } else if (button.hasAttribute('data-download')) {
      const png = toCanvas(size, cells);
      if (!png) return toast('This browser could not make a PNG.');
      const link = document.createElement('a');
      link.href = png;
      link.download = 'bgcs-cube-mosaic.png';
      link.click();
    } else if (button.hasAttribute('data-share')) {
      const url = new URL(location.href);
      url.hash = `design/cube-art?mosaic=${size}.${cells}`;
      try {
        await navigator.clipboard.writeText(url.href);
        shareField.hidden = true;
        toast('Mosaic link copied.');
      } catch {
        shareField.hidden = false;
        shareField.value = url.href;
        shareField.focus();
        shareField.select();
      }
    } else if (button === saveButton && !saving) {
      const name = title.value.trim();
      if (!name) {
        message.textContent = 'Give your design a name before saving.';
        title.focus();
        return;
      }
      const matchesDraft = (entry) => entry?.title === name && entry.size === size && entry.cells === cells;
      if (items.some(matchesDraft)) {
        message.textContent = 'This design is already in your saved designs.';
        return;
      }
      if (!matchesDraft(pendingItem)) {
        pendingItem = { id: crypto.randomUUID(), title: name, size, cells, createdAt: new Date().toISOString() };
      }
      saving = true;
      saveButton.disabled = true;
      message.textContent = 'Saving design…';
      try {
        const status = await storeArt(pendingItem);
        pendingItem = null;
        if (!signal.aborted) message.textContent = saveMessage(status, 'Design');
      } catch {
        if (!signal.aborted) message.textContent = 'Could not save the design. Your drawing is still open. Try saving again.';
      } finally {
        saving = false;
        saveButton.disabled = false;
      }
    }
  }, { signal });

  grid.addEventListener('focusin', (event) => {
    if (event.target.dataset.sticker !== undefined) {
      const previous = grid.querySelector('[tabindex="0"]');
      if (previous) previous.tabIndex = -1;
      focusIndex = Number(event.target.dataset.sticker);
      event.target.tabIndex = 0;
    }
  }, { signal });

  grid.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const steps = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (!Object.hasOwn(steps, event.key)) return;
    event.preventDefault();
    const edge = size * 3;
    const [dr, dc] = steps[event.key];
    const row = Math.floor(focusIndex / edge) + dr;
    const col = focusIndex % edge + dc;
    if (row >= 0 && row < edge && col >= 0 && col < edge) {
      grid.querySelector(`[data-sticker="${row * edge + col}"]`)?.focus();
    }
  }, { signal });

  sizeControl.addEventListener('change', () => {
    const nextSize = Number(sizeControl.value);
    preset.value = '';
    replaceDraft(nextSize, resizeCells(cells, size, nextSize));
  }, { signal });
  preset.addEventListener('change', () => {
    if (preset.value) replaceDraft(size, presetCells(preset.value, size));
  }, { signal });
  title.addEventListener('input', rememberDraft, { signal });
  if (size === 3 && cells === presetCells('monsoon', 3)) preset.value = 'monsoon';
  render();
}

function rotateLayer(layer, turns) {
  const offset = (turns + 12) % 12;
  return layer.slice(12 - offset) + layer.slice(0, 12 - offset);
}

function hasCut(layer) {
  return layer[0] !== layer[11] && layer[5] !== layer[6];
}

function sliceLayers(top, bottom) {
  return [top.slice(0, 6) + bottom.slice(0, 6), top.slice(6) + bottom.slice(6)];
}

function isSquare(layer) {
  const widths = Array.from(layer, (piece, i) => piece === layer[(i + 1) % 12] ? 'C' : 'E').join('');
  return /^(CEE){4}$|^(ECE){4}$|^(EEC){4}$/u.test(widths);
}

function diagramPieces(layer, offset) {
  const ring = rotateLayer(layer, offset);
  return Array.from(ring, (piece, i) => ({
    angle: -Math.PI / 2 + i * Math.PI / 6,
    width: ring[(i + 1) % 12] === piece ? 2 : 1,
    start: ring[(i + 11) % 12] !== piece,
  })).filter(({ start }) => start);
}

function drawLayer(canvas, layer, top) {
  const ctx = canvas.getContext('2d');
  const pieces = diagramPieces(layer, top ? 6 : 0);
  canvas.setAttribute('aria-label', `${top ? 'Top' : 'Bottom'} layer. ${pieces.map(({ width }) => width === 2 ? 'Corner' : 'edge').join(', ')}. ${hasCut(layer) ? 'Slice cut open.' : 'Slice cut blocked.'}`);
  if (!ctx) return;
  const center = canvas.width / 2;
  const step = Math.PI / 6;
  const point = (angle, radius) => [center + Math.cos(angle) * radius, center + Math.sin(angle) * radius];
  const base = center * .57;
  const edgeRadius = base / Math.cos(step / 2);
  const cornerRadius = base * Math.SQRT2;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.beginPath();
  ctx.arc(center, center, center * .87, 0, Math.PI * 2);
  ctx.strokeStyle = '#7fa58c55';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const { angle, width } of pieces) {
    ctx.beginPath();
    ctx.moveTo(center, center);
    ctx.lineTo(...point(angle, edgeRadius));
    if (width === 2) ctx.lineTo(...point(angle + step, cornerRadius));
    ctx.lineTo(...point(angle + width * step, edgeRadius));
    ctx.closePath();
    ctx.fillStyle = width === 2 ? '#e9f45f' : '#9cbfaf';
    ctx.fill();
    ctx.strokeStyle = '#172a21';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(center, center * .08);
  ctx.lineTo(center, center * 1.92);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#12241b';
  ctx.stroke();
  ctx.setLineDash([7, 4]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = hasCut(layer) ? '#e7f0cc' : '#ffae84';
  ctx.stroke();
  ctx.setLineDash([]);
}

function notation(turns) {
  return turns.map(([a, b]) => a || b ? `(${a}, ${b}) /` : '/').join('  ');
}

function inverseNotation(turns) {
  const invert = (value) => value === 6 ? 6 : -value;
  return [...turns].reverse().map(([a, b]) => a || b ? `/ (${invert(a)}, ${invert(b)})` : '/').join('  ');
}

function mountShapeshifter(root, activity, signal) {
  const scope = root.querySelector('[data-shape-scope]');
  const log = root.querySelector('[data-shape-log]');
  const status = root.querySelector('[data-shape-message]');
  const resultVersions = { physical: 0, simulator: 0 };
  const storeAttempt = activityFeed(activity, 'shape-attempts', (state) => {
    scope.textContent = scopeLabel(state.signedIn, state.loadError, 'shape attempts', state.items.length);
    log.replaceChildren();
    for (const entry of state.items) {
      if (!Object.hasOwn(puzzles, entry.puzzle)) continue;
      const row = addText(log, 'li', '');
      const details = addText(row, 'div', '');
      addText(details, 'strong', puzzles[entry.puzzle][0]);
      const description = entry.mode === 'simulator' ? `Simulator · ${entry.moves} inputs` : 'Physical puzzle';
      addText(details, 'small', `${description} · ${dateLabel.format(new Date(entry.createdAt))}`);
      addText(row, 'span', formatTime(entry.timeMs), 'shape-log-time');
    }
    log.hidden = log.children.length === 0;
  }, signal);

  async function record(puzzle, mode, elapsed, moves) {
    const version = ++resultVersions[mode];
    const isCurrent = () => !signal.aborted && version === resultVersions[mode];
    const item = { id: crypto.randomUUID(), puzzle, mode, timeMs: Math.round(elapsed), moves, createdAt: new Date().toISOString() };
    const result = root.querySelector(mode === 'physical' ? '[data-physical-result]' : '[data-sim-result]');
    const retry = root.querySelector(mode === 'physical' ? '[data-retry-physical]' : '[data-retry-sim]');
    result.textContent = 'Saving attempt…';
    retry.hidden = true;
    async function submit() {
      try {
        const saved = await storeAttempt(item);
        if (isCurrent()) result.textContent = saveMessage(saved, 'Attempt');
      } catch {
        if (!isCurrent()) return;
        result.textContent = `Attempt timed at ${formatTime(item.timeMs)}. Could not save it.`;
        retry.hidden = false;
        retry.onclick = () => {
          retry.hidden = true;
          result.textContent = 'Saving attempt…';
          submit();
        };
      }
    }
    await submit();
  }

  const caseControl = root.querySelector('[data-case]');
  const top = root.querySelector('[data-top-layer]');
  const bottom = root.querySelector('[data-bottom-layer]');
  const slice = root.querySelector('[data-slice]');
  const restore = root.querySelector('[data-restore]');
  const simSetup = root.querySelector('[data-sim-setup]');
  const solution = root.querySelector('[data-solution]');
  const simClock = root.querySelector('[data-sim-clock]');
  const moveCount = root.querySelector('[data-move-count]');
  const simResult = root.querySelector('[data-sim-result]');
  let layers;
  let inputs;
  let simStart = null;
  let simTime = 0;
  let simDone = false;

  const puzzleControl = root.querySelector('[data-puzzle]');
  const physicalSetup = root.querySelector('[data-physical-setup]');
  const physicalGuide = root.querySelector('[data-physical-guide]');
  const physicalClock = root.querySelector('[data-physical-clock]');
  const physicalToggle = root.querySelector('[data-physical-toggle]');
  const physicalNew = root.querySelector('[data-physical-new]');
  const physicalCancel = root.querySelector('[data-physical-cancel]');
  let setupIndex = 0;
  let physicalStart = null;
  let physicalTime = 0;
  let frame = null;

  function checkFrame() {
    if (frame === null && (physicalStart !== null || simStart !== null)) frame = requestAnimationFrame(tick);
  }

  function tick(now) {
    frame = null;
    if (physicalStart !== null) physicalClock.textContent = formatTime(now - physicalStart);
    if (simStart !== null) simClock.textContent = formatTime(now - simStart);
    checkFrame();
  }

  function drawSimulator() {
    drawLayer(top, layers[0], true);
    drawLayer(bottom, layers[1], false);
    slice.disabled = simDone || !layers.every(hasCut);
    for (const turn of root.querySelectorAll('[data-turn]')) turn.disabled = simDone;
    moveCount.textContent = `${inputs} ${inputs === 1 ? 'input' : 'inputs'}`;
    if (simDone) {
      status.textContent = 'Both layers are square.';
    } else if (layers.every(hasCut)) {
      status.textContent = 'Both cuts are open. You can slice.';
    } else {
      const blocked = !hasCut(layers[0]) && !hasCut(layers[1]) ? 'both layers' : !hasCut(layers[0]) ? 'the top layer' : 'the bottom layer';
      status.textContent = `Cut blocked on ${blocked}. Rotate to line up a gap.`;
    }
  }

  function resetSimulator() {
    resultVersions.simulator += 1;
    const turns = cases[caseControl.value][1];
    layers = turns.reduce((state, [a, b]) => sliceLayers(rotateLayer(state[0], a), rotateLayer(state[1], b)), cubeShape);
    simSetup.textContent = notation(turns);
    solution.textContent = inverseNotation(turns);
    inputs = 0;
    simStart = null;
    simTime = 0;
    simDone = false;
    simClock.textContent = '0.00';
    simResult.textContent = '';
    root.querySelector('[data-retry-sim]').hidden = true;
    drawSimulator();
  }

  function inputSimulator(button) {
    if (simDone || button.disabled) return;
    if (simStart === null) {
      simStart = performance.now();
      checkFrame();
    }
    if (button === slice) {
      layers = sliceLayers(...layers);
    } else {
      const index = Number(button.dataset.layer);
      layers[index] = rotateLayer(layers[index], Number(button.dataset.turn));
    }
    inputs += 1;
    if (layers.every(isSquare)) {
      simDone = true;
      simTime = performance.now() - simStart;
      simStart = null;
      simClock.textContent = formatTime(simTime);
      record('square-1', 'simulator', simTime, inputs);
    }
    drawSimulator();
  }

  function drawPhysical() {
    const puzzle = puzzleControl.value;
    physicalGuide.textContent = puzzles[puzzle][1];
    physicalSetup.textContent = puzzle === 'square-1' ? notation(Object.values(cases)[setupIndex % 3][1]) : physicalSetups[setupIndex];
    const running = physicalStart !== null;
    for (const control of [puzzleControl, physicalNew]) control.disabled = running;
    physicalCancel.disabled = !running;
    physicalToggle.textContent = running ? 'Stop and save' : 'Start timer';
    physicalClock.textContent = formatTime(physicalTime);
  }

  root.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button === slice || button.hasAttribute('data-turn')) {
      inputSimulator(button);
    } else if (button === restore) {
      resetSimulator();
    } else if (button === physicalNew) {
      setupIndex = (setupIndex + 1) % (puzzleControl.value === 'square-1' ? 3 : physicalSetups.length);
      drawPhysical();
    } else if (button === physicalToggle) {
      if (physicalStart === null) {
        resultVersions.physical += 1;
        physicalStart = performance.now();
        physicalTime = 0;
        root.querySelector('[data-physical-result]').textContent = '';
        root.querySelector('[data-retry-physical]').hidden = true;
      } else {
        physicalTime = performance.now() - physicalStart;
        physicalStart = null;
        record(puzzleControl.value, 'physical', physicalTime, null);
      }
      drawPhysical();
      checkFrame();
    } else if (button === physicalCancel) {
      physicalStart = null;
      physicalTime = 0;
      drawPhysical();
    }
  }, { signal });

  caseControl.addEventListener('change', resetSimulator, { signal });
  puzzleControl.addEventListener('change', () => {
    setupIndex = 0;
    drawPhysical();
  }, { signal });
  signal.addEventListener('abort', () => {
    if (frame !== null) cancelAnimationFrame(frame);
  }, { once: true });
  resetSimulator();
  drawPhysical();
}

export function mountDesign(container, { toast = () => {}, activity, view } = {}) {
  const cleanup = new AbortController();
  container.innerHTML = `
    <div class="design-page shell">
      <header class="design-intro">
        <h1>Puzzle &amp; Design</h1>
        <p>Explore puzzles that change shape and design mosaics you can build with real cubes.</p>
        <nav class="design-sections" aria-label="Puzzle &amp; Design sections">
          <a class="design-control" href="#design/shapeshifter">Shapeshifter</a>
          <a class="design-control" href="#design/cube-art">Cube Art</a>
        </nav>
      </header>

      <section class="shape-vertical" aria-labelledby="shape-title" data-shape>
        <header class="design-card-heading">
          <h2 id="shape-title" tabindex="-1">Shapeshifter</h2>
          <p>Practice the Square-1 slice on screen or time a shape restoration with a physical puzzle.</p>
        </header>
        <div class="shape-workbenches">
          <section class="shape-sim" aria-labelledby="shape-sim-title">
            <div class="shape-sim-header">
              <div>
                <h3 id="shape-sim-title">Square-1 shape trainer</h3>
                <p>Alternate corners and edges on both layers to make two squares.</p>
              </div>
              <label class="design-field">Drill
                <select data-case>${Object.entries(cases).map(([key, [label]]) => `<option value="${key}">${label}</option>`).join('')}</select>
              </label>
            </div>
            <div class="shape-layers">
              <figure>
                <figcaption>Top</figcaption>
                <canvas role="img" width="240" height="240" data-top-layer></canvas>
                <div class="shape-turns" role="group" aria-label="Turn top layer">
                  <button class="design-control" data-layer="0" data-turn="-1" type="button" aria-label="Turn top 30 degrees counterclockwise">−30°</button>
                  <button class="design-control" data-layer="0" data-turn="1" type="button" aria-label="Turn top 30 degrees clockwise">+30°</button>
                </div>
              </figure>
              <figure>
                <figcaption>Bottom</figcaption>
                <canvas role="img" width="240" height="240" data-bottom-layer></canvas>
                <div class="shape-turns" role="group" aria-label="Turn bottom layer">
                  <button class="design-control" data-layer="1" data-turn="-1" type="button" aria-label="Turn bottom 30 degrees counterclockwise">−30°</button>
                  <button class="design-control" data-layer="1" data-turn="1" type="button" aria-label="Turn bottom 30 degrees clockwise">+30°</button>
                </div>
              </figure>
            </div>
            <p class="shape-cut-status" role="status" data-shape-message></p>
            <div class="shape-actions">
              <button class="design-control design-primary" type="button" data-slice>Slice right halves</button>
              <button class="design-control" type="button" data-restore>Reset drill</button>
              <div class="shape-sim-score"><span data-sim-clock>0.00</span><small data-move-count></small></div>
            </div>
            <details class="shape-clue">
              <summary>Setup and solution</summary>
              <p>Start from a solved Square-1. The two numbers are clockwise 30° steps for the top and bottom layers. A slash flips the right half.</p>
              <dl><div><dt>Setup</dt><dd><code data-sim-setup></code></dd></div><div><dt>Solution from setup</dt><dd><code data-solution></code></dd></div></dl>
              <a href="https://www.worldcubeassociation.org/regulations/#12c" target="_blank" rel="noopener noreferrer">WCA notation</a>
            </details>
            <p class="design-feedback" role="status" data-sim-result></p>
            <button class="design-control" type="button" data-retry-sim hidden>Retry saving</button>
          </section>
          <section class="shape-physical" aria-labelledby="shape-physical-title">
            <h3 id="shape-physical-title">Physical puzzle timer</h3>
            <label class="design-field">Puzzle
              <select data-puzzle>${Object.entries(puzzles).map(([key, [name]]) => `<option value="${key}">${name}</option>`).join('')}</select>
            </label>
            <p class="shape-guide" data-physical-guide></p>
            <div class="shape-setup"><span>Warm-up setup</span><code data-physical-setup></code></div>
            <p>Scramble a solved puzzle with the setup, or use your own. Stop when the cube shape is restored.</p>
            <div class="shape-physical-clock" data-physical-clock aria-label="Elapsed time">0.00</div>
            <div class="shape-actions">
              <button class="design-control design-primary" type="button" data-physical-toggle>Start timer</button>
              <button class="design-control" type="button" data-physical-new>New setup</button>
              <button class="design-control" type="button" data-physical-cancel disabled>Cancel</button>
            </div>
            <p class="design-feedback" role="status" data-physical-result></p>
            <button class="design-control" type="button" data-retry-physical hidden>Retry saving</button>
          </section>
        </div>
        <div class="design-saved">
          <div><h3>Saved attempts</h3><p data-shape-scope>Loading attempts…</p></div>
          <ul class="shape-log" data-shape-log hidden></ul>
        </div>
      </section>

      <section class="art-vertical" aria-labelledby="art-title" data-art>
        <header class="design-card-heading">
          <h2 id="art-title" tabindex="-1">Cube Art</h2>
          <p>Design a mosaic with 3×3 cube faces. Use the grid and sticker counts to plan a physical build.</p>
        </header>
        <div class="design-art-workbench">
          <div class="design-art-stage">
            <div class="design-art-meta"><strong>Build plan</strong><span data-quantity></span></div>
            <div class="design-color-heading"><span id="design-color-label">Paint color</span><strong data-color-name></strong></div>
            <div class="design-palette" role="group" aria-labelledby="design-color-label">
              ${Object.entries(colors).map(([key, { name, hex }]) => `<button type="button" data-color="${key}" style="--sticker-color:${hex}" aria-label="${name}" title="${name}"></button>`).join('')}
            </div>
            <div class="design-mosaic" role="group" aria-label="Mosaic canvas. Use the arrow keys to move between stickers." data-mosaic></div>
          </div>
          <div class="design-studio-controls">
            <div class="design-art-options">
              <label class="design-field">Mosaic size
                <select data-size>${[1,2,3,4].map((size) => `<option value="${size}">${size} × ${size} cubes</option>`).join('')}</select>
              </label>
              <label class="design-field">Sample design
                <select data-preset>
                  <option value="">Custom</option><option value="monsoon">Monsoon</option><option value="sunset">Sunset</option><option value="diamond">Diamond</option><option value="blank">Blank canvas</option>
                </select>
              </label>
            </div>
            <div class="design-inventory"><h3>Sticker counts</h3><dl data-inventory></dl></div>
            <label class="design-field">Design name <input data-title maxlength="90" placeholder="Name your design"></label>
            <div class="shape-actions">
              <button class="design-control design-primary" type="button" data-save-art>Save design</button>
              <button class="design-control" type="button" data-undo disabled>Undo</button>
              <button class="design-control" type="button" data-share>Copy link</button>
              <button class="design-control" type="button" data-download>Download PNG</button>
            </div>
            <input class="design-share-link" type="url" readonly data-share-link aria-label="Mosaic link" hidden>
            <p class="design-feedback" role="status" data-art-message></p>
          </div>
        </div>
        <div class="design-saved">
          <div><h3>Saved designs</h3><p data-art-scope>Loading designs…</p></div>
          <ul class="design-library" data-art-list hidden></ul>
        </div>
      </section>
    </div>`;
  mountShapeshifter(container.querySelector('[data-shape]'), activity, cleanup.signal);
  mountArt(container.querySelector('[data-art]'), activity, toast, cleanup.signal);
  const target = view === 'shapeshifter' ? '#shape-title' : view === 'cube-art' || fromHash() ? '#art-title' : null;
  if (target) {
    const frame = requestAnimationFrame(() => {
      const heading = container.querySelector(target);
      heading.scrollIntoView({ block: 'start' });
      heading.focus({ preventScroll: true });
    });
    cleanup.signal.addEventListener('abort', () => cancelAnimationFrame(frame), { once: true });
  }
  return () => cleanup.abort();
}
