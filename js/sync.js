// Sync layer on top of Gun.js + SEA.
// - Each device has its own key pair (stored locally) that signs everything it writes.
// - Each room has a secret key derived from its password. Ops and presence are
//   encrypted with it, so the relay and strangers only see noise.
// - The invite link carries the room key itself, so link holders skip the password.
import { ROOT, DEFAULT_PEERS, PRIMARY_RELAY, KEEP_AWAKE_MS } from './config.js';

const SEA = () => window.Gun.SEA;
const LS = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
export { LS };

const rand = (n = 12) => {
  const a = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(a, b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
};
export const uid = (p = '') => p + Date.now().toString(36) + rand(6);

export function peers() {
  const custom = LS.get('picka.relays', []);
  return [...new Set([...(custom || []), ...DEFAULT_PEERS])];
}

let gun = null;
const hiHooks = new Set();
export function onPeerConnect(fn) { hiHooks.add(fn); return () => hiHooks.delete(fn); }
export function getGun(extraPeers = []) {
  if (!gun) {
    const list = [...new Set([...extraPeers, ...peers()])];
    wake(list);
    gun = window.Gun({ peers: list, localStorage: true });
    gun.on('hi', () => { for (const fn of hiHooks) setTimeout(fn, 400 + Math.random() * 1200); });
  } else if (extraPeers.length) { wake(extraPeers); gun.opt({ peers: extraPeers }); }
  return gun;
}
// Ping our own relay every 10 minutes while the app is open (Render sleeps after 15 idle minutes).
// Round-the-clock pings come from .github/workflows/keep-awake.yml.
let keepAwakeTimer = null;
export function startKeepAwake() {
  const own = [PRIMARY_RELAY, ...(LS.get('picka.relays', []) || [])].filter(Boolean);
  if (!own.length || keepAwakeTimer) return;
  keepAwakeTimer = setInterval(() => wake(own), KEEP_AWAKE_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(own); });
}
// A sleeping free server (Render) wakes on the first HTTP request, so knock on each relay's door.
function wake(list) {
  for (const url of list) { try { fetch(url.replace(/\/gun\/?$/, '/'), { mode: 'no-cors', cache: 'no-store' }).catch(() => {}); } catch {} }
}
export function addPeers(list) { if (gun && list?.length) gun.opt({ peers: list }); }

export function connectedPeers() {
  if (!gun) return 0;
  const p = gun.back('opt.peers') || {};
  return Object.values(p).filter(x => x && x.wire && x.wire.readyState === 1).length;
}

export async function identity() {
  let pair = LS.get('picka.pair');
  if (!pair || !pair.pub) { pair = await SEA().pair(); LS.set('picka.pair', pair); }
  return pair;
}

async function sha(str) {
  const h = await SEA().work(str, null, null, { name: 'SHA-256' });
  return h;
}
async function roomIdFrom(pub, nonce) {
  const h = await sha(pub + '|' + nonce);
  return h.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10);
}
export async function deriveKey(password, salt) { return SEA().work(String(password), salt); }
async function checkFor(key) { return sha('picka-check|' + key); }

function parseSigned(sig) {
  try {
    const raw = typeof sig === 'string' ? JSON.parse(sig.slice(3)) : sig;
    const m = typeof raw.m === 'string' ? JSON.parse(raw.m) : raw.m;
    return m;
  } catch { return null; }
}
async function verify(sig, pub) {
  const m = await SEA().verify(sig, pub);
  if (m === undefined || m === false) return null;
  return typeof m === 'string' ? (() => { try { return JSON.parse(m); } catch { return null; } })() : m;
}

const roomNode = id => getGun().get(ROOT).get('rooms').get(id);

// ---------- rooms ----------
export async function createRoom({ name, password, ownerName }) {
  const pair = await identity();
  const nonce = rand(16);
  const id = await roomIdFrom(pair.pub, nonce);
  const salt = rand(16);
  const key = await deriveKey(password, salt);
  const meta = { v: 2, id, name, created: Date.now(), owner: pair.pub, ownerName, nonce, salt, check: await checkFor(key) };
  const signed = await SEA().sign(JSON.stringify(meta), pair);
  roomNode(id).get('meta').put(signed);
  meta._signed = signed;
  putLobby(meta, false);
  return { meta, key };
}

export function loadMeta(id, timeout = 9000) {
  return new Promise(resolve => {
    let done = false;
    const finish = v => { if (!done) { done = true; resolve(v); } };
    const ref = roomNode(id).get('meta');
    ref.on(async signed => {
      if (done || typeof signed !== 'string') return;
      const m = parseSigned(signed);
      if (!m || m.id !== id) return;
      const ok = await verify(signed, m.owner);
      if (!ok) return;
      if ((await roomIdFrom(ok.owner, ok.nonce)) !== id) return;
      ref.off();
      ok._signed = signed;
      finish(ok);
    });
    setTimeout(() => { ref.off(); finish(null); }, timeout);
  });
}

export async function checkPassword(meta, password) {
  const key = await deriveKey(password, meta.salt);
  return (await checkFor(key)) === meta.check ? key : null;
}
export async function checkKey(meta, key) { return (await checkFor(key)) === meta.check; }

// ---------- lobby ----------
export function watchLobby(cb) {
  const rooms = new Map();
  const ref = getGun().get(ROOT).get('lobby');
  ref.map().on((v, k) => {
    if (typeof v !== 'string') return;
    try { const r = JSON.parse(v); if (r.id === k) { rooms.set(k, r); cb([...rooms.values()]); } } catch {}
  });
  return () => ref.map().off();
}
export function putLobby(meta, closed) {
  getGun().get(ROOT).get('lobby').get(meta.id).put(JSON.stringify({ id: meta.id, name: meta.name, created: meta.created, ownerName: meta.ownerName, closed: !!closed }));
}
export function closeLobby(meta) { putLobby(meta, true); }

// ---------- ops ----------
export class Room {
  constructor(meta, key, pair) {
    this.meta = meta; this.key = key; this.pair = pair;
    this.ops = new Map();
    this.presence = new Map();
    this.listeners = new Set();
    this.seen = new Map();
    this.node = roomNode(meta.id);
    this.timer = null;
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(kind) { for (const fn of this.listeners) fn(kind); }

  start(myName) {
    this.myName = myName;
    this.node.get('ops').map().on((v, k) => this.receiveOp(v, k));
    this.node.get('presence').map().on((v, k) => this.receivePresence(v, k));
    this.beat();
    this.timer = setInterval(() => this.beat(), 20000);
    // When a relay (re)connects, it may have lost everything (free servers forget on sleep),
    // so every member re-sends the encrypted ops it holds. Duplicates are ignored on arrival.
    this.offHi = onPeerConnect(() => this.republish());
    this.vis = () => { if (document.visibilityState === 'visible') this.beat(); };
    document.addEventListener('visibilitychange', this.vis);
  }
  stop() {
    this.node.get('ops').map().off();
    this.node.get('presence').map().off();
    clearInterval(this.timer);
    this.offHi?.();
    document.removeEventListener('visibilitychange', this.vis);
  }

  async receiveOp(v, k) {
    if (typeof v !== 'string' || this.seen.get(k) === v) return;
    this.seen.set(k, v);
    try {
      const box = await SEA().decrypt(v, this.key);
      if (!box || !box.sig) return;
      const m = parseSigned(box.sig);
      if (!m || !m.a) return;
      const op = await verify(box.sig, m.a);
      if (!op || op.id !== k || typeof op.t !== 'number') return;
      if (this.ops.has(k)) return;
      this.ops.set(k, op);
      this.emit('ops');
    } catch {}
  }

  async send(k, d = {}) {
    const op = { id: uid(), t: Date.now(), a: this.pair.pub, k, d };
    const sig = await SEA().sign(JSON.stringify(op), this.pair);
    const enc = await SEA().encrypt({ sig }, this.key);
    this.ops.set(op.id, op);
    this.seen.set(op.id, enc);
    this.emit('ops');
    this.node.get('ops').get(op.id).put(enc);
    return op;
  }

  async beat() {
    const p = { pub: this.pair.pub, name: this.myName, t: Date.now() };
    const sig = await SEA().sign(JSON.stringify(p), this.pair);
    const enc = await SEA().encrypt({ sig }, this.key);
    this.node.get('presence').get(this.pair.pub.slice(0, 20).replace(/[^a-zA-Z0-9]/g, '')).put(enc);
    this.presence.set(p.pub, p);
    this.emit('presence');
  }
  setName(n) { this.myName = n; this.beat(); }

  republish() {
    const now = Date.now();
    if (this.lastRepublish && now - this.lastRepublish < 5000) return;
    this.lastRepublish = now;
    if (this.meta._signed) this.node.get('meta').put(this.meta._signed);
    const ops = this.node.get('ops');
    for (const [k, v] of this.seen) if (this.ops.has(k)) ops.get(k).put(v);
    this.beat();
    this.emit('republish');
  }

  async receivePresence(v) {
    if (typeof v !== 'string') return;
    try {
      const box = await SEA().decrypt(v, this.key);
      if (!box || !box.sig) return;
      const m = parseSigned(box.sig);
      if (!m || !m.pub) return;
      const p = await verify(box.sig, m.pub);
      if (!p) return;
      const old = this.presence.get(p.pub);
      if (old && old.t >= p.t) return;
      this.presence.set(p.pub, p);
      this.emit('presence');
    } catch {}
  }

  shareLink() {
    const payload = { i: this.meta.id, k: this.key };
    const custom = LS.get('picka.relays', []);
    if (custom?.length) payload.r = custom;
    const enc = btoa(unescape(encodeURIComponent(JSON.stringify(payload)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `${location.origin}${location.pathname}#join=${enc}`;
  }
}

export function parseJoinHash(hash) {
  const m = /#join=([A-Za-z0-9_-]+)/.exec(hash || '');
  if (!m) return null;
  try {
    const b = m[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(escape(atob(b + '==='.slice((b.length + 3) % 4)))));
  } catch { return null; }
}

// ---------- local session ----------
export const session = {
  get() { return LS.get('picka.session'); },
  set(v) { LS.set('picka.session', v); },
  clear() { LS.del('picka.session'); },
};
