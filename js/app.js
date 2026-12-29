import * as E from './engine.js';
import * as S from './sync.js';
import { mountRally, celebrate, prune } from './sprites.js';

const LS = S.LS;
const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet-root');
const $toast = document.getElementById('toast-root');

const ui = { screen: 'boot', tab: 'courts', lobby: [], pending: null, error: '', busy: false, peers: 0, createFormat: 'doubles', createAfter: 'rotate', createCourts: 1 };
const me = { pair: null, name: LS.get('picka.name', '') };
let room = null, state = null, prevScores = new Map(), pendingJoin = null, lobbyStop = null;

// ---------- tiny helpers ----------
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = n => esc(String(n || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase());
const time = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const skillName = v => E.SKILLS.find(s => s.v === v)?.name || '';
const skillBars = v => `<span class="skill" data-l="${v}" role="img" aria-label="${skillName(v)}"><i></i><i></i><i></i><i></i></span>`;
const plural = (n, w, many = w + 's') => `${n} ${n === 1 ? w : many}`;
const isHost = () => !!(state && state.hosts.has(me.pair.pub));
const isOwner = () => !!(state && state.owner === me.pair.pub);
const pname = id => state?.players.get(id)?.name || 'Someone';
const teamNames = (m, t) => m[t].map(pname).join(' & ');

const I = {
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
  chev: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
  court: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14M3 12h4M17 12h4"/></svg>',
  queue: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2" fill="currentColor"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor"/><circle cx="4.5" cy="18" r="1.2" fill="currentColor"/></svg>',
  players: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/></svg>',
  people: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
  trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M17 6h3a3 3 0 0 1-3 4M7 6H4a3 3 0 0 0 3 4"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2.2"/><circle cx="10" cy="17" r="2.2"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10.5l5 5 5-5"/><path d="M5 20h14"/></svg>',
  swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
};

// ---------- install (PWA) ----------
const UA = navigator.userAgent;
const platform = {
  ios: /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  android: /Android/i.test(UA),
  inApp: /FBAN|FBAV|FB_IAB|FBIOS|Instagram|Messenger|Line\/|MicroMessenger|Snapchat|TikTok|musical_ly|Twitter|GSA\//i.test(UA),
  firefox: /Firefox|FxiOS/i.test(UA),
  iosOtherBrowser: /CriOS|EdgiOS|FxiOS|OPiOS/i.test(UA),
};
const install = { prompt: null, installed: LS.get('picka.installed', false) };
const standaloneMQ = matchMedia('(display-mode: standalone)');
const isStandalone = () => standaloneMQ.matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); install.prompt = e; render(); });
addEventListener('appinstalled', () => {
  install.prompt = null; install.installed = true; LS.set('picka.installed', true);
  closeSheet(); render(); toast('Installed. Open Picka-Picka from your home screen.');
});
standaloneMQ.addEventListener?.('change', () => render());
if (isStandalone()) LS.set('picka.installed', true);

function canInstall() {
  if (isStandalone()) return false;
  if (install.prompt) return true;            // Chrome, Edge, Samsung Internet: native prompt ready
  if (install.installed) return false;        // already added on this device
  if (platform.ios) return true;              // iPhone/iPad: show Add to Home Screen steps
  if (platform.android && (platform.inApp || platform.firefox)) return true;
  return false;
}
const installButton = (cls = 'btn btn-sm') => canInstall() ? `<button class="${cls}" data-act="install">${I.download}Install app</button>` : '';

async function startInstall() {
  if (install.prompt) {
    const p = install.prompt;
    install.prompt = null;
    try { await p.prompt(); const { outcome } = await p.userChoice; if (outcome === 'accepted') { install.installed = true; LS.set('picka.installed', true); } } catch {}
    render();
    return;
  }
  installSheet();
}

const shareIcon = '<svg class="inline-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="Share"><path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8"/></svg>';
const plusSq = '<svg class="inline-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
const dots = '<svg class="inline-ico" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="19" r="1.9"/></svg>';

function installSheet() {
  const steps = (list) => `<ol class="install-steps">${list.map((t, i) => `<li><span class="tick">${i + 1}</span><span>${t}</span></li>`).join('')}</ol>`;
  let body;
  if (platform.inApp) {
    body = `<p class="muted">This page is open inside another app, which can’t install it. Open it in ${platform.ios ? 'Safari' : 'Chrome'} first.</p>
      ${steps([platform.ios ? `Tap ${dots} or ${shareIcon} in this app’s browser bar` : `Tap ${dots} at the top of this screen`, `Choose <strong>Open in ${platform.ios ? 'Safari' : 'Chrome'}</strong> (or Open in browser)`, 'Tap <strong>Install app</strong> again there'])}
      <button class="btn btn-block" data-act="copy-page">Copy page link</button>`;
  } else if (platform.ios) {
    const where = /iPad/.test(UA) || (navigator.platform === 'MacIntel') ? 'at the top right' : platform.iosOtherBrowser ? 'in the address bar' : 'at the bottom of the screen';
    body = `<p class="muted">Add Picka-Picka to your Home Screen and it opens full screen like a regular app.</p>
      ${steps([`Tap the Share button ${shareIcon} ${where}`, `Scroll down and tap <strong>Add to Home Screen</strong> ${plusSq}`, 'Tap <strong>Add</strong>. If you see <strong>Open as Web App</strong>, leave it on'])}
      <p class="hint">The first time you open it, type your name, find your game under Games happening now and enter the room password.</p>
      <div class="sheet-actions"><span class="spacer"></span><button class="btn" data-act="install-done">I’ve added it</button></div>`;
  } else {
    body = `<p class="muted">Install Picka-Picka and it opens full screen like a regular app.</p>
      ${steps([`Tap ${dots} in the browser’s toolbar`, 'Tap <strong>Install</strong> or <strong>Add to Home screen</strong>', 'Confirm with <strong>Install</strong>'])}
      <div class="sheet-actions"><span class="spacer"></span><button class="btn" data-act="install-done">I’ve installed it</button></div>`;
  }
  openSheet('Install Picka-Picka', `<div class="form">${body}</div>`);
}

// ---------- boot ----------
async function boot() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  if (!window.isSecureContext || !crypto.subtle) {
    $app.innerHTML = `<div class="screen"><div class="brand"><img src="assets/mark.svg" alt=""><span class="brand-name">Picka<b>-</b>Picka</span></div><h1>Open this over https</h1><p class="lead">Picka-Picka uses your browser’s encryption, which only works on https or localhost. On GitHub Pages this is automatic.</p></div>`;
    return;
  }
  me.pair = await S.identity();
  const join = S.parseJoinHash(location.hash);
  if (join) {
    history.replaceState(null, '', location.pathname + location.search);
    pendingJoin = join;
  }
  S.getGun(join?.r || S.session.get()?.peers || []);
  S.startKeepAwake();
  setInterval(tick, 2500); setTimeout(tick, 1200);
  if (!me.name) return go('name');
  continueAfterName();
}

function continueAfterName() {
  const sess = S.session.get();
  if (pendingJoin) {
    const j = pendingJoin; pendingJoin = null;
    if (sess && sess.id === j.i && sess.key === j.k) return enterRoom(sess.meta, sess.key);
    return joinWithKey(j.i, j.k);
  }
  if (sess && sess.meta && sess.key) return enterRoom(sess.meta, sess.key);
  go('lobby');
}

function tick() {
  const p = S.connectedPeers();
  const changed = p !== ui.peers;
  ui.peers = p;
  if (ui.screen === 'room') recompute();
  else if (changed && ui.screen === 'lobby') render();
}

function go(screen, extra = {}) {
  Object.assign(ui, { screen, error: '' }, extra);
  if (screen === 'lobby' && !lobbyStop) lobbyStop = S.watchLobby(list => { ui.lobby = list; if (ui.screen === 'lobby') render(); });
  render();
  window.scrollTo(0, 0);
}

// ---------- rooms ----------
async function enterRoom(meta, key) {
  if (room) room.stop();
  room = new S.Room(meta, key, me.pair);
  S.session.set({ id: meta.id, key, meta, peers: LS.get('picka.relays', []) });
  room.on(kind => {
    if (kind === 'republish') { if (state && isHost() && !state.closed) S.putLobby(room.meta, false); return; }
    scheduleRecompute();
  });
  room.start(me.name);
  ui.tab = 'courts';
  ui.screen = 'room';
  recompute();
  keepAwake();
}

let rq = 0;
function scheduleRecompute() { if (!rq) rq = requestAnimationFrame(() => { rq = 0; recompute(); }); }

function recompute() {
  if (!room) return;
  const ops = [...room.ops.values()];
  state = E.reduce(room.meta, ops, Date.now());
  // little celebration when a score goes up, on every device
  for (const m of E.liveMatches(state)) {
    const old = prevScores.get(m.id);
    if (old) {
      if (m.score.A > old.A) celebrate('court:' + m.id, 'A');
      if (m.score.B > old.B) celebrate('court:' + m.id, 'B');
    }
    prevScores.set(m.id, { ...m.score });
  }
  if (document.getElementById('pick-body')) renderPick();
  if (state.closed) { ui.screen = 'ended'; }
  else if (ui.screen === 'ended') ui.screen = 'room';
  render();
}

async function joinWithKey(id, key) {
  go('loading', { loadingText: 'Finding the game' });
  const meta = await S.loadMeta(id);
  if (!meta) return go('lobby', {}), toast("Couldn’t find that game. Check your connection or the link.");
  if (!(await S.checkKey(meta, key))) return go('lobby'), toast('That invite link is no longer valid.');
  if (Date.now() - meta.created > E.ROOM_TTL) return go('lobby'), toast('That game has already ended.');
  enterRoom(meta, key);
}

async function leaveRoom() {
  if (room) room.stop();
  room = null; state = null; prevScores.clear();
  S.session.clear();
  releaseWake();
  closeSheet();
  go('lobby');
}

let wake = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && document.visibilityState === 'visible' && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch {}
}
function releaseWake() { try { wake?.release(); } catch {} wake = null; }
document.addEventListener('visibilitychange', () => { if (ui.screen === 'room') keepAwake(); });

const send = (k, d) => room?.send(k, d);

// ---------- rendering ----------
// Update the screen in place: only nodes that actually changed are touched, so an open
// dropdown, a focused field or a half-typed name survives live updates from other phones.
let lastHTML = '';
function render() {
  const views = { boot: vLoading, loading: vLoading, name: vName, lobby: vLobby, create: vCreate, join: vJoin, room: vRoom, ended: vEnded };
  const html = (views[ui.screen] || vLoading)();
  if (html === lastHTML && $app.firstChild) return;
  lastHTML = html;
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  morphChildren($app, tpl.content);

  const live = new Set();
  $app.querySelectorAll('.rally[data-key]').forEach(el => {
    live.add(el.dataset.key);
    mountRally(el, el.dataset.key, { a: +el.dataset.a || 2, b: +el.dataset.b || 2, hero: el.dataset.hero === '1' });
  });
  prune(live);
}

const credit = () => `<p class="credit">Built by Jall Fiel</p>`;
const BOOT_T = Date.now();
const connecting = () => Date.now() - BOOT_T < 90000;   // free relays can take ~1 min to wake up
const syncBadge = () => ui.peers > 0 ? '' : connecting() ? '<span class="connecting">Connecting</span>' : '<span class="offline">Offline</span>';

const sameNode = (a, b) => a.nodeType === b.nodeType && (a.nodeType !== 1 || (a.tagName === b.tagName && a.id === b.id && a.getAttribute('data-key') === b.getAttribute('data-key')));
function morphChildren(from, to) {
  const next = [...to.childNodes];
  next.forEach((n, i) => {
    const cur = from.childNodes[i];
    if (!cur) from.appendChild(n);
    else if (sameNode(cur, n)) morphNode(cur, n);
    else from.replaceChild(n, cur);
  });
  while (from.childNodes.length > next.length) from.removeChild(from.lastChild);
}
function morphNode(a, b) {
  if (a.nodeType === 3 || a.nodeType === 8) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') return;   // keep what the person typed
  if (a.hasAttribute('data-key')) return;                          // animated canvas lives in here
  if (a.tagName === 'SELECT') {
    // rebuild options only if they changed, and never while it's open/focused
    if (document.activeElement === a) return;
    if (a.innerHTML !== b.innerHTML) { const v = a.value; a.innerHTML = b.innerHTML; if ([...a.options].some(o => o.value === v)) a.value = v; }
    return;
  }
  morphChildren(a, b);
}

const brand = (extra = '') => `<div class="brand"><img src="assets/mark.svg" alt="" width="40" height="40"><span class="brand-name">Picka<b>-</b>Picka</span>${extra}</div>`;
const hero = key => `<div class="hero"><div class="hero-lines"></div><div class="rally" data-key="${key}" data-a="2" data-b="2" data-hero="1"></div></div>`;

function vLoading() {
  return `<div class="screen">${brand()}${hero('hero:load')}<div class="intro"><h2>${esc(ui.loadingText || 'Warming up')}</h2><p class="muted">This can take a few seconds on court wifi.</p></div></div>`;
}

function vName() {
  return `<div class="screen">
    ${brand()}
    ${hero('hero:welcome')}
    <div class="intro">
      <h1>Fair games for every open play</h1>
      <p class="lead">Add your players and their level, tap who won, and the next balanced game is ready on every court.</p>
    </div>
    <form class="form" data-form="name">
      <div class="field">
        <label for="f-name">Your name</label>
        <input class="input" id="f-name" name="name" autocomplete="nickname" maxlength="28" required value="${esc(me.name)}">
        <p class="hint">Shown to your hosts so they know who’s here.</p>
      </div>
      <button class="btn btn-primary btn-big btn-block" type="submit">Continue</button>
    </form>
    ${canInstall() ? `<div class="install-card"><img src="assets/icon-192.png" alt="" width="48" height="48"><div class="grow"><div class="title">Get the app</div><div class="sub">Full screen on your home screen, no app store.</div></div>${installButton('btn btn-sm')}</div>` : ''}
    ${credit()}
  </div>`;
}

function vLobby() {
  const now = Date.now();
  const open = ui.lobby.filter(r => !r.closed && now - r.created < E.ROOM_TTL && r.created < now + 60000).sort((a, b) => b.created - a.created);
  const q = (ui.lobbyQuery || '').trim().toLowerCase();
  const shown = q ? open.filter(r => (r.name + ' ' + r.ownerName).toLowerCase().includes(q)) : open;
  return `<div class="screen">
    <div class="row">${brand()}<div class="row" style="margin-left:auto;gap:4px">${installButton('btn btn-sm')}<button class="btn btn-quiet btn-sm" data-act="edit-name">${esc(me.name)}</button></div></div>
    ${hero('hero:lobby')}
    <div class="section">
      <h1>Ready to play?</h1>
      <button class="btn btn-primary btn-big btn-block" data-act="go-create">Start a new game</button>
    </div>
    <div class="section">
      <div class="section-head"><h2>Games happening now</h2></div>
      ${open.length > 3 || q ? `<div class="field"><label for="f-search" class="sr">Search games</label><input class="input" id="f-search" type="search" placeholder="Search by game or host name" autocomplete="off" data-input="lobby-search"></div>` : ''}
      ${open.length && !shown.length ? `<div class="empty"><p>No games match “${esc(q)}”.</p></div>` : ''}
      ${shown.length ? `<div class="list">${shown.map(r => `
        <button class="list-row" data-act="pick-room" data-id="${esc(r.id)}">
          <div class="grow"><div class="title">${esc(r.name)}</div><div class="sub">Hosted by ${esc(r.ownerName)}, started ${time(r.created)}</div></div>
          <span class="trail">${I.chev}</span>
        </button>`).join('')}</div>`
      : open.length ? '' : `<div class="empty"><p>No open games yet. Start one and share the link with your group.</p><button class="btn" data-act="go-create">Start a game</button></div>`}
    </div>
    <form class="section" data-form="code">
      <div class="field">
        <label for="f-code">Have a room code?</label>
        <div class="row"><input class="input grow" id="f-code" name="code" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="12"><button class="btn" type="submit">Find</button></div>
      </div>
    </form>
    ${credit()}
  </div>`;
}

function vCreate() {
  const n = ui.createCourts;
  const day = new Date().toLocaleDateString([], { weekday: 'long' });
  return `<div class="screen">
    <button class="back" data-act="go-lobby">${I.back}Back</button>
    <h1>New game</h1>
    <form class="form" data-form="create">
      <div class="field"><label for="c-name">Game name</label><input class="input" id="c-name" name="name" maxlength="40" required value="${esc(`${day} open play`)}"></div>
      <div class="field"><label for="c-pass">Room password</label><input class="input" id="c-pass" name="password" type="text" autocomplete="off" minlength="3" maxlength="40" required>
        <p class="hint">People joining from the game list need this. Anyone with your invite link gets in without it.</p></div>
      <div class="field"><span class="label" id="courts-l">Courts rented</span>
        <div class="row"><div class="stepper" role="group" aria-labelledby="courts-l"><button type="button" data-act="courts-dec" aria-label="Fewer courts">−</button><output class="num">${n}</output><button type="button" data-act="courts-inc" aria-label="More courts">+</button></div><span class="muted small">You can add or close courts during the game.</span></div>
      </div>
      <div class="field"><span class="label">Court names <span class="muted">(optional)</span></span>
        <div class="court-names">${Array.from({ length: n }, (_, i) => `<div class="row"><span>Court ${i + 1}</span><input class="input grow" id="c-court-${i}" name="court${i}" maxlength="24" placeholder="Court ${i + 1}" aria-label="Name for court ${i + 1}"></div>`).join('')}</div>
      </div>
      <div class="field"><span class="label">Game type</span>
        <div class="seg">${seg('fmt', [['doubles', 'Doubles'], ['singles', 'Singles']], ui.createFormat)}</div></div>
      <div class="field"><span class="label">After each game</span>
        <div class="seg">${seg('after', [['rotate', 'Everyone rotates'], ['winnersStay', 'Winners stay']], ui.createAfter)}</div></div>
      ${ui.error ? `<p class="error">${esc(ui.error)}</p>` : ''}
      <button class="btn btn-primary btn-big btn-block" type="submit" ${ui.busy ? 'disabled' : ''}>${ui.busy ? 'Creating' : 'Create game'}</button>
    </form>
  </div>`;
}
const seg = (name, opts, cur) => opts.map(([v, l]) => `<button type="button" data-act="seg" data-seg="${name}" data-v="${v}" data-text="${esc(l)}" aria-pressed="${v === cur}"><span>${esc(l)}</span></button>`).join('');

function vJoin() {
  const r = ui.pending || {};
  return `<div class="screen">
    <button class="back" data-act="go-lobby">${I.back}Back</button>
    <div class="intro"><h1>${esc(r.name || 'Join game')}</h1>${r.ownerName ? `<p class="lead">Hosted by ${esc(r.ownerName)}</p>` : `<p class="lead">Room code ${esc(r.id)}</p>`}</div>
    <form class="form" data-form="join">
      <div class="field"><label for="j-pass">Room password</label><input class="input" id="j-pass" name="password" autocomplete="off" required>
      <p class="hint">Ask a host, or ask them for the invite link instead.</p></div>
      ${ui.error ? `<p class="error">${esc(ui.error)}</p>` : ''}
      <button class="btn btn-primary btn-big btn-block" type="submit" ${ui.busy ? 'disabled' : ''}>${ui.busy ? 'Checking' : 'Join game'}</button>
    </form>
  </div>`;
}

// ---------- room ----------
function vRoom() {
  if (!state) return vLoading();
  const host = isHost();
  const online = onlinePeople().length;
  const role = isOwner() ? 'Main host' : host ? 'Host' : 'Watching';
  const waiting = E.queue(state).length;
  const tabs = [
    ['courts', 'Courts', I.court],
    ['queue', 'Up next', I.queue, waiting],
    ['players', 'Players', I.players],
    ['people', 'People', I.people, online],
    ['results', 'Results', I.trophy],
  ];
  const body = { courts: tCourts, queue: tQueue, players: tPlayers, people: tPeople, results: tResults }[ui.tab]();
  return `<div class="room">
    <header class="topbar">
      <div class="titles"><h1>${esc(state.meta.name)}</h1>
        <div class="meta"><span class="role ${host ? '' : 'watch'}">${role}</span><span>${plural(online, 'person', 'people')} here</span>${syncBadge()}</div></div>
      <div class="actions">${host ? `<button class="icon-btn" data-act="share" aria-label="Invite people">${I.share}</button>` : ''}
      <button class="icon-btn" data-act="settings" aria-label="Game settings">${I.gear}</button></div>
    </header>
    <main class="content">${body}</main>
    <nav class="nav" aria-label="Sections">${tabs.map(([id, label, icon, count]) => `<button data-act="tab" data-tab="${id}" ${ui.tab === id ? 'aria-current="page"' : ''}>${icon}${count ? `<span class="count">${count}</span>` : ''}<span>${label}</span></button>`).join('')}</nav>
  </div>`;
}

function onlinePeople() {
  if (!room) return [];
  const now = Date.now();
  return [...room.presence.values()].filter(p => p.pub === me.pair.pub || now - p.t < 75000);
}

function tCourts() {
  const host = isHost();
  let out = '';
  if (!host) out += `<div class="banner">${I.eye}<p>You’re watching live. A main host can make you a host from <strong>People</strong>.</p></div>`;
  if (!state.started) out += setupCard();
  const shown = state.courts.filter(c => c.active || E.liveOn(state, c.id));
  out += shown.map(courtCard).join('');
  if (host) out += `<button class="btn btn-block" data-act="add-court">${I.plus}Add a court</button>`;
  if (!shown.length && !host) out += `<div class="empty"><p>No courts open right now.</p></div>`;
  return out;
}

function setupCard() {
  const host = isHost();
  const players = [...state.players.values()].filter(p => p.status === 'active').length;
  const needed = state.courts.some(c => c.active && c.format === 'doubles') ? 4 : 2;
  const steps = [
    [state.courts.some(c => c.active), `${plural(state.courts.filter(c => c.active).length, 'court')} ready`],
    [players >= needed, players >= needed ? `${plural(players, 'player')} added` : `Add at least ${needed} players (${players} so far)`],
    [false, 'Start the first games'],
  ];
  return `<section class="setup">
    <h2>${host ? 'Get the courts going' : 'Waiting for the hosts to start'}</h2>
    <ol class="steps">${steps.map(([done, t], i) => `<li class="${done ? 'done' : ''}"><span class="tick">${done ? I.check : i + 1}</span>${esc(t)}</li>`).join('')}</ol>
    ${host ? `<div class="row"><button class="btn btn-primary grow" data-act="start" ${players >= needed ? '' : 'disabled'}>Start games</button><button class="btn" data-act="tab" data-tab="players">Add players</button></div>
    <p class="hint">Want to choose who plays first? Tap Pick players on a court below. Courts you don’t pick get filled automatically when you start.</p>` : ''}
  </section>`;
}

function courtCard(c) {
  const host = isHost();
  const m = E.liveOn(state, c.id);
  const label = E.courtLabel(c);
  const fmt = (m?.short ? 'Singles for now' : c.format === 'singles' ? 'Singles' : 'Doubles') + (c.hold ? ', hand-pick' : '');
  let inner;
  if (m) {
    inner = `<div class="rally" data-key="court:${esc(m.id)}" data-a="${m.A.length}" data-b="${m.B.length}"></div>
      <div class="teams">${teamRow(m, 'A', host)}<div class="vs">vs</div>${teamRow(m, 'B', host)}
        ${host ? `<div class="won-row">${['A', 'B'].map(t => `<button class="btn won-btn ${t === 'B' ? 'b' : ''}" data-act="won" data-m="${esc(m.id)}" data-t="${t}" aria-label="Team ${t} won: ${esc(teamNames(m, t))}"><span class="chip" aria-hidden="true">${t}</span>Won</button>`).join('')}</div>
        <button class="btn btn-sm btn-quiet switch-btn" data-act="pick-edit" data-id="${esc(c.id)}" data-m="${esc(m.id)}">${I.swap}Switch players</button>` : ''}</div>
      ${m.stays ? `<div class="court-foot">${esc(teamNames(m, 'A'))} holding the court, ${plural(m.stays, 'win')} in a row</div>` : ''}
      ${!c.active ? `<div class="court-foot"><span class="closing">Closing after this game</span>${host ? `<button class="btn btn-sm btn-quiet" data-act="court-restore" data-id="${esc(c.id)}">Keep open</button>` : ''}</div>` : ''}`;
  } else {
    const need = c.format === 'singles' ? 2 : state.settings.shortHanded === 'singles' ? 2 : 4;
    const have = E.queue(state).length;
    const canAuto = have >= need;
    let msg;
    if (!c.active) msg = 'Closed.';
    else if (!state.started) msg = host ? 'Pick who plays here first, or tap Start games and every court gets a fair automatic pick.' : 'Waiting for the hosts to start.';
    else if (c.hold) msg = host ? 'Set to hand-pick. Choose the next players, or let the app pick.' : 'Waiting for a host to pick the next players.';
    else msg = `Waiting for ${plural(Math.max(1, need - have), 'more player')}.`;
    inner = `<div class="court-empty"><p>${msg}</p>
      ${host && c.active ? `<div class="pick-row"><button class="btn" data-act="pick" data-id="${esc(c.id)}" ${have >= 2 ? '' : 'disabled'}>Pick players</button><button class="btn" data-act="autofill" data-id="${esc(c.id)}" ${canAuto ? '' : 'disabled'}>Auto-pick</button></div>` : ''}
      ${host && state.started && !canAuto && !c.hold ? `<button class="btn btn-sm btn-quiet" data-act="tab" data-tab="players" style="justify-self:start">${I.plus}Add players</button>` : ''}
    </div>`;
  }
  return `<article class="court">
    <div class="court-head"><h2>${esc(label)}</h2><span class="fmt">${fmt}</span>${host ? `<button class="icon-btn" data-act="court-menu" data-id="${esc(c.id)}" aria-label="Options for ${esc(label)}">${I.more}</button>` : ''}</div>
    ${inner}
  </article>`;
}

function teamRow(m, t, host) {
  const names = m[t].map(id => { const p = state.players.get(id); return `<div class="who">${skillBars(p?.skill || 2)}<span class="n">${esc(p?.name || '?')}</span></div>`; }).join('');
  const score = host
    ? `<div class="score"><button data-act="score" data-m="${esc(m.id)}" data-t="${t}" data-d="-1" aria-label="Minus a point for team ${t}">−</button><output>${m.score[t]}</output><button data-act="score" data-m="${esc(m.id)}" data-t="${t}" data-d="1" aria-label="Plus a point for team ${t}">+</button></div>`
    : `<div class="score"><output>${m.score[t]}</output></div>`;
  return `<div class="team ${t === 'B' ? 'b' : ''}"><span class="chip" aria-hidden="true">${t}</span><div class="names">${names}</div>
    <div class="team-side">${score}</div></div>`;
}

function tQueue() {
  const line = E.queue(state);
  const next = state.started ? E.preview(state) : new Set();
  const away = [...state.players.values()].filter(p => p.status !== 'active');
  const host = isHost();
  let out = `<div class="section-head"><h2>Up next</h2><span class="small muted">${line.length + ' waiting'}</span></div>
    <p class="small muted" style="margin-top:-6px">Fewest games played go first, then whoever has waited longest.</p>`;
  if (!line.length) {
    out += state.players.size
      ? `<div class="empty"><p>Everyone is on court right now.</p></div>`
      : `<div class="empty"><p>No players yet.</p>${host ? `<button class="btn btn-primary" data-act="tab" data-tab="players">Add players</button>` : ''}</div>`;
  } else {
    out += `<div class="list">${line.map((p, i) => `
      <div class="list-row ${next.has(p.id) ? 'next' : ''}">
        <span class="qpos">${i + 1}</span>
        <div class="grow"><div class="title row" style="gap:8px"><span>${esc(p.name)}</span>${skillBars(p.skill)}</div>
        <div class="sub">${p.games ? `Played ${plural(p.games, 'game')}` : 'No games yet'}${p.late && !p.games ? ', joined late' : ''}</div></div>
        ${next.has(p.id) ? '<span class="next-badge">Next game</span>' : ''}
      </div>`).join('')}</div>`;
  }
  if (away.length) {
    out += `<h3 style="margin-top:12px">Not in line</h3><div class="list">${away.map(p => `
      <div class="list-row"><div class="avatar">${initials(p.name)}</div><div class="grow"><div class="title">${esc(p.name)}</div><div class="sub status ${p.status}">${p.status === 'resting' ? 'Taking a break' : 'Gone home'}</div></div>
      ${host ? `<button class="btn btn-sm" data-act="status" data-id="${esc(p.id)}" data-s="active">Back in</button>` : ''}</div>`).join('')}</div>`;
  }
  return out;
}

function whereIs(id) {
  for (const m of E.liveMatches(state)) if (m.A.includes(id) || m.B.includes(id)) { const c = state.courts.find(c => c.id === m.court); return c ? E.courtLabel(c) : 'court'; }
  return null;
}

function tPlayers() {
  const host = isHost();
  const players = [...state.players.values()];
  const names = new Set(players.map(p => p.name.toLowerCase()));
  const regulars = (LS.get('picka.roster', []) || []).filter(r => !names.has(r.name.toLowerCase())).slice(0, 30);
  let out = '';
  if (host) {
    out += `<form class="add-player" data-form="add-player">
      <h2>Add a player</h2>
      <div class="add-grid">
        <div class="field"><label for="p-name">Name</label><input class="input" id="p-name" name="name" maxlength="28" autocomplete="off" required></div>
        <div class="field"><label for="p-skill">Skill level</label><select class="select" id="p-skill" name="skill">${E.SKILLS.map(s => `<option value="${s.v}" ${s.v === (LS.get('picka.lastSkill', 2)) ? 'selected' : ''}>${s.name} (${s.dupr})</option>`).join('')}</select></div>
      </div>
      <button class="btn btn-primary" type="submit">Add player</button>
      ${regulars.length ? `<div class="field"><span class="label">Your regulars</span><div class="regulars">${regulars.map(r => `<button type="button" class="regular" data-act="add-regular" data-name="${esc(r.name)}" data-skill="${r.skill}">${I.plus}${esc(r.name)}</button>`).join('')}</div></div>` : ''}
      ${state.started ? '<p class="hint">Late arrivals join the line right away and play once a court frees up.</p>' : ''}
    </form>`;
  }
  out += `<div class="section-head"><h2>Players</h2><span class="small muted">${players.filter(p => p.status !== 'left').length + ' here'}</span></div>`;
  if (!players.length) return out + `<div class="empty"><p>No players added yet.</p>${host ? '' : '<p>The hosts will add everyone.</p>'}</div>`;
  const order = { active: 0, resting: 1, left: 2 };
  players.sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
  out += `<div class="list">${players.map(p => {
    const at = whereIs(p.id);
    const st = p.status === 'resting' ? '<span class="status resting">Taking a break</span>' : p.status === 'left' ? '<span class="status left">Gone home</span>' : at ? `<span class="status playing">On ${esc(at)}</span>` : '<span>Waiting</span>';
    const tag = host ? 'button' : 'div';
    return `<${tag} class="list-row" ${host ? `data-act="edit-player" data-id="${esc(p.id)}"` : ''}>
      <div class="avatar">${initials(p.name)}</div>
      <div class="grow"><div class="title">${esc(p.name)}</div><div class="sub row" style="gap:8px">${skillBars(p.skill)}<span class="skill-label">${skillName(p.skill)}</span>${st}</div></div>
      <span class="trail num" aria-label="${p.wins} wins, ${p.losses} losses">${p.wins}–${p.losses}</span>
    </${tag}>`;
  }).join('')}</div>`;
  return out;
}

function tPeople() {
  const host = isHost(), owner = isOwner();
  const online = onlinePeople();
  const seen = new Set(online.map(p => p.pub));
  const awayHosts = [...state.hosts.entries()].filter(([pub]) => !seen.has(pub)).map(([pub, name]) => ({ pub, name, away: true }));
  const people = [...online, ...awayHosts].sort((a, b) => rank(a.pub) - rank(b.pub) || String(a.name).localeCompare(String(b.name)));
  let out = '';
  out += `<section class="share">
    <h2>Invite people</h2>
    ${host ? `<p class="muted">Anyone with the invite link gets in without the password.</p>
      <div class="row"><button class="btn btn-primary grow" data-act="share">${I.share}Share invite link</button><button class="btn" data-act="copy-link">Copy</button></div>` : ''}
    <div><span class="label">Room code</span><div class="row"><span class="code grow">${esc(state.meta.id)}</span><button class="btn btn-sm" data-act="copy-code">Copy code</button></div><p class="hint">Joining with the code also needs the room password.</p></div>
  </section>`;
  out += `<div class="section-head"><h2>Here now</h2><span class="small muted">${plural(online.length, 'person', 'people')}</span></div>`;
  out += `<div class="list">${people.map(p => {
    const isH = state.hosts.has(p.pub);
    const badge = p.pub === state.owner ? '<span class="badge">Main host</span>' : isH ? '<span class="badge">Host</span>' : '<span class="badge b">Watching</span>';
    const you = p.pub === me.pair.pub ? ' <span class="muted">(you)</span>' : '';
    const act = owner && p.pub !== me.pair.pub ? `data-act="person" data-pub="${esc(p.pub)}" data-name="${esc(p.name)}"` : '';
    const tag = act ? 'button' : 'div';
    return `<${tag} class="list-row" ${act}><div class="avatar ${isH ? 'host' : ''}">${initials(p.name)}</div>
      <div class="grow"><div class="title">${esc(p.name)}${you}</div>${p.away ? '<div class="sub">Not connected right now</div>' : ''}</div>
      <span class="trail">${badge}${act ? I.chev : ''}</span></${tag}>`;
  }).join('')}</div>`;
  if (owner) out += `<p class="small muted">Tap someone to make them a host. Hosts can add players, record results and keep score.</p>`;
  return out;
}
const rank = pub => (pub === state.owner ? 0 : state.hosts.has(pub) ? 1 : 2);

function standings() {
  return [...state.players.values()].filter(p => p.games > 0)
    .sort((a, b) => b.wins - a.wins || (b.wins / b.games) - (a.wins / a.games) || a.losses - b.losses || a.name.localeCompare(b.name));
}

// Rank with ties: same wins, win rate and losses share a place (1, 1, 3...).
function ranked(rows) {
  let rank = 0;
  return rows.map((p, i) => {
    const prev = rows[i - 1];
    if (!prev || prev.wins !== p.wins || prev.losses !== p.losses || prev.games !== p.games) rank = i + 1;
    return { p, rank };
  });
}
const ORD = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 >> 3 ^ 1) && n % 10] || 'th');
function placeIcon(rank) {
  if (rank > 5) return '';
  const label = `${ORD(rank)} place`;
  if (rank <= 3) {
    const cls = ['gold', 'silver', 'bronze'][rank - 1];
    return `<svg class="place ${cls}" viewBox="0 0 24 24" role="img" aria-label="${label}"><title>${label}</title>
      <path d="M7 3.5h10v5.2a5 5 0 0 1-10 0V3.5Z" fill="currentColor"/>
      <path d="M7 5.5H4.5a3 3 0 0 0 3.3 3.6M17 5.5h2.5a3 3 0 0 1-3.3 3.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M10.6 13.4h2.8l.5 3.4h-3.8l.5-3.4Z" fill="currentColor"/>
      <rect x="7.5" y="17.6" width="9" height="2.9" rx="1" fill="currentColor"/>
      <path d="M9.4 5.6v2.6a2.6 2.6 0 0 0 1.4 2.3" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1.3" stroke-linecap="round"/></svg>`;
  }
  return `<svg class="place medal" viewBox="0 0 24 24" role="img" aria-label="${label}"><title>${label}</title>
    <path d="M8 2.5h3l1.6 5.2-2.8 1.2L8 2.5ZM16 2.5h-3l-1.6 5.2 2.8 1.2L16 2.5Z" fill="currentColor" opacity=".55"/>
    <circle cx="12" cy="14.5" r="6" fill="currentColor"/>
    <text x="12" y="17.6" text-anchor="middle" font-size="8.5" font-weight="800" fill="#0B1120" font-family="Figtree, sans-serif">${rank}</text></svg>`;
}

function standingsTable(rows) {
  return `<table class="table standings"><thead><tr><th scope="col">Player</th><th class="ic" scope="col"><span class="sr">Place</span></th><th class="n" scope="col">Games</th><th class="n" scope="col">Won</th><th class="n" scope="col">Lost</th></tr></thead>
    <tbody>${ranked(rows).map(({ p, rank }) => `<tr class="${rank <= 3 ? 'top' : ''}"><td class="pl">${esc(p.name)}</td><td class="ic">${placeIcon(rank)}</td><td class="n">${p.games}</td><td class="n">${p.wins}</td><td class="n">${p.losses}</td></tr>`).join('')}</tbody></table>`;
}

function tResults() {
  const rows = standings();
  const done = state.order.map(id => state.matches.get(id)).filter(m => m.status === 'done').reverse();
  const host = isHost();
  let out = `<h2>Standings</h2>`;
  out += rows.length ? standingsTable(rows) : `<div class="empty"><p>Results show up here after the first game.</p></div>`;
  if (done.length) {
    out += `<div class="section-head" style="margin-top:12px"><h2>Games played</h2><span class="small muted">${done.length}</span></div>
      <div class="list">${done.map(m => {
        const w = m.winner, l = w === 'A' ? 'B' : 'A';
        const c = state.courts.find(c => c.id === m.court);
        const sc = m.score.A || m.score.B ? `, ${m.score[w]}–${m.score[l]}` : '';
        const tag = host ? 'button' : 'div';
        return `<${tag} class="list-row" ${host ? `data-act="fix" data-m="${esc(m.id)}"` : ''}><div class="grow"><div class="title">${esc(teamNames(m, w))} beat ${esc(teamNames(m, l))}</div>
          <div class="sub">${esc(c ? E.courtLabel(c) : '')}${sc}, ${time(m.endT)}${m.fixed ? ', corrected' : ''}</div></div>${host ? `<span class="trail">${I.chev}</span>` : ''}</${tag}>`;
      }).join('')}</div>`;
  }
  return out;
}

function vEnded() {
  const rows = state ? standings() : [];
  const auto = state?.closedBy === 'auto';
  return `<div class="screen ended">
    ${brand()}
    ${hero('hero:end')}
    <div class="intro"><h1>That’s a wrap</h1><p class="lead">${esc(state?.meta.name || '')} ${auto ? 'closed automatically after 12 hours' : 'has ended'}. Thanks for playing.</p></div>
    ${rows.length ? `<div class="section"><h2>Final standings</h2>${standingsTable(rows)}</div>` : ''}
    <button class="btn btn-primary btn-big btn-block" data-act="done">Done</button>
    ${credit()}
  </div>`;
}

// ---------- sheets ----------
function openSheet(title, body, onOpen) {
  $sheet.innerHTML = `<div class="sheet-backdrop" data-act="close-sheet"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sheet-head"><h2>${esc(title)}</h2><button class="icon-btn" data-act="close-sheet" aria-label="Close">${I.close}</button></div>${body}</div>`;
  $toast.innerHTML = '';
  $sheet.querySelector('.sheet').scrollTop = 0;
  onOpen?.($sheet);
}
function closeSheet() { $sheet.innerHTML = ''; }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $sheet.innerHTML) closeSheet(); });

const opt = (group, v, cur, t, d) => `<button type="button" class="opt" data-act="opt" data-group="${group}" data-v="${v}" aria-pressed="${v === cur}"><span class="dot"></span><span><span class="t">${t}</span><br><span class="d">${d}</span></span></button>`;

function settingsSheet() {
  const host = isHost();
  const st = state.settings;
  let body = `<form class="form" data-form="settings">`;
  if (host) {
    body += `<div class="field"><span class="label">After each game</span><div class="opt-group">
        ${opt('afterGame', 'rotate', st.afterGame, 'Everyone rotates', 'All players go back in line. Fairest when lots of people are waiting.')}
        ${opt('afterGame', 'winnersStay', st.afterGame, 'Winners stay', 'Winners hold the court and take on the next challengers.')}
      </div></div>
      <div class="field" data-show="winnersStay" ${st.afterGame === 'winnersStay' ? '' : 'hidden'}><span class="label" id="ms-l">Most wins in a row before rotating off</span>
        <div class="row"><div class="stepper" role="group" aria-labelledby="ms-l"><button type="button" data-act="ms-dec" aria-label="Fewer">−</button><output class="num" id="ms-out">${st.maxStays || 'No limit'}</output><button type="button" data-act="ms-inc" aria-label="More">+</button></div></div></div>
      <div class="field"><span class="label">Not enough players for doubles</span><div class="opt-group">
        ${opt('shortHanded', 'wait', st.shortHanded, 'Wait for four', 'The court stays open until four players are free.')}
        ${opt('shortHanded', 'singles', st.shortHanded, 'Play singles meanwhile', 'Two free players start a singles game on that court.')}
      </div></div>`;
  }
  if (canInstall()) body += `<div class="install-card"><img src="assets/icon-192.png" alt="" width="48" height="48"><div class="grow"><div class="title">Install Picka-Picka</div><div class="sub">Opens full screen from your home screen.</div></div>${installButton('btn btn-sm')}</div>`;
  body += `<div class="field"><label for="s-name">Your name</label><input class="input" id="s-name" name="name" maxlength="28" required value="${esc(me.name)}"></div>
    <div class="sheet-actions">${host ? `<button type="button" class="btn btn-danger spacer" data-act="end-ask">End game</button>` : `<button type="button" class="btn btn-danger spacer" data-act="leave-ask">Leave game</button>`}
    <button class="btn btn-primary" type="submit">Save</button></div>
    ${host ? `<button type="button" class="btn btn-quiet btn-sm" data-act="leave-ask" style="justify-self:start">Leave on this phone only</button>` : ''}
    ${credit()}
  </form>`;
  openSheet(host ? 'Game settings' : 'Settings', body, root => { root._draft = { ...st }; });
}

function courtSheet(id) {
  const c = state.courts.find(c => c.id === id); if (!c) return;
  const m = E.liveOn(state, id);
  openSheet(E.courtLabel(c), `<form class="form" data-form="court" data-id="${esc(id)}">
    <div class="field"><label for="ct-name">Court name <span class="muted">(optional)</span></label><input class="input" id="ct-name" name="name" maxlength="24" value="${esc(c.name)}" placeholder="Court ${c.n}"></div>
    <div class="field"><span class="label">Game type</span><div class="seg">${seg('cfmt', [['doubles', 'Doubles'], ['singles', 'Singles']], c.format)}</div>
      ${m ? '<p class="hint">Changes apply from the next game on this court.</p>' : ''}</div>
    <div class="field"><span class="label">Next players on this court</span><div class="seg">${seg('chold', [['auto', 'Auto-pick'], ['hold', 'I’ll pick']], c.hold ? 'hold' : 'auto')}</div>
      <p class="hint">${c.hold ? 'After each game, this court waits for a host to choose.' : 'After each game, the app picks the next fair game right away.'}</p></div>
    ${m ? `<button type="button" class="btn btn-quiet" data-act="cancel-match" data-m="${esc(m.id)}" style="justify-self:start">Cancel the current game</button>` : ''}
    <div class="sheet-actions">${c.active ? `<button type="button" class="btn btn-danger spacer" data-act="court-remove" data-id="${esc(id)}">Close court</button>` : `<button type="button" class="btn spacer" data-act="court-restore" data-id="${esc(id)}">Reopen court</button>`}
    <button class="btn btn-primary" type="submit">Save</button></div>
  </form>`, root => { root._draft = { cfmt: c.format, chold: c.hold ? 'hold' : 'auto' }; });
}

function playerSheet(id) {
  const p = state.players.get(id); if (!p) return;
  openSheet(p.name, `<form class="form" data-form="player" data-id="${esc(id)}">
    <div class="field"><label for="pe-name">Name</label><input class="input" id="pe-name" name="name" maxlength="28" required value="${esc(p.name)}"></div>
    <div class="field"><label for="pe-skill">Skill level</label><select class="select" id="pe-skill" name="skill">${E.SKILLS.map(s => `<option value="${s.v}" ${s.v === p.skill ? 'selected' : ''}>${s.name} (${s.dupr})</option>`).join('')}</select></div>
    <div class="field"><span class="label">Status</span><div class="opt-group">
      ${opt('status', 'active', p.status, 'Playing', 'In the rotation.')}
      ${opt('status', 'resting', p.status, 'Taking a break', 'Skipped until they come back. Keeps their stats.')}
      ${opt('status', 'left', p.status, 'Gone home', 'Out of the rotation for the rest of the game.')}
    </div>${whereIs(id) ? '<p class="hint">They finish the game they are in first.</p>' : ''}</div>
    <div class="sheet-actions"><button type="button" class="btn spacer btn-quiet" data-act="close-sheet">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div>
  </form>`, root => { root._draft = { status: p.status }; });
}

function fixSheet(mid) {
  const m = state.matches.get(mid); if (!m) return;
  const other = m.winner === 'A' ? 'B' : 'A';
  openSheet('Fix this result', `<div class="form">
    <p>Recorded: <strong>${esc(teamNames(m, m.winner))}</strong> beat ${esc(teamNames(m, other))}.</p>
    <p class="muted">Switching the winner updates everyone’s wins and losses. The games that came after stay as they are.</p>
    <div class="sheet-actions"><button class="btn btn-quiet spacer" data-act="close-sheet">Keep it</button><button class="btn btn-primary" data-act="fix-do" data-m="${esc(mid)}" data-t="${other}">${esc(teamNames(m, other))} won</button></div>
  </div>`);
}

// ---------- hand-pick players ----------
const pick = { court: null, match: null, A: [], B: [], singles: false };
function pickSheet(courtId, matchId = null) {
  const c = state.courts.find(c => c.id === courtId); if (!c) return;
  const m = matchId && state.matches.get(matchId);
  if (m) Object.assign(pick, { court: courtId, match: m.id, A: m.A.slice(), B: m.B.slice(), singles: m.A.length === 1 });
  else Object.assign(pick, { court: courtId, match: null, A: [], B: [], singles: c.format === 'singles' });
  openSheet(m ? `Switch players on ${E.courtLabel(c)}` : `Pick players for ${E.courtLabel(c)}`, '<div class="form" id="pick-body"></div>');
  renderPick();
}
function pickAvailable() {
  const chosen = new Set([...pick.A, ...pick.B]);
  const m = pick.match && state.matches.get(pick.match);
  // players taken out of the game being edited come first, so they're easy to put back
  const outOfGame = m ? [...m.A, ...m.B].filter(id => !chosen.has(id)).map(id => state.players.get(id)).filter(Boolean) : [];
  return [...outOfGame, ...E.queue(state).filter(p => !chosen.has(p.id))];
}
function renderPick() {
  const body = document.getElementById('pick-body'); if (!body || !state) return;
  const size = pick.singles ? 1 : 2;
  // drop anyone who started playing elsewhere or left while the sheet was open
  const editing = pick.match && state.matches.get(pick.match);
  if (pick.match && (!editing || editing.status !== 'live')) { closeSheet(); toast('That game just finished.'); return; }
  const free = new Set([...E.queue(state).map(p => p.id), ...(editing ? [...editing.A, ...editing.B] : [])]);
  pick.A = pick.A.filter(id => free.has(id)); pick.B = pick.B.filter(id => free.has(id));
  const full = pick.A.length === size && pick.B.length === size;
  const slot = (t, i) => {
    const id = pick[t][i], p = id && state.players.get(id);
    return p ? `<button type="button" class="slot filled" data-act="pick-remove" data-t="${t}" data-i="${i}" aria-label="Remove ${esc(p.name)}">${skillBars(p.skill)}<span class="n">${esc(p.name)}</span>${I.close}</button>`
             : `<div class="slot">Empty</div>`;
  };
  const team = t => `<div class="pick-team ${t === 'B' ? 'b' : ''}"><div class="pick-team-head"><span class="chip" aria-hidden="true">${t}</span>Team ${t}</div>${Array.from({ length: size }, (_, i) => slot(t, i)).join('')}</div>`;
  const avail = pickAvailable();
  body.innerHTML = `
    <div class="seg">${seg('pfmt', [['doubles', 'Doubles'], ['singles', 'Singles']], pick.singles ? 'singles' : 'doubles')}</div>
    <div class="pick-teams">${team('A')}${team('B')}</div>
    ${editing ? '<p class="hint" style="margin-top:-6px">Tap a player to take them out, then tap someone waiting to put them in. The score restarts at 0–0.</p>' : ''}
    <div class="pick-row">
      ${full && size === 2
        ? `<button type="button" class="btn" data-act="pick-switch">Switch partners</button>`
        : `<button type="button" class="btn" data-act="pick-random" ${avail.length && !full ? '' : 'disabled'}>Fill randomly</button>`}
      <button type="button" class="btn" data-act="pick-balance" ${full && size === 2 ? '' : 'disabled'}>Balance teams</button>
    </div>
    <div class="field"><span class="label">Tap to add${full ? '' : ` to Team ${pick.A.length < size ? 'A' : 'B'}`}</span>
      ${avail.length ? `<div class="list">${avail.map(p => `<button type="button" class="list-row" data-act="pick-add" data-id="${esc(p.id)}" ${full ? 'disabled' : ''}>
        <div class="grow"><div class="title row" style="gap:8px"><span>${esc(p.name)}</span>${skillBars(p.skill)}</div><div class="sub">${editing && [...editing.A, ...editing.B].includes(p.id) ? 'In this game now' : p.games ? `Played ${plural(p.games, 'game')}` : 'No games yet'}</div></div>
        <span class="trail">${I.plus}</span></button>`).join('')}</div>` : '<p class="muted">Everyone else is on court right now.</p>'}
    </div>
    <div class="sheet-actions"><button type="button" class="btn btn-quiet spacer" data-act="pick-clear" ${pick.A.length + pick.B.length ? '' : 'disabled'}>Clear</button>
      <button type="button" class="btn btn-primary" data-act="pick-go" ${full && (!editing || changed(editing)) ? '' : 'disabled'}>${editing ? 'Update game' : 'Start this game'}</button></div>`;
}
function changed(m) {
  const same = (x, y) => x.length === y.length && x.every(id => y.includes(id));
  return !(same(pick.A, m.A) && same(pick.B, m.B));
}
function pickAdd(id) {
  const size = pick.singles ? 1 : 2;
  // fill Team A completely first, then Team B
  if (pick.A.length < size) pick.A.push(id);
  else if (pick.B.length < size) pick.B.push(id);
}
function shuffle(a) { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [r[i], r[j]] = [r[j], r[i]]; } return r; }
function balancePick() {
  const ids = [...pick.A, ...pick.B]; if (ids.length !== 4) return;
  const sk = id => state.players.get(id)?.skill || 2;
  const [a, b, c, d] = ids;
  const options = [[[a, b], [c, d]], [[a, c], [b, d]], [[a, d], [b, c]]];
  const diff = ([A, B]) => Math.abs(sk(A[0]) + sk(A[1]) - sk(B[0]) - sk(B[1]));
  const best = options.map(o => [diff(o), o]).sort((x, y) => x[0] - y[0]);
  const ties = best.filter(o => o[0] === best[0][0]);
  [pick.A, pick.B] = ties[crypto.getRandomValues(new Uint32Array(1))[0] % ties.length][1];
}

function personSheet(pub, name) {
  const isH = state.hosts.has(pub);
  openSheet(name, `<div class="form">
    <p class="muted">${isH ? `${esc(name)} can add players, record results and keep score.` : `${esc(name)} is watching. Hosts can add players, record results and keep score.`}</p>
    ${isH ? `<button class="btn" data-act="owner-ask" data-pub="${esc(pub)}" data-name="${esc(name)}">Make main host</button>` : ''}
    <div class="sheet-actions">${isH ? `<button class="btn btn-danger spacer" data-act="host-remove" data-pub="${esc(pub)}">Remove as host</button>` : '<span class="spacer"></span>'}
    ${isH ? '' : `<button class="btn btn-primary" data-act="host-add" data-pub="${esc(pub)}" data-name="${esc(name)}">Make host</button>`}</div>
  </div>`);
}

function confirmSheet(title, text, act, label, extra = '') {
  openSheet(title, `<div class="form"><p class="muted">${text}</p>
    <div class="sheet-actions"><button class="btn btn-danger spacer" data-act="${act}" ${extra}>${label}</button><button class="btn btn-primary" data-act="close-sheet">Keep playing</button></div></div>`);
}

function relaySheet() {
  const custom = (LS.get('picka.relays', []) || []).join('\n');
  openSheet('Sync server', `<form class="form" data-form="relays">
    <p class="muted">Phones sync through Gun relay servers. The built-in ones are free community relays. For game night, a relay you run yourself is the most reliable.</p>
    <div class="field"><label for="r-list">Your relay URLs</label><textarea class="input" id="r-list" name="list" rows="3" placeholder="https://your-relay.onrender.com/gun" style="resize:vertical">${esc(custom)}</textarea>
    <p class="hint">One per line. Invite links you share include these, so everyone ends up on the same relay.</p></div>
    <p class="small muted">${ui.peers > 0 ? `Connected to ${plural(ui.peers, 'relay')}.` : 'Not connected to any relay right now.'}</p>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn btn-primary" type="submit">Save and reload</button></div>
  </form>`);
}

async function shareLink() {
  const url = room.shareLink();
  const text = `Join ${state.meta.name} on Picka-Picka`;
  if (navigator.share) { try { await navigator.share({ title: 'Picka-Picka', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  copy(url);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Invite link copied'); }
  catch { openSheet('Invite link', `<div class="form"><p class="muted">Copy this link and send it to your group.</p><input class="input" readonly value="${esc(text)}" onfocus="this.select()"></div>`); }
}

// ---------- toast ----------
function toast(msg, action) {
  $toast.innerHTML = '';
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span class="grow">${esc(msg)}</span>${action ? `<button class="btn btn-sm">${esc(action.label)}</button>` : ''}`;
  if (action) el.querySelector('button').onclick = () => { el.remove(); action.run(); };
  $toast.appendChild(el);
  setTimeout(() => el.remove(), action ? 6500 : 3200);
}

// ---------- roster ----------
function remember(name, skill) {
  const list = (LS.get('picka.roster', []) || []).filter(r => r.name.toLowerCase() !== name.toLowerCase());
  list.unshift({ name, skill });
  LS.set('picka.roster', list.slice(0, 80));
  LS.set('picka.lastSkill', skill);
}
function addPlayer(name, skill) {
  name = name.replace(/\s+/g, ' ').trim();
  if (!name) return;
  const dup = [...state.players.values()].find(p => p.name.toLowerCase() === name.toLowerCase());
  if (dup) {
    if (dup.status !== 'active') { send('player.status', { id: dup.id, status: 'active' }); toast(`${dup.name} is back in the line`); }
    else toast(`${dup.name} is already in`);
    return;
  }
  send('player.add', { id: S.uid('p'), name, skill });
  remember(name, skill);
  toast(`${name} added${state.started ? ' to the line' : ''}`);
}

// ---------- events ----------
const actions = {
  'go-create': () => go('create', { busy: false }),
  'go-lobby': () => go('lobby'),
  'edit-name': () => go('name'),
  'relays': (el, e) => { e.preventDefault(); relaySheet(); },
  'pick-room': el => { const r = ui.lobby.find(r => r.id === el.dataset.id); go('join', { pending: r, busy: false }); },
  'courts-dec': () => { ui.createCourts = Math.max(1, ui.createCourts - 1); render(); },
  'courts-inc': () => { ui.createCourts = Math.min(12, ui.createCourts + 1); render(); },
  'seg': el => {
    const g = el.dataset.seg, v = el.dataset.v;
    if (g === 'fmt') { ui.createFormat = v; render(); return; }
    if (g === 'after') { ui.createAfter = v; render(); return; }
    if (g === 'pfmt') { pick.singles = v === 'singles'; pick.A = pick.A.slice(0, pick.singles ? 1 : 2); pick.B = pick.B.slice(0, pick.singles ? 1 : 2); renderPick(); return; }
    const root = $sheet.firstElementChild?.nextElementSibling || $sheet;
    $sheet._draft = { ...($sheet._draft || {}), [g]: v };
    el.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === el)));
  },
  'opt': el => {
    const g = el.dataset.group, v = el.dataset.v;
    $sheet._draft = { ...($sheet._draft || {}), [g]: v };
    el.parentElement.querySelectorAll('.opt').forEach(b => b.setAttribute('aria-pressed', String(b === el)));
    const show = $sheet.querySelector('[data-show]');
    if (g === 'afterGame' && show) show.hidden = v !== 'winnersStay';
  },
  'ms-dec': () => { const d = $sheet._draft; d.maxStays = Math.max(0, (d.maxStays ?? 2) - 1); $sheet.querySelector('#ms-out').textContent = d.maxStays || 'No limit'; },
  'ms-inc': () => { const d = $sheet._draft; d.maxStays = Math.min(9, (d.maxStays ?? 2) + 1); $sheet.querySelector('#ms-out').textContent = d.maxStays || 'No limit'; },
  'tab': el => { ui.tab = el.dataset.tab; render(); window.scrollTo(0, 0); },
  'start': () => { send('session.start'); toast('Games are on. Have fun!'); },
  'add-court': () => { const n = state.courts.length + 1; send('courts.add', { id: S.uid('c'), name: '', format: state.courts.at(-1)?.format || 'doubles' }); toast(`Court ${n} added`); },
  'court-menu': el => courtSheet(el.dataset.id),
  'court-remove': el => { send('courts.remove', { id: el.dataset.id }); closeSheet(); toast(E.liveOn(state, el.dataset.id) ? 'Court closes after this game' : 'Court closed'); },
  'court-restore': el => { send('courts.restore', { id: el.dataset.id }); closeSheet(); },
  'cancel-match': el => { send('match.cancel', { match: el.dataset.m }); closeSheet(); toast('Game cancelled. Those players are back in line.'); },
  'score': el => { send('match.score', { match: el.dataset.m, team: el.dataset.t, delta: +el.dataset.d }); },
  'won': el => {
    const m = state.matches.get(el.dataset.m); if (!m) return;
    const t = el.dataset.t, other = t === 'A' ? 'B' : 'A';
    celebrate('court:' + m.id, t);
    send('match.result', { match: m.id, winner: t });
    toast(`${teamNames(m, t)} won`, { label: 'Wrong team', run: () => send('match.fix', { match: m.id, winner: other }) });
  },
  'fix': el => fixSheet(el.dataset.m),
  'fix-do': el => { send('match.fix', { match: el.dataset.m, winner: el.dataset.t }); closeSheet(); toast('Result fixed'); },
  'status': el => send('player.status', { id: el.dataset.id, status: el.dataset.s }),
  'edit-player': el => playerSheet(el.dataset.id),
  'add-regular': el => addPlayer(el.dataset.name, +el.dataset.skill || 2),
  'person': el => personSheet(el.dataset.pub, el.dataset.name),
  'host-add': el => { send('host.add', { pub: el.dataset.pub, name: el.dataset.name }); closeSheet(); toast(`${el.dataset.name} is now a host`); },
  'host-remove': el => { send('host.remove', { pub: el.dataset.pub }); closeSheet(); },
  'owner-ask': el => confirmSheet('Hand over main host?', `${esc(el.dataset.name)} becomes the main host and can choose hosts. You stay a host.`, 'owner-do', 'Make main host', `data-pub="${esc(el.dataset.pub)}" data-name="${esc(el.dataset.name)}"`),
  'owner-do': el => { send('owner.transfer', { pub: el.dataset.pub, name: el.dataset.name }); closeSheet(); },
  'share': () => shareLink(),
  'copy-link': () => copy(room.shareLink()),
  'copy-code': async () => { try { await navigator.clipboard.writeText(state.meta.id); toast('Room code copied'); } catch { toast(`Room code: ${state.meta.id}`); } },
  'settings': () => settingsSheet(),
  'end-ask': () => confirmSheet('End the game for everyone?', 'Everyone sees the final standings and the room closes. This can\u2019t be undone.', 'end-do', 'End game'),
  'end-do': () => { send('session.end'); S.closeLobby(state.meta); closeSheet(); },
  'leave-ask': () => confirmSheet('Leave this game?', isHost() ? 'The game keeps going for everyone else. You can come back with the invite link.' : 'You can come back any time with the invite link or the password.', 'leave-do', 'Leave'),
  'leave-do': () => leaveRoom(),
  'done': () => leaveRoom(),
  'close-sheet': () => closeSheet(),
  'pick': el => pickSheet(el.dataset.id),
  'autofill': el => { send('courts.autofill', { id: el.dataset.id }); },
  'pick-add': el => { pickAdd(el.dataset.id); renderPick(); },
  'pick-remove': el => { pick[el.dataset.t].splice(+el.dataset.i, 1); renderPick(); },
  'pick-clear': () => { pick.A = []; pick.B = []; renderPick(); },
  'pick-random': () => { const size = pick.singles ? 1 : 2; for (const p of shuffle(pickAvailable())) { if (pick.A.length === size && pick.B.length === size) break; pickAdd(p.id); } renderPick(); },
  'pick-balance': () => { balancePick(); renderPick(); },
  'pick-switch': () => {
    // step through the 3 ways four players can pair up
    const [w, x, y, z] = [...pick.A, ...pick.B].sort();
    const ways = [[[w, x], [y, z]], [[w, y], [x, z]], [[w, z], [x, y]]];
    const has = (t, id) => t.includes(id);
    const i = ways.findIndex(([P]) => (has(pick.A, P[0]) && has(pick.A, P[1])) || (has(pick.B, P[0]) && has(pick.B, P[1])));
    [pick.A, pick.B] = ways[(i + 1) % 3];
    renderPick();
  },
  'pick-edit': el => pickSheet(el.dataset.id, el.dataset.m),
  'pick-go': async el => {
    const c = state.courts.find(c => c.id === pick.court);
    if (pick.match) {
      const mid = pick.match, A = pick.A.slice(), B = pick.B.slice();
      await send('match.lineup', { match: mid, A, B });
      closeSheet();
      setTimeout(() => { const m = state.matches.get(mid); toast(m && m.A.join() === A.join() && m.B.join() === B.join() ? `Players updated on ${c ? E.courtLabel(c) : 'the court'}` : 'That game changed before your update. Try again.'); }, 300);
      return;
    }
    const op = await send('match.manual', { court: pick.court, A: pick.A.slice(), B: pick.B.slice() });
    closeSheet();
    setTimeout(() => {
      const ok = [...state.matches.keys()].some(k => k.includes('.' + op.id + '.'));
      toast(ok ? `Game on at ${c ? E.courtLabel(c) : 'the court'}` : 'That court or those players were just taken. Try again.');
    }, 300);
  },
  'install': () => startInstall(),
  'install-done': () => { install.installed = true; LS.set('picka.installed', true); closeSheet(); render(); },
  'copy-page': async () => { try { await navigator.clipboard.writeText(location.href); toast('Link copied. Paste it in your browser.'); } catch { toast(location.href); } },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.act];
  if (fn) fn(el, e);
});

const forms = {
  name: f => {
    const n = f.name.value.trim(); if (!n) return;
    me.name = n; LS.set('picka.name', n);
    continueAfterName();
  },
  code: f => {
    const id = f.code.value.trim().replace(/[^a-zA-Z0-9]/g, '');
    if (!id) return;
    const r = ui.lobby.find(r => r.id === id) || { id, name: 'Join game' };
    go('join', { pending: r, busy: false });
  },
  create: async f => {
    const name = f.name.value.trim(), password = f.password.value;
    if (!name || password.length < 3) { ui.error = 'Add a game name and a password of at least 3 characters.'; return render(); }
    ui.busy = true; render();
    try {
      const courtNames = Array.from({ length: ui.createCourts }, (_, i) => (document.getElementById(`c-court-${i}`)?.value || '').trim());
      const { meta, key } = await S.createRoom({ name, password, ownerName: me.name });
      await enterRoom(meta, key);
      for (const cn of courtNames) await send('courts.add', { id: S.uid('c'), name: cn, format: ui.createFormat });
      if (ui.createAfter !== 'rotate') await send('settings', { afterGame: ui.createAfter });
      ui.tab = 'players'; render();
      toast('Game created. Add your players next.');
    } catch (err) {
      ui.busy = false; ui.error = 'Something went wrong creating the game. Try again.'; render();
    }
  },
  join: async f => {
    const r = ui.pending; if (!r) return;
    ui.busy = true; ui.error = ''; render();
    const meta = await S.loadMeta(r.id);
    if (!meta) { ui.busy = false; ui.error = "Couldn’t find that game. Check the code and your connection."; return render(); }
    if (Date.now() - meta.created > E.ROOM_TTL) { ui.busy = false; ui.error = 'That game has already ended.'; return render(); }
    const key = await S.checkPassword(meta, document.getElementById('j-pass')?.value || '');
    if (!key) { ui.busy = false; ui.error = "That password doesn’t match."; return render(); }
    ui.busy = false;
    enterRoom(meta, key);
  },
  'add-player': f => {
    const name = f.name.value, skill = +f.skill.value;
    addPlayer(name, skill);
    f.name.value = '';
    f.name.focus();
  },
  settings: f => {
    const d = $sheet._draft || {};
    if (isHost()) {
      const st = state.settings, patch = {};
      for (const k of ['afterGame', 'shortHanded', 'maxStays']) if (d[k] !== undefined && d[k] !== st[k]) patch[k] = d[k];
      if (Object.keys(patch).length) send('settings', patch);
    }
    const n = f.name.value.trim();
    if (n && n !== me.name) { me.name = n; LS.set('picka.name', n); room?.setName(n); }
    closeSheet(); toast('Saved');
  },
  court: f => {
    const id = f.dataset.id, c = state.courts.find(c => c.id === id); if (!c) return;
    const d = $sheet._draft || {};
    const name = f.name.value.trim();
    if (name !== c.name) send('courts.rename', { id, name });
    if (d.cfmt && d.cfmt !== c.format) send('courts.format', { id, format: d.cfmt });
    if (d.chold && (d.chold === 'hold') !== !!c.hold) send('courts.hold', { id, hold: d.chold === 'hold' });
    closeSheet();
  },
  player: f => {
    const id = f.dataset.id, p = state.players.get(id); if (!p) return;
    const d = $sheet._draft || {};
    const name = f.name.value.trim(), skill = +f.skill.value;
    if (name !== p.name || skill !== p.skill) { send('player.edit', { id, name, skill }); remember(name, skill); }
    if (d.status && d.status !== p.status) send('player.status', { id, status: d.status });
    closeSheet();
  },
  relays: f => {
    const list = f.list.value.split(/\s+/).map(s => s.trim()).filter(s => /^https?:\/\//.test(s));
    LS.set('picka.relays', list);
    location.reload();
  },
};

document.addEventListener('input', e => {
  if (e.target.dataset?.input === 'lobby-search') { ui.lobbyQuery = e.target.value; render(); }
});

document.addEventListener('submit', e => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  forms[f.dataset.form]?.(f);
});

boot();
