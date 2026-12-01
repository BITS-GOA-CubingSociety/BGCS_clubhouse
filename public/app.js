import { renderFeatures } from './features.js';
import { mountHomeTimer, renderPractice } from './practice.js';
import { mountDesign } from './design.js';
import { mountEntryCube } from './entry-cube.js';
import { createActivityStore } from './activity.js';

const main = document.querySelector('main');
const menu = document.querySelector('.menu-toggle');
const nav = document.querySelector('.primary-nav');
const profile = document.querySelector('#profile-dialog');
const profileBody = document.querySelector('#profile-body');
const toastElement = document.querySelector('#toast');
const titles = new Map([
  ['home', 'BITS Goa Cubing Society'], ['events', 'Events'], ['rankings', 'Rankings'],
  ['records', 'Records'], ['algorithms', 'Algorithms'], ['practice', 'Practice Lab'], ['design', 'Puzzle & Design'],
]);
const month = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' });
const day = new Intl.DateTimeFormat('en-IN', { day: '2-digit', timeZone: 'Asia/Kolkata' });
let toastTimer;
let cleanupPage;
let firstPage = true;
let profileRequest = 0;
const activity = createActivityStore(api);

async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || 'The clubhouse could not complete that request. Try again.');
    error.status = response.status;
    throw error;
  }
  return data;
}

function toast(message) {
  clearTimeout(toastTimer);
  toastElement.textContent = message;
  toastElement.dataset.visible = 'true';
  toastTimer = setTimeout(() => { toastElement.dataset.visible = 'false'; }, 3500);
}

function controlMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  nav.dataset.open = String(open);
}

function node(tag, className, content) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (content !== undefined) element.textContent = content;
  return element;
}

function showHome() {
  main.append(document.querySelector('#home-template').content.cloneNode(true));
  renderHomeEvents(main.querySelector('#home-events'));
  const stopCube = mountEntryCube(main.querySelector('[data-entry-cube]'));
  const stopTimer = mountHomeTimer(main.querySelector('.quick-timer'), { toast, activity });
  return () => {
    stopCube?.();
    stopTimer?.();
  };
}

async function renderHomeEvents(list) {
  try {
    const { events = [] } = await api('/api/events');
    const upcoming = events.map((event) => ({ event, date: new Date(event.startsAt) }))
      .filter(({ date }) => date.getTime() >= Date.now())
      .sort((first, second) => first.date - second.date).slice(0, 3);
    if (!upcoming.length) {
      list.replaceChildren(node('p', 'home-event-status', 'New dates will appear here when they’re announced.'));
      return;
    }
    list.replaceChildren(...upcoming.map(({ event, date }) => {
      const link = node('a', 'home-event');
      link.href = '#events';
      const dateTag = node('time', 'event-date');
      dateTag.dateTime = date.toISOString();
      dateTag.append(node('strong', '', day.format(date)), node('span', '', month.format(date)));
      const details = node('span', 'event-name');
      details.append(node('strong', '', event.title), node('span', '', [event.location, event.example ? 'Example event' : ''].filter(Boolean).join(' · ')));
      const audience = node('span', 'event-access', event.audience === 'campus' ? 'Campus' : 'Open');
      link.append(dateTag, details, audience);
      return link;
    }));
  } catch {
    list.replaceChildren(node('p', 'home-event-status', 'The calendar is temporarily unavailable.'));
  } finally {
    list.removeAttribute('aria-busy');
  }
}

function route() {
  if (location.hash === '#main-content') return;
  const [name, view] = location.hash.slice(1).split('?')[0].split('/');
  const page = titles.has(name) ? name : 'home';
  const newMain = node('div', `route-${page}`);
  cleanupPage?.();
  cleanupPage = undefined;
  main.replaceChildren(newMain);
  if (page === 'home') {
    newMain.remove();
    cleanupPage = showHome();
  } else if (page === 'practice') {
    cleanupPage = renderPractice(newMain, { api, toast, view, activity });
  } else if (page === 'design') {
    cleanupPage = mountDesign(newMain, { toast, activity, view });
  } else {
    renderFeatures(page, newMain, { api, toast, view });
  }
  document.title = page === 'home' ? 'BGCS Clubhouse — BITS Goa Cubing Society' : `${titles.get(page)} — BGCS Clubhouse`;
  for (const link of nav.querySelectorAll('[data-nav]')) {
    if (link.dataset.nav === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  controlMenu(false);
  if (!firstPage) {
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
  firstPage = false;
}

async function showProfile() {
  const request = ++profileRequest;
  profileBody.replaceChildren(node('p', '', 'Loading your profile…'));
  if (!profile.open) profile.showModal();
  try {
    const { viewer, requiresSignIn, auth } = await api('/api/profile');
    if (request !== profileRequest || !profile.open) return;
    if (requiresSignIn) {
      const campus = auth?.domain ?? 'goa.bits-pilani.ac.in';
      const description = node('p', '', `Use your @${campus} Google account to RSVP, report matches, and save your progress across devices.`);
      if (auth?.configured === false) {
        profileBody.replaceChildren(description, node('p', '', 'Campus sign-in is unavailable while Google OAuth is being configured.'));
        return;
      }
      const signIn = node('a', 'button button-lime', 'Sign in with Google');
      const returnTo = location.pathname + location.search + location.hash;
      signIn.href = `/auth/google?return_to=${encodeURIComponent(returnTo)}`;
      signIn.target = '_top';
      profileBody.replaceChildren(description, signIn);
      return;
    }
    const form = node('form');
    const label = node('label', '', 'Display name');
    const input = node('input');
    input.name = 'name';
    input.required = true;
    input.maxLength = 40;
    input.autocomplete = 'nickname';
    input.value = viewer?.name ?? '';
    const alert = node('div');
    alert.setAttribute('role', 'alert');
    const button = node('button', 'button button-lime', 'Save profile');
    button.type = 'submit';
    label.append(input);
    form.append(label, alert, button);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      button.disabled = true;
      alert.textContent = '';
      try {
        await api('/api/profile', { method: 'POST', body: { name: input.value } });
        profile.close();
        toast('Profile saved.');
        route();
      } catch (error) {
        alert.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    });
    profileBody.replaceChildren(node('p', '', 'Your display name appears on shared rankings, solves and algorithms.'), form);
    if (auth?.provider === 'google') {
      const signOut = node('button', 'button button-outline profile-signout', 'Sign out');
      signOut.type = 'button';
      signOut.addEventListener('click', async () => {
        signOut.disabled = true;
        try {
          await api('/auth/logout', { method: 'POST', body: {} });
          activity.reset();
          profile.close();
          toast('Signed out.');
          route();
        } catch (error) {
          alert.textContent = error.message;
          signOut.disabled = false;
        }
      });
      profileBody.append(signOut);
    }
    input.focus();
  } catch (error) {
    if (request !== profileRequest || !profile.open) return;
    const retry = node('button', 'button button-outline', 'Try again');
    retry.addEventListener('click', showProfile);
    profileBody.replaceChildren(node('p', '', error.message), retry);
  }
}

menu.addEventListener('click', () => controlMenu(menu.getAttribute('aria-expanded') !== 'true'));
nav.addEventListener('click', () => controlMenu(false));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    controlMenu(false);
    menu.focus();
  }
});
document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  main.focus();
  main.scrollIntoView();
});
document.querySelector('#profile-open').addEventListener('click', showProfile);
profile.querySelector('.dialog-close').addEventListener('click', () => profile.close());
profile.addEventListener('click', (event) => { if (event.target === profile) profile.close(); });
window.addEventListener('hashchange', route);
window.addEventListener('online', activity.resume);
route();
activity.resume();

const authFeedback = new Map([
  ['cancelled', 'Google sign-in was cancelled.'],
  ['campus-only', 'Sign in with your verified BITS Goa Google account.'],
  ['failed', 'Google sign-in could not be completed. Please try again.'],
  ['expired', 'The sign-in attempt expired. Please try again.'],
  ['unavailable', 'Google sign-in is unavailable. Please try again later.'],
]);
const currentUrl = new URL(location.href);
const message = authFeedback.get(currentUrl.searchParams.get('auth'));
if (message) {
  currentUrl.searchParams.delete('auth');
  history.replaceState(null, '', currentUrl.pathname + currentUrl.search + currentUrl.hash);
  toast(message);
}
