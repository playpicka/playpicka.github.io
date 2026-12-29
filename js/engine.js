// Picka-Picka match engine.
// The whole game is an append-only list of signed operations ("ops").
// Every device replays the same ops in the same order through reduce(),
// so all hosts and watchers end up with the same courts, queue and matches
// without anyone being the server.

export const SKILLS = [
  { v: 1, name: 'Newbie', dupr: '2.0–2.5' },
  { v: 2, name: 'Casual', dupr: '3.0' },
  { v: 3, name: 'Solid', dupr: '3.5' },
  { v: 4, name: 'Sharp', dupr: '4.0+' },
];
export const ROOM_TTL = 12 * 60 * 60 * 1000;

const HOST_OPS = new Set([
  'courts.add', 'courts.rename', 'courts.format', 'courts.remove', 'courts.restore', 'courts.hold', 'courts.autofill', 'match.manual', 'match.lineup',
  'player.add', 'player.edit', 'player.status',
  'session.start', 'session.end', 'settings',
  'match.result', 'match.fix', 'match.cancel', 'match.score',
]);
const OWNER_OPS = new Set(['host.add', 'host.remove', 'owner.transfer']);

export function sortOps(ops) {
  return ops.slice().sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function reduce(meta, ops, now = Date.now()) {
  const s = {
    meta,
    owner: meta.owner,
    hosts: new Map([[meta.owner, meta.ownerName || 'Host']]),
    started: false,
    closed: false,
    closedAt: null,
    closedBy: null,
    settings: { afterGame: 'rotate', maxStays: 2, shortHanded: 'wait' },
    courts: [],
    players: new Map(),
    matches: new Map(),
    order: [],
    feed: [],
    seq: 0,
  };
  for (const op of sortOps(ops)) {
    if (s.closed) break;
    if (meta.created + ROOM_TTL < op.t) break;
    apply(s, op);
  }
  if (!s.closed && now - meta.created > ROOM_TTL) {
    s.closed = true;
    s.closedAt = meta.created + ROOM_TTL;
    s.closedBy = 'auto';
  }
  return s;
}

export function canRun(s, pub, kind) {
  if (OWNER_OPS.has(kind)) return pub === s.owner;
  if (HOST_OPS.has(kind)) return s.hosts.has(pub);
  return false;
}

function apply(s, op) {
  const d = op.d || {};
  if (!canRun(s, op.a, op.k)) return;
  s.seq++;
  switch (op.k) {
    case 'host.add':
      if (d.pub) s.hosts.set(d.pub, d.name || 'Host');
      break;
    case 'host.remove':
      if (d.pub && d.pub !== s.owner) s.hosts.delete(d.pub);
      break;
    case 'owner.transfer':
      if (d.pub) { s.hosts.set(d.pub, d.name || s.hosts.get(d.pub) || 'Host'); s.owner = d.pub; }
      break;

    case 'courts.add': {
      if (!d.id || s.courts.some(c => c.id === d.id)) break;
      s.courts.push({ id: d.id, name: clean(d.name, 24), format: d.format === 'singles' ? 'singles' : 'doubles', active: true, hold: false, n: s.courts.length + 1 });
      fill(s, op);
      break;
    }
    case 'courts.rename': {
      const c = court(s, d.id); if (c) c.name = clean(d.name, 24);
      break;
    }
    case 'courts.format': {
      const c = court(s, d.id); if (!c) break;
      c.format = d.format === 'singles' ? 'singles' : 'doubles';
      fill(s, op);
      break;
    }
    case 'courts.remove': {
      const c = court(s, d.id); if (c) c.active = false;
      break;
    }
    case 'courts.hold': {
      // hold = the hosts pick this court's next players themselves
      const c = court(s, d.id); if (!c) break;
      c.hold = !!d.hold;
      if (!c.hold) fill(s, op);
      break;
    }
    case 'courts.autofill': {
      // one-off fair pick for a single court (works before Start and on held courts)
      const c = court(s, d.id); if (!c || !c.active || liveOn(s, c.id)) break;
      fillCourt(s, op, c);
      break;
    }
    case 'match.manual': {
      // hand-picked lineup: d.A and d.B are player ids (1v1 or 2v2)
      const c = court(s, d.court); if (!c || !c.active || liveOn(s, c.id)) break;
      const A = Array.isArray(d.A) ? d.A.slice(0, 2) : [], B = Array.isArray(d.B) ? d.B.slice(0, 2) : [];
      if (!A.length || A.length !== B.length) break;
      const all = [...A, ...B], busy = busyIds(s);
      if (new Set(all).size !== all.length) break;
      if (!all.every(id => s.players.get(id)?.status === 'active' && !busy.has(id))) break;
      makeMatch(s, op, c, A, B, { manual: true });
      break;
    }
    case 'match.lineup': {
      // change who is playing in a game that's already on court (switch partners, swap someone in)
      const m = s.matches.get(d.match); if (!m || m.status !== 'live') break;
      const A = Array.isArray(d.A) ? d.A.slice(0, 2) : [], B = Array.isArray(d.B) ? d.B.slice(0, 2) : [];
      if (!A.length || A.length !== B.length) break;
      const all = [...A, ...B];
      if (new Set(all).size !== all.length) break;
      const mine = new Set([...m.A, ...m.B]), busy = busyIds(s);
      if (!all.every(id => s.players.get(id)?.status === 'active' || mine.has(id))) break;
      if (!all.every(id => mine.has(id) || !busy.has(id))) break;
      const same = (x, y) => x.length === y.length && x.every(id => y.includes(id));
      if (same(A, m.A) && same(B, m.B)) break;
      m.A = A; m.B = B;
      m.format = A.length === 1 ? 'singles' : 'doubles';
      const c = court(s, m.court);
      m.short = !!c && c.format === 'doubles' && A.length === 1;
      m.score = { A: 0, B: 0 };
      m.stays = 0;
      m.edited = true;
      fill(s, op);   // anyone swapped out is free again; another empty court may now fill
      break;
    }
    case 'courts.restore': {
      const c = court(s, d.id); if (c) { c.active = true; fill(s, op); }
      break;
    }

    case 'player.add': {
      if (!d.id || s.players.has(d.id)) break;
      const name = clean(d.name, 28);
      if (!name) break;
      const p = {
        id: d.id, name, skill: skill(d.skill), status: 'active',
        joinT: op.t, joinSeq: s.seq, games: 0, wins: 0, losses: 0, offset: 0,
        lastEnd: s.seq, lastMatch: null, lastPartner: null, partners: {}, opps: {}, late: s.started,
      };
      if (s.started) p.offset = minEff(s, p.id);
      s.players.set(p.id, p);
      fill(s, op);
      break;
    }
    case 'player.edit': {
      const p = s.players.get(d.id); if (!p) break;
      if (d.name != null && clean(d.name, 28)) p.name = clean(d.name, 28);
      if (d.skill != null) p.skill = skill(d.skill);
      break;
    }
    case 'player.status': {
      const p = s.players.get(d.id); if (!p) break;
      const st = ['active', 'resting', 'left'].includes(d.status) ? d.status : 'active';
      if (st === p.status) break;
      if (st === 'active') {
        // Coming back from a break: rejoin at the back of the current round,
        // never ahead of people who have been waiting.
        const floor = minEff(s, p.id);
        if (p.games + p.offset < floor) p.offset = floor - p.games;
        p.lastEnd = s.seq;
      }
      p.status = st;
      fill(s, op);
      break;
    }

    case 'session.start':
      if (!s.started) { s.started = true; fill(s, op); }
      break;
    case 'session.end':
      s.closed = true; s.closedAt = op.t; s.closedBy = op.a;
      for (const m of liveMatches(s)) m.status = 'void';
      break;
    case 'settings': {
      if (d.afterGame === 'rotate' || d.afterGame === 'winnersStay') s.settings.afterGame = d.afterGame;
      if (Number.isFinite(d.maxStays)) s.settings.maxStays = Math.max(0, Math.min(9, d.maxStays | 0));
      if (d.shortHanded === 'wait' || d.shortHanded === 'singles') s.settings.shortHanded = d.shortHanded;
      fill(s, op);
      break;
    }

    case 'match.score': {
      const m = s.matches.get(d.match);
      if (!m || m.status !== 'live' || (d.team !== 'A' && d.team !== 'B')) break;
      const delta = d.delta > 0 ? 1 : -1;
      m.score[d.team] = Math.max(0, Math.min(99, m.score[d.team] + delta));
      break;
    }
    case 'match.result': {
      const m = s.matches.get(d.match);
      if (!m || m.status !== 'live' || (d.winner !== 'A' && d.winner !== 'B')) break;
      finish(s, m, d.winner, op);
      break;
    }
    case 'match.fix': {
      const m = s.matches.get(d.match);
      if (!m || m.status !== 'done' || (d.winner !== 'A' && d.winner !== 'B') || d.winner === m.winner) break;
      for (const id of m[m.winner]) { const p = s.players.get(id); if (p) { p.wins--; p.losses++; } }
      for (const id of m[d.winner]) { const p = s.players.get(id); if (p) { p.losses--; p.wins++; } }
      m.winner = d.winner;
      m.fixed = true;
      break;
    }
    case 'match.cancel': {
      const m = s.matches.get(d.match);
      if (!m || m.status !== 'live') break;
      m.status = 'void'; m.endT = op.t;
      fill(s, op);
      break;
    }
  }
}

// ---------- helpers ----------
function clean(v, max) { return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max); }
function skill(v) { const n = Number(v) | 0; return n >= 1 && n <= 4 ? n : 2; }
function court(s, id) { return s.courts.find(c => c.id === id); }
export function eff(p) { return p.games + p.offset; }
export function liveMatches(s) { return s.order.map(id => s.matches.get(id)).filter(m => m.status === 'live'); }
export function liveOn(s, courtId) { return liveMatches(s).find(m => m.court === courtId) || null; }
function busyIds(s) { const b = new Set(); for (const m of liveMatches(s)) for (const id of [...m.A, ...m.B]) b.add(id); return b; }

function minEff(s, exceptId) {
  let min = Infinity;
  for (const p of s.players.values()) {
    if (p.id === exceptId || p.status !== 'active') continue;
    min = Math.min(min, eff(p));
  }
  return min === Infinity ? 0 : min;
}

// The waiting line: fewest games first, then whoever has waited longest.
export function queue(s) {
  const busy = busyIds(s);
  return [...s.players.values()]
    .filter(p => p.status === 'active' && !busy.has(p.id))
    .sort((a, b) => eff(a) - eff(b) || a.lastEnd - b.lastEnd || a.joinSeq - b.joinSeq || (a.id < b.id ? -1 : 1));
}

function count(map, id) { return map[id] || 0; }

function pairCost(s, A, B) {
  const P = id => s.players.get(id);
  const sum = t => t.reduce((n, id) => n + P(id).skill, 0);
  let cost = Math.abs(sum(A) - sum(B)) * 4;
  if (A.length === 2) {
    for (const t of [A, B]) {
      const [x, y] = t;
      cost += count(P(x).partners, y) * 3;
      if (P(x).lastPartner === y) cost += 5;
    }
  } else {
    cost = Math.abs(sum(A) - sum(B)) * 3;
  }
  for (const x of A) for (const y of B) cost += count(P(x).opps, y) * (A.length === 1 ? 2 : 1);
  const all = [...A, ...B];
  const lm = P(all[0]).lastMatch;
  if (lm && all.every(id => P(id).lastMatch === lm)) cost += 6;
  return cost;
}

function bestSplit(s, group) {
  if (group.length === 2) return { A: [group[0]], B: [group[1]], cost: pairCost(s, [group[0]], [group[1]]) };
  const [a, b, c, d] = group;
  const options = [[[a, b], [c, d]], [[a, c], [b, d]], [[a, d], [b, c]]];
  let best = null;
  for (const [A, B] of options) {
    const cost = pairCost(s, A, B);
    if (!best || cost < best.cost) best = { A, B, cost };
  }
  return best;
}

function combos(arr, k) {
  const out = [];
  const rec = (start, pick) => {
    if (pick.length === k) { out.push(pick.slice()); return; }
    for (let i = start; i < arr.length; i++) { pick.push(arr[i]); rec(i + 1, pick); pick.pop(); }
  };
  rec(0, []);
  return out;
}

// Choose who plays next. Anyone with fewer games than the cut-off is guaranteed
// a spot; among people tied at the cut-off we pick the group that gives the
// most balanced, least repetitive game (with a small nudge toward longest wait).
export function pickGroup(s, need, line = queue(s)) {
  if (line.length < need) return null;
  const cut = eff(line[need - 1]);
  const must = line.filter(p => eff(p) < cut);
  const pool = line.filter(p => eff(p) === cut).slice(0, 6);
  const k = need - must.length;
  let best = null;
  for (const pick of combos(pool, k)) {
    const group = [...must, ...pick].map(p => p.id);
    const split = bestSplit(s, group);
    const wait = pick.reduce((n, p) => n + pool.indexOf(p), 0) * 0.75;
    const score = split.cost + wait;
    if (!best || score < best.score) best = { ...split, score };
  }
  return best;
}

function makeMatch(s, op, c, A, B, extra = {}) {
  const id = `${c.id}.${op.id}.${s.order.length}`;
  const m = {
    id, court: c.id, format: A.length === 1 ? 'singles' : 'doubles',
    A, B, status: 'live', winner: null, score: { A: 0, B: 0 },
    startT: op.t, endT: null, stays: 0, short: c.format === 'doubles' && A.length === 1, ...extra,
  };
  s.matches.set(id, m);
  s.order.push(id);
  return m;
}

function fillCourt(s, op, c) {
  let need = c.format === 'singles' ? 2 : 4;
  const line = queue(s);
  if (line.length < need && need === 4 && s.settings.shortHanded === 'singles') need = 2;
  if (line.length < need) return false;
  const g = pickGroup(s, need, line);
  if (g) makeMatch(s, op, c, g.A, g.B);
  return !!g;
}

function fill(s, op) {
  if (!s.started || s.closed) return;
  for (const c of s.courts) {
    if (!c.active || c.hold || liveOn(s, c.id)) continue;
    fillCourt(s, op, c);
  }
}

function finish(s, m, winner, op) {
  m.status = 'done'; m.winner = winner; m.endT = op.t;
  const loser = winner === 'A' ? 'B' : 'A';
  const end = ++s.seq;
  const all = [...m.A, ...m.B];
  for (const id of all) {
    const p = s.players.get(id); if (!p) continue;
    p.games++;
    p.lastEnd = end;
    p.lastMatch = m.id;
    if (m[winner].includes(id)) p.wins++; else p.losses++;
    const mine = m.A.includes(id) ? m.A : m.B;
    const theirs = mine === m.A ? m.B : m.A;
    p.lastPartner = null;
    for (const o of mine) if (o !== id) { p.partners[o] = count(p.partners, o) + 1; p.lastPartner = o; }
    for (const o of theirs) p.opps[o] = count(p.opps, o) + 1;
  }
  const names = t => m[t].map(id => s.players.get(id)?.name || '?').join(' & ');
  const c = court(s, m.court);
  s.feed.unshift({ t: op.t, match: m.id, text: `${names(winner)} beat ${names(loser)}`, court: c ? courtLabel(c) : '' });

  // Winners stay on court (king of the court), up to the stay limit.
  if (s.settings.afterGame === 'winnersStay' && c && c.active && !c.hold) {
    const stays = (winner === 'A' ? m.stays : 0) + 1;
    const limit = s.settings.maxStays;
    const winners = m[winner].filter(id => s.players.get(id)?.status === 'active');
    if (winners.length === m[winner].length && (limit === 0 || stays < limit)) {
      const line = queue(s).filter(p => !winners.includes(p.id));
      const n = winners.length;
      if (line.length >= n) {
        const challengers = pickChallengers(s, line, n, winners);
        makeMatch(s, op, c, winners, challengers, { stays });
      }
    }
  }
  fill(s, op);
}

function pickChallengers(s, line, n, winners) {
  const P = id => s.players.get(id);
  const wsum = winners.reduce((k, id) => k + P(id).skill, 0);
  if (n === 1) {
    const cut1 = eff(line[0]);
    const pool1 = line.filter(p => eff(p) === cut1).slice(0, 4);
    return [pool1.reduce((b, p, i) => { const c = Math.abs(p.skill - wsum) * 2 + i * 0.75; return !b || c < b.c ? { id: p.id, c } : b; }, null).id];
  }
  const cut = eff(line[1]);
  const must = line.filter(p => eff(p) < cut);
  const pool = line.filter(p => eff(p) === cut).slice(0, 6);
  let best = null;
  for (const pick of combos(pool, n - must.length)) {
    const t = [...must, ...pick].map(p => p.id);
    const [x, y] = t;
    const cost = Math.abs(P(x).skill + P(y).skill - wsum) * 2 + count(P(x).partners, y) * 3 + (P(x).lastPartner === y ? 5 : 0) + pick.reduce((k, p) => k + pool.indexOf(p), 0) * 0.75;
    if (!best || cost < best.cost) best = { t, cost };
  }
  return best.t;
}

export function courtLabel(c) { return c.name || `Court ${c.n}`; }

// Who would go on next if a court freed up right now (for the "Up next" preview).
export function preview(s) {
  const line = queue(s);
  const openCourt = s.courts.find(c => c.active && !liveOn(s, c.id));
  const need = openCourt?.format === 'singles' ? 2 : (s.courts.some(c => c.active && c.format === 'doubles') ? 4 : 2);
  const g = pickGroup(s, need, line);
  return g ? new Set([...g.A, ...g.B]) : new Set();
}
