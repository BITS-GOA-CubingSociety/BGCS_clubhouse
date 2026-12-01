const colors = {
  graphite: ['#203329', '#17251e', '#121e19', '#4e6556'],
  moss: ['#314a38', '#213628', '#1a2b22', '#61795d'],
  lime: ['#b4c85f', '#607139', '#43552d', '#dae88e'],
  azure: ['#516a90', '#314762', '#263850', '#7792ad'],
  rust: ['#a16b4f', '#684633', '#53372c', '#c78c67'],
};

const accents = new Map([
  ['-1,-3', 'lime'],
  ['0,-4', 'lime'],
  ['5,-4', 'azure'],
  ['4,4', 'rust'],
]);

const clamp = value => Math.max(0, Math.min(1, value));

function noise(x, y, salt) {
  const seed = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453123;
  return seed - Math.floor(seed);
}

function makeField() {
  const field = [];
  for (let x = -12; x <= 14; x++) {
    const center = x * .12 + Math.sin(x * .47) * 1.05;
    for (let y = -5; y <= 7; y++) {
      const accent = accents.get(`${x},${y}`);
      const spread = Math.abs(y - center);
      const edge = 2.25 + noise(x, y, 3) * 1.9;
      if (!accent && (spread > edge || noise(x, y, 9) < .125)) continue;

      const pigment = noise(x, y, 2);
      const palette = accent ?? (pigment > .72 ? 'moss' : 'graphite');
      field.push({
        x,
        y,
        colors: colors[palette],
        accent: Boolean(accent),
        phase: x * .63 + y * .44 + noise(x, y, 6) * .85,
        size: .4 - noise(x, y, 8) * .047,
        level: .08 + noise(x, y, 4) * .23 + Math.max(0, .13 - spread * .055),
      });
    }
  }
  return field.sort((first, second) => (first.y * .49 - first.x * .36) - (second.y * .49 - second.x * .36));
}

const cubes = makeField();
const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

function facePath(context, points, round) {
  context.beginPath();
  for (let index = 0; index < points.length; index++) {
    const current = points[index];
    const previous = points[(index + points.length - 1) % points.length];
    const next = points[(index + 1) % points.length];
    const x = current[0] + (previous[0] - current[0]) * round;
    const y = current[1] + (previous[1] - current[1]) * round;
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
    context.quadraticCurveTo(current[0], current[1], current[0] + (next[0] - current[0]) * round, current[1] + (next[1] - current[1]) * round);
  }
  context.closePath();
}

function drawCubie(context, cell, x, y, scale, time, alpha) {
  const cycle = (time * .00125 - cell.phase + 60) % 8.4;
  const wave = cycle < 0 || cycle > 2.1 ? 0 : Math.sin(cycle / 2.1 * Math.PI) ** 2;
  const angle = (cell.accent ? .62 : .24) * wave;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const raised = cell.level + wave * (cell.accent ? .26 : .18);
  const thickness = .13 + cell.level * .46;
  const top = [];
  const base = [];

  for (const [horizontal, vertical] of corners) {
    const u = horizontal * cell.size;
    const v = vertical * cell.size;
    const topV = v * cosine;
    const topZ = raised + v * sine;
    const baseV = topV + thickness * sine;
    const baseZ = topZ - thickness * cosine;
    top.push([x + (u * .86 + topV * .63) * scale, y + (-u * .36 + topV * .49 - topZ) * scale]);
    base.push([x + (u * .86 + baseV * .63) * scale, y + (-u * .36 + baseV * .49 - baseZ) * scale]);
  }

  context.globalAlpha = alpha;
  context.fillStyle = cell.colors[1];
  facePath(context, [top[3], top[0], base[0], base[3]], .09);
  context.fill();
  context.fillStyle = cell.colors[2];
  facePath(context, [top[2], top[3], base[3], base[2]], .09);
  context.fill();
  context.fillStyle = cell.colors[0];
  facePath(context, top, .125);
  context.fill();
  context.globalAlpha = alpha * (cell.accent ? .74 + wave * .21 : .37 + wave * .2);
  context.strokeStyle = cell.colors[3];
  context.stroke();
}

export function mountEntryCube(container) {
  if (!container) return () => {};
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return () => {};
  canvas.className = 'entry-field-canvas';
  container.append(canvas);

  const region = container.parentElement;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let width = 0;
  let height = 0;
  let resolution = 1;
  let onscreen = true;
  let frame;
  let previous;
  let elapsed = 960;
  let driftX = 0;
  let driftY = 0;
  let targetX = 0;
  let targetY = 0;

  function draw(time) {
    if (!width || !height) return;
    const scale = Math.max(30, Math.min(79, width / 15.5));
    const anchorX = width * .63 + driftX;
    const anchorY = height * (width <= 720 ? .4 : .64) + driftY;
    context.setTransform(resolution, 0, 0, resolution, 0, 0);
    context.clearRect(0, 0, width, height);
    context.lineWidth = .85;
    for (const cell of cubes) {
      const x = anchorX + (cell.x * .86 + cell.y * .63) * scale;
      const y = anchorY + (-cell.x * .36 + cell.y * .49) * scale;
      if (x < -scale || x > width + scale || y < -scale || y > height + scale) continue;
      const prominence = .32 + .68 * clamp((x / width - .18) / .49);
      drawCubie(context, cell, x, y, scale, time, prominence * (cell.accent ? .8 : .91));
    }
    context.globalAlpha = 1;
  }

  function animate(timestamp) {
    frame = undefined;
    if (previous === undefined || timestamp - previous >= 31) {
      elapsed += previous === undefined ? 0 : Math.min(65, timestamp - previous);
      previous = timestamp;
      driftX += (targetX - driftX) * .12;
      driftY += (targetY - driftY) * .12;
      draw(elapsed);
    }
    frame = window.requestAnimationFrame(animate);
  }

  function refreshAnimation() {
    const visible = onscreen && !document.hidden && width && height;
    if (visible && !reduced.matches) {
      if (frame === undefined) frame = window.requestAnimationFrame(animate);
      return;
    }
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    frame = undefined;
    previous = undefined;
    if (visible) {
      driftX = 0;
      driftY = 0;
      targetX = 0;
      targetY = 0;
      draw(960);
    }
  }

  function resize() {
    width = container.clientWidth;
    height = container.clientHeight;
    resolution = Math.min(1.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * resolution);
    canvas.height = Math.round(height * resolution);
    refreshAnimation();
  }

  function point(event) {
    if (event.pointerType === 'touch' || reduced.matches || !width || !height) return;
    const bounds = container.getBoundingClientRect();
    targetX = (clamp((event.clientX - bounds.left) / width) - .5) * 16;
    targetY = (clamp((event.clientY - bounds.top) / height) - .5) * 11;
  }

  function recenter() {
    targetX = 0;
    targetY = 0;
  }

  const visibility = new IntersectionObserver(([entry]) => {
    onscreen = entry.isIntersecting;
    refreshAnimation();
  });
  const size = new ResizeObserver(resize);
  visibility.observe(container);
  size.observe(container);
  document.addEventListener('visibilitychange', refreshAnimation);
  reduced.addEventListener('change', refreshAnimation);
  region.addEventListener('pointermove', point, { passive: true });
  region.addEventListener('pointerleave', recenter);
  resize();

  return () => {
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    visibility.disconnect();
    size.disconnect();
    document.removeEventListener('visibilitychange', refreshAnimation);
    reduced.removeEventListener('change', refreshAnimation);
    region.removeEventListener('pointermove', point);
    region.removeEventListener('pointerleave', recenter);
    canvas.remove();
  };
}
