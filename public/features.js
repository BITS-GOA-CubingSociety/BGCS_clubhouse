const eventNames = {
  workshop: 'Workshop',
  competition: 'Competition',
  meetup: 'Meetup',
};

const puzzles = ['3x3', '2x2', '4x4', 'Pyraminx', '3x3 OH'];
const methodGroups = ['PLL', 'OLL', 'F2L', 'Beginner', 'Other'];

const headings = {
  events: {
    tag: 'THE CALENDAR',
    title: 'Meet at the table.',
    description: 'Find the next workshop, campus meetup or open competition. Bring a cube, or borrow one and learn your first turns.',
    motif: 'calendar',
  },
  rankings: {
    tag: 'THE LADDER',
    title: 'Every match counts.',
    description: 'Challenge another cuber, confirm the result together and climb the BGCS Elo ladder.',
    motif: 'podium',
  },
  records: {
    tag: 'THE RECORD BOOK',
    title: 'Fastest on the clock.',
    description: 'Find the best single solves by puzzle, watch the footage and add a personal best of your own.',
    motif: 'clock',
  },
  algorithms: {
    tag: 'THE ALG EXCHANGE',
    title: 'Pass on the good algs.',
    description: 'Browse move sequences, take them to your cube and share the cases or finger tricks you keep coming back to.',
    motif: 'grid',
  },
};

const glyphs = {
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  pin: '<path d="M17 10c0 4-5 8-5 8s-5-4-5-8a5 5 0 0 1 10 0Z"/><circle cx="12" cy="10" r="1.5"/>',
  users: '<circle cx="9" cy="9" r="3"/><path d="M3 19v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m2-6a4 4 0 0 1 4 4v2m-4-13a3 3 0 0 1 0 6"/>',
  time: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  play: '<path d="m10 7 7 5-7 5Z"/>',
  copy: '<rect x="8" y="8" width="11" height="11" rx="1.5"/><path d="M16 5H6a1 1 0 0 0-1 1v10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  puzzle: '<path d="m12 4 7 4v8l-7 4-7-4V8zm0 8 7-4m-7 4L5 8m7 4v8"/>',
};

function icon(name, size = 20) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${glyphs[name]}</svg>`;
}

function esc(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
}

function safeLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function dateLabel(value, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...options }).format(date);
}

function puzzleName(value) {
  return String(value ?? '').replace(/(\d)x(\d)/g, '$1×$2');
}

function initials(name) {
  return String(name ?? '').trim().split(/\s+/).slice(0, 2).map(word => [...word][0] || '').join('').toUpperCase() || '?';
}

function duration(value) {
  const seconds = Number(value);
  if (!Number.isFinite(seconds)) return '—';
  const precision = Math.round(seconds * 1000) % 10 === 0 ? 2 : 3;
  if (seconds < 60) return seconds.toFixed(precision);
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(precision).padStart(3 + precision, '0')}`;
}

function segmented(label, values, active) {
  return `<div class="ft-segmented" role="group" aria-label="${esc(label)}">${values.map(([value, title]) =>
    `<button type="button" data-choice="${esc(value)}" aria-pressed="${value === active}">${esc(title)}</button>`).join('')}</div>`;
}

function bindSegmented(group, change) {
  group.addEventListener('click', event => {
    const target = event.target.closest('[data-choice]');
    if (!target || target.getAttribute('aria-pressed') === 'true') return;
    group.querySelector('[aria-pressed="true"]').setAttribute('aria-pressed', 'false');
    target.setAttribute('aria-pressed', 'true');
    change(target.dataset.choice);
  });
}

function select(name, values, attrs = '') {
  return `<span class="ft-select"><select name="${name}" ${attrs}>${values.map(([value, label]) =>
    `<option value="${esc(value)}">${esc(label)}</option>`).join('')}</select>${icon('chevron', 15)}</span>`;
}

function puzzleSelect(category) {
  const ordered = [category, ...puzzles.filter(item => item !== category)];
  return select('category', ordered.map(item => [item, puzzleName(item)]), 'required');
}

function empty(title, description, motif = 'puzzle', controls = '') {
  return `<div class="ft-empty"><span>${icon(motif, 27)}</span><h2>${esc(title)}</h2><p>${esc(description)}</p>${controls}</div>`;
}

function action(label, code, glyph = 'plus', style = '') {
  return `<button class="ft-button ${style}" type="button" data-action="${code}">${glyph ? icon(glyph, 19) : ''}${esc(label)}</button>`;
}

function showError(target, error, retry) {
  target.innerHTML = `<div class="ft-empty" role="alert"><span>${icon('puzzle', 26)}</span><h2>Couldn't load this section</h2><p>${esc(error?.message || 'Check your connection and try again.')}</p>${action('Try again', 'retry', '')}</div>`;
  target.querySelector('[data-action="retry"]').addEventListener('click', retry);
}

function motif(mark) {
  const contents = {
    calendar: '<div class="ft-art-calendar"><i></i><i></i><b></b><b></b><b></b><b></b><b></b><b></b></div>',
    podium: '<div class="ft-art-podium"><i></i><i></i><i></i></div>',
    clock: '<div class="ft-art-clock"><i></i><i></i><i></i></div>',
    grid: '<div class="ft-art-grid"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>',
  };
  return `<div class="ft-art ft-art--${mark}" aria-hidden="true">${contents[mark]}</div>`;
}

function modal(root, { title, description = '', fields, button, submit }) {
  if (root.querySelector('.ft-dialog[open]')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'ft-dialog';
  dialog.setAttribute('aria-labelledby', 'ft-dialog-title');
  dialog.innerHTML = `<form>
    <button class="ft-close" type="button" aria-label="Close dialog">${icon('close')}</button>
    <h2 id="ft-dialog-title">${esc(title)}</h2>
    ${description ? `<p>${esc(description)}</p>` : ''}
    <div class="ft-fields">${fields}</div>
    <div class="ft-form-error" role="alert"></div>
    <div class="ft-dialog-actions"><button class="ft-button ft-button--subtle" type="button" data-action="cancel">Cancel</button><button class="ft-button" type="submit">${esc(button)}</button></div>
  </form>`;
  root.append(dialog);
  const close = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.querySelector('.ft-close').addEventListener('click', close);
  dialog.querySelector('[data-action="cancel"]').addEventListener('click', close);
  dialog.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = form.querySelector('[type="submit"]');
    const errorTarget = form.querySelector('.ft-form-error');
    errorTarget.textContent = '';
    submitButton.disabled = true;
    submitButton.textContent = 'Saving…';
    try {
      await submit(Object.fromEntries(new FormData(form)));
      dialog.close();
    } catch (error) {
      errorTarget.textContent = error?.message || 'Could not save. Please try again.';
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = button;
    }
  });
  dialog.showModal();
}

function field(label, name, type, attributes = '') {
  return `<label>${label}<input name="${name}" type="${type}" ${attributes}></label>`;
}

function textArea(label, name, placeholder, maxLength, required = false) {
  return `<label>${label}<textarea name="${name}" rows="3" maxlength="${maxLength}" ${required ? 'required' : ''} placeholder="${esc(placeholder)}"></textarea></label>`;
}

function exampleBadge() {
  return '<span class="ft-badge ft-badge--example">Example</span>';
}

function bindActions(target, actions) {
  target.addEventListener('click', async event => {
    const button = event.target.closest('button[data-action]');
    if (!button || !target.contains(button)) return;
    const callback = actions[button.dataset.action];
    if (callback) await callback(button);
  });
}

function notify(context, message) {
  context.toast?.(message);
}

function formatAudience(audience) {
  return audience === 'campus' ? 'BITS Goa campus' : 'Open to all';
}

function eventCard(event, requiresSignIn) {
  const kind = eventNames[event.kind] || 'Event';
  const capacity = Number(event.capacity) > 0 ? Number(event.capacity) : 0;
  const going = Number(event.going) || 0;
  const full = capacity > 0 && going >= capacity;
  const ended = new Date(event.startsAt).getTime() < Date.now();
  const cta = event.rsvped ? 'Cancel RSVP' : full ? 'Event full' : 'RSVP';
  let ctaMarkup = `<button type="button" data-action="rsvp" data-id="${esc(event.id)}" class="ft-button ${event.rsvped ? 'ft-button--subtle' : ''}" ${full && !event.rsvped ? 'disabled' : ''}>${cta}</button>`;
  if (ended) ctaMarkup = '<span class="ft-badge">Event ended</span>';
  else if (requiresSignIn && !full) ctaMarkup = signIn('Sign in to RSVP');
  return `<article class="ft-event">
    <time class="ft-date" datetime="${esc(event.startsAt)}" aria-label="${esc(dateLabel(event.startsAt))}">
      <span>${esc(dateLabel(event.startsAt, { month: 'short' }))}</span>
      <strong>${esc(dateLabel(event.startsAt, { day: '2-digit' }))}</strong>
      <span>${esc(dateLabel(event.startsAt, { weekday: 'short' }))}</span>
    </time>
    <div class="ft-event-content">
      <div class="ft-badges">
        <span class="ft-badge ft-badge--${esc(event.kind)}">${esc(kind)}</span>
        <span class="ft-badge">${esc(formatAudience(event.audience))}</span>
        ${event.example ? exampleBadge() : ''}
      </div>
      <h2>${esc(event.title)}</h2>
      <p>${esc(event.description)}</p>
      <div class="ft-event-meta">
        <span>${icon('pin', 17)}${esc(event.location)}</span>
        <span>${icon('time', 17)}${esc(dateLabel(event.startsAt, { hour: 'numeric', minute: '2-digit' }))} IST</span>
        <span>${icon('users', 17)}${going}${capacity ? ` / ${capacity}` : ''} going</span>
      </div>
    </div>
    <div class="ft-event-action">
      ${event.rsvped ? `<span class="ft-rsvp-state">${icon('check', 16)} ${ended ? 'You RSVPed' : 'You’re going'}</span>` : ''}
      ${ctaMarkup}
    </div>
  </article>`;
}

function renderEvents(root, main, context) {
  let data = { events: [] };
  let audience = 'all';
  let kind = 'all';
  let timing = 'upcoming';

  main.innerHTML = `<div class="ft-toolbar">
    ${segmented('Event audience', [['all', 'All events'], ['campus', 'Campus'], ['open', 'Open to all']], audience)}
    <div class="ft-toolbar-actions">
      ${select('kind', [['all', 'All event types'], ...Object.entries(eventNames)], 'aria-label="Event type"')}
      <div class="ft-event-create"></div>
    </div>
  </div>
  <div class="ft-list-heading"><h2>Events</h2>${select('timing', [['upcoming', 'Upcoming'], ['past', 'Past events']], 'aria-label="Event timing"')}</div>
  <div class="ft-event-list" aria-live="polite"></div>`;

  const list = main.querySelector('.ft-event-list');
  const heading = main.querySelector('.ft-list-heading h2');
  const create = main.querySelector('.ft-event-create');

  function draw() {
    heading.textContent = timing === 'past' ? 'Past events' : 'Coming up';
    if (audience === 'campus' && data.requiresSignIn) {
      list.innerHTML = empty('Campus events', 'Use your BITS Goa Google account to see the campus calendar.', 'time', signIn('Sign in with Google'));
      return;
    }
    const events = data.events.filter(item => {
      const past = new Date(item.startsAt).getTime() < Date.now();
      return (audience === 'all' || item.audience === audience)
        && (kind === 'all' || item.kind === kind)
        && past === (timing === 'past');
    }).sort((a, b) => (Date.parse(a.startsAt) - Date.parse(b.startsAt)) * (timing === 'past' ? -1 : 1));
    list.innerHTML = events.length ? events.map(item => eventCard(item, data.requiresSignIn)).join('') :
      empty('No events in this view', 'Change the audience or event type to see more dates.', 'time');
  }

  async function load() {
    list.innerHTML = '<p class="ft-status" role="status">Loading the calendar…</p>';
    try {
      data = await context.api('/api/events');
      create.innerHTML = data.canManageEvents ? action('Create event', 'create') : '';
      draw();
    } catch (error) {
      showError(list, error, load);
    }
  }

  bindSegmented(main.querySelector('.ft-segmented'), value => { audience = value; draw(); });
  main.querySelector('[name="kind"]').addEventListener('change', event => { kind = event.target.value; draw(); });
  main.querySelector('[name="timing"]').addEventListener('change', event => { timing = event.target.value; draw(); });
  bindActions(create, {
    create: () => modal(root, {
      title: 'Create an event',
      description: 'Times use India Standard Time. Choose who the event is for.',
      fields: `${field('Event name', 'title', 'text', 'required maxlength="90"')}
        <div class="ft-field-pair"><label>Type${select('kind', Object.entries(eventNames))}</label><label>Audience${select('audience', [['campus', 'BITS Goa campus'], ['open', 'Open to all']])}</label></div>
        <div class="ft-field-pair">${field('Start date and time', 'startsAt', 'datetime-local', 'required')}${field('Capacity', 'capacity', 'number', 'min="1" max="10000" placeholder="Optional"')}</div>
        ${field('Location', 'location', 'text', 'required maxlength="120"')}
        ${textArea('Details', 'description', 'What should participants know?', 1200, true)}`,
      button: 'Create event',
      submit: async values => {
        const { capacity, startsAt, ...details } = values;
        await context.api('/api/events', {
          method: 'POST',
          body: { ...details, startsAt: new Date(`${startsAt}+05:30`).toISOString(), capacity: capacity ? Number(capacity) : null },
        });
        notify(context, 'Event created');
        await load();
      },
    }),
  });

  bindActions(list, {
    rsvp: async button => {
      const event = data.events.find(item => String(item.id) === button.dataset.id);
      if (!event) return;
      const path = `/api/events/${encodeURIComponent(event.id)}/rsvp`;
      if (event.rsvped) {
        button.disabled = true;
        try {
          await context.api(path, { method: 'DELETE' });
          notify(context, 'RSVP cancelled');
          await load();
        } catch (error) {
          notify(context, error.message);
          button.disabled = false;
        }
        return;
      }
      const name = data.viewer?.name || '';
      modal(root, {
        title: `RSVP for ${event.title}`,
        description: `${formatAudience(event.audience)} · ${dateLabel(event.startsAt)} · ${event.location}`,
        fields: field('Your name', 'name', 'text', `required maxlength="44" autocomplete="name" value="${esc(name)}"`),
        button: 'Confirm RSVP',
        submit: async values => {
          await context.api(path, { method: 'POST', body: values });
          notify(context, 'You’re on the list');
          await load();
        },
      });
    },
  });
  return load();
}

function displayDelta(value) {
  const delta = Number(value) || 0;
  const sign = delta > 0 ? '+' : delta < 0 ? '−' : '';
  return `${sign}${Math.abs(delta)}`;
}

function rankTable(players, viewer) {
  return `<div class="ft-table-scroll">
    <table class="ft-table">
      <thead><tr><th scope="col">Rank</th><th scope="col">Cuber</th><th scope="col">Matches</th><th scope="col">Win rate</th><th scope="col">Elo</th></tr></thead>
      <tbody>${players.map((player, index) => {
        const wins = Number(player.wins) || 0;
        const matches = Number(player.matches) || 0;
        const isViewer = player.id === viewer?.id;
        const delta = Number(player.delta) || 0;
        return `<tr class="${isViewer ? 'ft-your-row' : ''}">
          <td><span class="ft-position ${index < 3 ? 'ft-position--podium' : ''}">${String(index + 1).padStart(2, '0')}</span></td>
          <th scope="row"><div class="ft-cuber">
            <span class="ft-avatar ft-avatar--${index % 4}" aria-hidden="true">${esc(initials(player.name))}</span>
            <span>${esc(player.name)} ${isViewer ? '<small>You</small>' : ''}${player.example ? '<small>Practice</small>' : ''}</span>
          </div></th>
          <td>${matches}</td><td>${matches ? `${Math.round(wins / matches * 100)}%` : '—'}</td>
          <td><div class="ft-rating"><strong>${esc(player.rating)}</strong>${delta ? `<small class="${delta > 0 ? 'ft-up' : 'ft-down'}">${displayDelta(delta)}</small>` : ''}</div></td>
        </tr>`;
      }).join('')}</tbody>
    </table>
  </div>`;
}

function matchRow(match, pending = false) {
  return `<li class="ft-match-row">
    <div class="ft-match-cubers"><span><strong>${esc(match.winner)}</strong> beat ${esc(match.loser)}</span><small>${esc(dateLabel(match.date))}</small></div>
    ${pending ? `<div class="ft-match-actions">${match.canConfirm ?
      `<button type="button" class="ft-button ft-button--compact" data-action="confirm" data-id="${esc(match.id)}">Confirm</button>`
      : '<span class="ft-badge">Awaiting opponent</span>'}
      <button type="button" class="ft-button ft-button--compact ft-button--subtle" data-action="withdraw" data-id="${esc(match.id)}">${match.canConfirm ? 'Decline' : 'Withdraw'}</button>
      </div>` :
      `<span class="ft-match-delta">${displayDelta(match.delta)} Elo</span>`}
  </li>`;
}

function signIn(label = 'Sign in to participate') {
  const route = window.location.pathname + window.location.search + window.location.hash;
  return `<a class="ft-button" href="/auth/google?return_to=${encodeURIComponent(route)}" target="_top">${esc(label)}</a>`;
}

function renderRankings(root, main, context) {
  let category = puzzles[0];
  let ladder = 'official';
  let firstLoad = true;
  let data = { players: [], practicePlayers: [], matches: [], pending: [] };
  let request = 0;
  const ladderTabs = [['official', 'Club ladder'], ['practice', 'Practice ladder']];

  main.innerHTML = `<div class="ft-toolbar">
    ${segmented('Ranking ladder', ladderTabs, ladder)}
    ${select('puzzle', puzzles.map(item => [item, puzzleName(item)]), 'aria-label="Puzzle category"')}
  </div>
  <div class="ft-rank-layout">
    <section class="ft-rank-main" aria-label="Leaderboard" aria-live="polite"></section>
    <aside class="ft-rank-aside" aria-label="Match activity"></aside>
  </div>`;

  const table = main.querySelector('.ft-rank-main');
  const sidebar = main.querySelector('.ft-rank-aside');
  const tabs = main.querySelector('.ft-segmented');

  function draw() {
    const practice = ladder === 'practice';
    const players = practice ? data.practicePlayers : data.players;
    const matches = data.matches.filter(match => Boolean(match.example) === practice);
    const pending = practice ? [] : data.pending;
    const opponents = players.filter(player => player.id !== data.viewer?.id && (!practice || player.example));
    table.innerHTML = `<div class="ft-list-heading ft-list-heading--flush">
      <div><h2>${practice ? 'Practice ratings' : 'Club leaderboard'}</h2><p>${practice ? 'Play against example opponents to try the rating system.' : 'Results count when the opponent confirms them.'}</p></div>
      <span class="ft-badge">${esc(puzzleName(category))}</span>
    </div>${players.length ? rankTable(players, data.viewer) :
      empty('The ladder starts here', 'Set up your cuber profile to enter the ladder at 1200 Elo.')}`;

    const title = practice ? 'Try a match' : 'Log a result';
    const purpose = practice ? 'Try a win or loss against an example opponent and see how your rating moves.' :
      'Compete against another cuber in person. Either player can submit the result.';
    let cta = signIn();
    if (data.viewer) {
      if (!data.viewer.name) cta = action('Set up your profile', 'profile');
      else if (!opponents.length) cta = '<p class="ft-no-opponents">A second cuber needs to join this ladder before a match can be logged.</p>';
      else cta = action(title, 'match');
    }

    sidebar.innerHTML = `<section class="ft-rank-action">
      <span class="ft-rank-action-icon">${icon('puzzle', 23)}</span>
      <h2>${title}</h2><p>${purpose}</p>${cta}
    </section>
    ${pending.length ? `<section class="ft-match-box"><h2>Pending results</h2><ul>${pending.map(match => matchRow(match, true)).join('')}</ul></section>` : ''}
    <section class="ft-match-box"><h2>Recent matches</h2>
      ${matches.length ? `<ul>${matches.slice(0, 6).map(match => matchRow(match)).join('')}</ul>` : '<p>Confirmed results will appear here.</p>'}
    </section>
    <details class="ft-elo"><summary>How Elo works</summary><p>Everyone starts at 1200. Beating a higher-rated opponent earns more points than beating a lower-rated one. Practice and club ratings are tracked separately.</p></details>`;
  }

  async function load() {
    const active = ++request;
    table.innerHTML = '<p class="ft-status" role="status">Loading ratings…</p>';
    sidebar.innerHTML = '';
    try {
      const loaded = await context.api(`/api/rankings?category=${encodeURIComponent(category)}`);
      if (active !== request) return;
      data = loaded;
      data.players ??= [];
      data.practicePlayers ??= [];
      data.matches ??= [];
      data.pending ??= [];
      if (firstLoad && !data.players.length && data.practicePlayers.length) {
        ladder = 'practice';
        tabs.querySelector('[data-choice="official"]').setAttribute('aria-pressed', 'false');
        tabs.querySelector('[data-choice="practice"]').setAttribute('aria-pressed', 'true');
      }
      firstLoad = false;
      draw();
    } catch (error) {
      if (active === request) showError(table, error, load);
    }
  }

  bindSegmented(tabs, value => { ladder = value; if (!firstLoad) draw(); });
  main.querySelector('[name="puzzle"]').addEventListener('change', event => { category = event.target.value; load(); });
  bindActions(sidebar, {
    profile: () => modal(root, {
      title: 'Set up your cuber profile',
      description: 'Your display name appears on the ladder and next to your match results.',
      fields: field('Display name', 'name', 'text', 'required maxlength="44" autocomplete="nickname"'),
      button: 'Save profile',
      submit: async values => {
        await context.api('/api/profile', { method: 'POST', body: values });
        notify(context, 'Profile saved. You’re on the ladder.');
        await load();
      },
    }),
    match: () => {
      const you = data.viewer;
      const practice = ladder === 'practice';
      const players = practice ? data.practicePlayers : data.players;
      const opponents = players.filter(player => player.id !== you.id && (!practice || player.example));
      const current = category;
      modal(root, {
        title: ladder === 'practice' ? 'Try a practice match' : 'Log a match result',
        description: `${puzzleName(current)} · ${ladder === 'practice' ? 'Practice ladder' : 'Club ladder'}`,
        fields: `<label>Opponent${select('opponent', opponents.map(player => [player.id, player.name]), 'required')}</label>
          <label>Result${select('result', [['won', 'I won'], ['lost', 'My opponent won']], 'required')}</label>`,
        button: 'Submit result',
        submit: async ({ result, opponent }) => {
          const winner = result === 'won' ? you.id : opponent;
          const loser = result === 'won' ? opponent : you.id;
          const { match } = await context.api('/api/matches', {
            method: 'POST', body: { category: current, winner, loser },
          });
          notify(context, match.status === 'pending' ? 'Result sent to your opponent for confirmation' : 'Practice rating updated');
          await load();
        },
      });
    },
    confirm: async button => {
      button.disabled = true;
      try {
        await context.api(`/api/matches/${encodeURIComponent(button.dataset.id)}/confirm`, { method: 'POST' });
        notify(context, 'Match confirmed. Ratings updated.');
        await load();
      } catch (error) {
        notify(context, error.message);
        button.disabled = false;
      }
    },
    withdraw: async button => {
      button.disabled = true;
      try {
        await context.api(`/api/matches/${encodeURIComponent(button.dataset.id)}`, { method: 'DELETE' });
        notify(context, 'Pending result removed');
        await load();
      } catch (error) {
        notify(context, error.message);
        button.disabled = false;
      }
    },
  });
  return load();
}

function recordEvidence(record) {
  const url = safeLink(record.videoUrl);
  if (!url) return '';
  const direct = /\.(mp4|webm|ogv)$/i.test(new URL(url).pathname);
  return direct ?
    `<button class="ft-button ft-button--subtle ft-button--compact" type="button" data-action="play" data-id="${esc(record.id)}">${icon('play', 17)}Watch solve</button>` :
    `<a class="ft-button ft-button--subtle ft-button--compact" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon('play', 17)}Watch solve<span class="ft-sr-only"> in a new tab</span></a>`;
}

function recordCard(record, index) {
  const top = index === 0;
  return `<article class="ft-record ${top ? 'ft-record--top' : ''}">
    <div class="ft-record-rank"><span class="ft-position ${index < 3 ? 'ft-position--podium' : ''}">${String(index + 1).padStart(2, '0')}</span><span>${top ? 'Fastest single' : 'Single solve'}</span></div>
    <div class="ft-record-time"><strong>${duration(record.time)}</strong><span>${Number(record.time) < 60 ? 's' : 'min'}</span></div>
    <div class="ft-cuber"><span class="ft-avatar ft-avatar--${index % 4}" aria-hidden="true">${esc(initials(record.name))}</span><strong>${esc(record.name)}</strong>${record.example ? exampleBadge() : ''}</div>
    ${record.description ? `<p>${esc(record.description)}</p>` : ''}
    <div class="ft-record-footer"><span>${esc(dateLabel(record.date))}</span>${recordEvidence(record)}</div>
  </article>`;
}

function renderRecords(root, main, context) {
  let data = { records: [] };
  const params = new URLSearchParams(window.location.hash.split('?')[1]);
  const sourcePuzzle = params.get('category')?.toLowerCase();
  const sourceTime = Number(params.get('time'));
  let category = puzzles.find(item => item.toLowerCase() === sourcePuzzle) || puzzles[0];
  let pendingTime = sourceTime >= 0.1 && sourceTime <= 7200 ? Math.round(sourceTime * 1000) / 1000 : null;
  let request = 0;
  main.innerHTML = `<div class="ft-toolbar">
    ${segmented('Puzzle category', puzzles.map(item => [item, puzzleName(item)]), category)}
    <div class="ft-record-create"></div>
  </div>
  <div class="ft-list-heading"><h2>Best single solves</h2><p class="ft-record-count"></p></div>
  <div class="ft-record-grid" aria-live="polite"></div>`;

  const list = main.querySelector('.ft-record-grid');
  const count = main.querySelector('.ft-record-count');
  const create = main.querySelector('.ft-record-create');

  function openSubmission(time = '') {
    modal(root, {
      title: 'Submit a solve',
      description: 'Add your single-solve time in seconds. Include a video link if you recorded it.',
      fields: `${field('Cuber name', 'name', 'text', `required maxlength="44" autocomplete="name" value="${esc(data.viewer?.name)}"`)}
        <div class="ft-field-pair"><label>Puzzle${puzzleSelect(category)}</label>${field('Time in seconds', 'time', 'number', `required min="0.1" max="7200" step="0.001" placeholder="12.50" value="${esc(time)}"`)}</div>
        ${field('Video link (optional)', 'videoUrl', 'url', 'maxlength="1500" placeholder="https://…"')}
        ${textArea('Solve notes (optional)', 'description', 'Anything worth remembering?', 400)}`,
      button: 'Save solve',
      submit: async values => {
        await context.api('/api/records', { method: 'POST', body: { ...values, time: Number(values.time) } });
        if (values.category !== category) {
          category = values.category;
          const tabs = main.querySelector('.ft-segmented');
          tabs.querySelector('[aria-pressed="true"]').setAttribute('aria-pressed', 'false');
          Array.from(tabs.querySelectorAll('[data-choice]')).find(button => button.dataset.choice === category)?.setAttribute('aria-pressed', 'true');
        }
        notify(context, 'Solve added to the record book');
        await load();
      },
    });
  }

  async function load() {
    const active = ++request;
    list.innerHTML = '<p class="ft-status" role="status">Loading solves…</p>';
    count.textContent = '';
    try {
      const loaded = await context.api(`/api/records?category=${encodeURIComponent(category)}`);
      if (active !== request) return;
      data = loaded;
      create.innerHTML = data.requiresSignIn ? signIn() : action('Submit a solve', 'create');
      const records = [...data.records].sort((a, b) => Number(a.time) - Number(b.time));
      count.textContent = records.length ? `${records.length} ${records.length === 1 ? 'solve' : 'solves'}` : '';
      list.innerHTML = records.length ? records.map(recordCard).join('') :
        empty('This page is open for a first solve', `Record a ${puzzleName(category)} personal best to start the board.`, 'time');
      if (pendingTime !== null && !data.requiresSignIn && root.isConnected) {
        const timeToSubmit = pendingTime;
        pendingTime = null;
        const route = window.location.pathname + window.location.search + '#records';
        window.history.replaceState(window.history.state, '', route);
        openSubmission(timeToSubmit);
      }
    } catch (error) {
      if (active === request) showError(list, error, load);
    }
  }

  bindSegmented(main.querySelector('.ft-segmented'), value => { category = value; load(); });
  bindActions(create, { create: () => openSubmission() });
  bindActions(list, {
    play: button => {
      const record = data.records.find(item => String(item.id) === button.dataset.id);
      const url = safeLink(record?.videoUrl);
      if (!url) return;
      const dialog = document.createElement('dialog');
      dialog.className = 'ft-dialog ft-video-dialog';
      dialog.setAttribute('aria-labelledby', 'ft-video-title');
      dialog.innerHTML = `<div class="ft-video-header"><h2 id="ft-video-title">${esc(record.name)} · ${duration(record.time)}${Number(record.time) < 60 ? 's' : ''}</h2><button type="button" class="ft-close" aria-label="Close video">${icon('close')}</button></div><video controls autoplay playsinline src="${esc(url)}"></video>`;
      root.append(dialog);
      dialog.addEventListener('close', () => dialog.remove(), { once: true });
      dialog.querySelector('button').addEventListener('click', () => dialog.close());
      dialog.showModal();
    },
  });
  return load();
}

function storedFavorites() {
  try {
    const saved = JSON.parse(localStorage.getItem('bgcs:favorite-algorithms') || '[]');
    return new Set(Array.isArray(saved) ? saved.map(String) : []);
  } catch {
    return new Set();
  }
}

async function copySequence(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const input = document.createElement('textarea');
  input.value = text;
  input.className = 'ft-sr-only';
  document.body.append(input);
  input.select();
  const copied = document.execCommand('copy');
  input.remove();
  if (!copied) throw new Error('Could not copy this sequence.');
}

function algorithmCard(card, saved) {
  return `<article class="ft-algorithm">
    <div class="ft-algorithm-header">
      <div class="ft-badges"><span class="ft-badge ft-badge--alg">${esc(puzzleName(card.category))}</span>${card.example ? exampleBadge() : ''}</div>
      <button class="ft-bookmark" type="button" data-action="favorite" data-id="${esc(card.id)}" aria-label="Save ${esc(card.title)}" aria-pressed="${saved}"><svg aria-hidden="true" width="18" height="20" viewBox="0 0 18 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 2h10v15l-5-4-5 4Z" stroke-linejoin="round"/></svg></button>
    </div>
    <h2>${esc(card.title)}</h2>
    <code>${esc(card.sequence)}</code>
    ${card.description ? `<p>${esc(card.description)}</p>` : ''}
    <div class="ft-algorithm-footer">
      <div class="ft-cuber"><span class="ft-avatar ft-avatar--1" aria-hidden="true">${esc(initials(card.author))}</span><strong>${esc(card.author)}</strong></div>
      <button class="ft-button ft-button--subtle ft-button--compact" type="button" data-action="copy" data-id="${esc(card.id)}">${icon('copy', 17)}Copy moves</button>
    </div>
  </article>`;
}

function renderAlgorithms(root, main, context) {
  let data = { algorithms: [] };
  let phrase = '';
  let category = 'all';
  let view = 'all';
  const favorites = storedFavorites();
  const categories = [...methodGroups, ...puzzles];

  main.innerHTML = `<div class="ft-toolbar ft-algorithm-toolbar">
    <label class="ft-search">${icon('search', 20)}<span class="ft-sr-only">Search algorithms</span><input type="search" placeholder="Search a case, move or cuber" autocomplete="off"></label>
    <div class="ft-toolbar-actions">
      ${select('category', [['all', 'All categories'], ...categories.map(group => [group, puzzleName(group)])], 'aria-label="Algorithm category"')}
      <div class="ft-algorithm-create"></div>
    </div>
  </div>
  <div class="ft-list-heading ft-algorithm-list-heading">${segmented('Algorithm collection', [['all', 'All algorithms'], ['saved', 'Saved']], view)}<p class="ft-algorithm-count"></p></div>
  <div class="ft-algorithm-grid" aria-live="polite"></div>`;

  const list = main.querySelector('.ft-algorithm-grid');
  const count = main.querySelector('.ft-algorithm-count');
  const create = main.querySelector('.ft-algorithm-create');

  function draw() {
    const algorithms = data.algorithms.filter(card => {
      if (view === 'saved' && !favorites.has(String(card.id))) return false;
      if (category !== 'all' && card.category !== category) return false;
      const haystack = [card.title, card.sequence, card.description, card.author, card.category].join(' ').toLowerCase();
      return haystack.includes(phrase);
    });
    count.textContent = algorithms.length ? `${algorithms.length} ${algorithms.length === 1 ? 'algorithm' : 'algorithms'}` : '';
    list.innerHTML = algorithms.length ? algorithms.map(card => algorithmCard(card, favorites.has(String(card.id)))).join('') :
      view === 'saved' && favorites.size === 0 ?
        empty('Your saved algs go here', 'Use the bookmark on any algorithm to keep it close for practice.') :
        empty('No algorithms found', 'Try a different search or category, or contribute a sequence of your own.');
  }

  async function load() {
    list.innerHTML = '<p class="ft-status" role="status">Loading algorithms…</p>';
    try {
      data = await context.api('/api/algorithms');
      create.innerHTML = data.requiresSignIn ? signIn() : action('Share an alg', 'create');
      draw();
    } catch (error) {
      showError(list, error, load);
    }
  }

  main.querySelector('input[type="search"]').addEventListener('input', event => {
    phrase = event.target.value.toLowerCase().trim();
    draw();
  });
  main.querySelector('[name="category"]').addEventListener('change', event => { category = event.target.value; draw(); });
  bindSegmented(main.querySelector('.ft-segmented'), value => { view = value; draw(); });
  bindActions(create, {
    create: () => modal(root, {
      title: 'Share an algorithm',
      description: 'Name the case and write the sequence in standard move notation.',
      fields: `${field('Case or title', 'title', 'text', 'required maxlength="90" placeholder="T permutation"')}
        <div class="ft-field-pair"><label>Category${select('category', categories.map(item => [item, puzzleName(item)]))}</label>
        ${field('Your name', 'author', 'text', `required maxlength="44" autocomplete="name" value="${esc(data.viewer?.name)}"`)}</div>
        ${field('Move sequence', 'sequence', 'text', 'required maxlength="450" spellcheck="false" placeholder="R U R′ U′"')}
        ${textArea('Notes (optional)', 'description', 'Share a grip, setup or finger trick.', 600)}`,
      button: 'Share algorithm',
      submit: async values => {
        await context.api('/api/algorithms', { method: 'POST', body: { ...values, sequence: values.sequence.replace(/[’′]/g, "'") } });
        notify(context, 'Algorithm added to the exchange');
        await load();
      },
    }),
  });
  bindActions(list, {
    favorite: button => {
      const id = button.dataset.id;
      const active = favorites.has(id);
      if (active) favorites.delete(id);
      else favorites.add(id);
      try {
        localStorage.setItem('bgcs:favorite-algorithms', JSON.stringify([...favorites]));
      } catch {
        // Keep the current session usable if browser storage is unavailable.
      }
      if (view === 'saved') draw();
      else button.setAttribute('aria-pressed', String(!active));
      notify(context, active ? 'Removed from saved algorithms' : 'Algorithm saved on this device');
    },
    copy: async button => {
      const card = data.algorithms.find(item => String(item.id) === button.dataset.id);
      if (!card) return;
      try {
        await copySequence(card.sequence);
        notify(context, 'Moves copied');
      } catch (error) {
        notify(context, error.message);
      }
    },
  });
  return load();
}

const sections = {
  events: renderEvents,
  rankings: renderRankings,
  records: renderRecords,
  algorithms: renderAlgorithms,
};

export function renderFeatures(page, container, context) {
  const config = headings[page];
  if (!config) return;
  const root = document.createElement('div');
  root.className = 'ft-page';
  root.innerHTML = `<header class="ft-hero">
    <div class="ft-hero-inner">
      <div><div class="ft-kicker"><span aria-hidden="true"></span>${config.tag}</div><h1>${config.title}</h1><p>${config.description}</p></div>
      ${motif(config.motif)}
    </div>
  </header><div class="ft-content"></div>`;
  container.replaceChildren(root);
  return sections[page](root, root.querySelector('.ft-content'), context);
}
