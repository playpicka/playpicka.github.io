// Tiny animated rallies drawn on <canvas>. Purely decorative.
// One shared animation loop draws every visible court; it pauses when the
// tab is hidden and draws a still frame for people who prefer reduced motion.

const COLORS = {
  floor: '#16223A', floorFar: '#111A2D', line: 'rgba(226,234,250,0.42)', net: 'rgba(226,234,250,0.75)',
  A: '#D9F24B', Adark: '#8FA322', B: '#93C5FD', Bdark: '#4A79B8', ball: '#E8FF5A', ink: '#0B1120', spark: '#F4FF9E',
};
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const scenes = new Map();
let running = false;
let last = 0;

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash(str) { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
const easeInOut = u => u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
const lerp = (a, b, u) => a + (b - a) * u;

class Scene {
  constructor(key, opts) {
    this.key = key;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'rally-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.ctx = this.canvas.getContext('2d');
    this.rng = mulberry(hash(key));
    this.visible = false;
    this.sparks = [];
    this.configure(opts);
    this.io = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; if (this.visible) kick(); }, { rootMargin: '40px' });
    this.io.observe(this.canvas);
  }
  configure({ a = 2, b = 2, hero = false } = {}) {
    if (this.a === a && this.b === b && this.hero === hero) return;
    this.a = a; this.b = b; this.hero = hero;
    this.players = [];
    const zones = n => n === 1 ? [0.22] : [0.12, 0.33];
    zones(a).forEach((x, i) => this.players.push({ side: 'A', home: x, x, tx: x, i, swing: 0, jump: 0, bob: this.rng() * 6 }));
    zones(b).forEach((x, i) => this.players.push({ side: 'B', home: 1 - x, x: 1 - x, tx: 1 - x, i, swing: 0, jump: 0, bob: this.rng() * 6 }));
    this.shot = null;
    this.nextShot(this.players[0]);
  }
  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (w && h && (w !== this.canvas.width || h !== this.canvas.height)) { this.canvas.width = w; this.canvas.height = h; }
    this.W = this.canvas.width; this.H = this.canvas.height; this.s = this.H / (this.hero ? 112 : 86);
  }
  ground() { return this.H * 0.84; }
  handY() { return this.ground() - 15 * this.s; }

  nextShot(hitter) {
    const others = this.players.filter(p => p.side !== hitter.side);
    const recv = others[Math.floor(this.rng() * others.length)];
    const dir = hitter.side === 'A' ? 1 : -1;
    // receiver's target spot inside their half
    const zoneMin = recv.side === 'B' ? 0.58 : 0.06, zoneMax = recv.side === 'B' ? 0.94 : 0.42;
    recv.tx = lerp(zoneMin, zoneMax, this.rng());
    if (others.length === 2) {
      const mate = others.find(p => p !== recv);
      mate.tx = recv.side === 'B' ? (recv.tx > 0.76 ? 0.64 : 0.86) : (recv.tx < 0.24 ? 0.36 : 0.14);
    }
    const dink = this.rng() < 0.3;
    const reach = (recv.side === 'B' ? -1 : 1) * 0.035;
    const bounceX = lerp(0.5 + dir * 0.04, recv.tx + reach, dink ? 0.35 : 0.6 + this.rng() * 0.25);
    this.shot = {
      hitter, recv, t: 0,
      x0: hitter.x + dir * 0.035, y0: 0, xb: bounceX, x1: recv.tx + reach,
      d1: (dink ? 0.75 : 0.55) + this.rng() * 0.25, d2: 0.32 + this.rng() * 0.12,
      h1: dink ? 30 : 44 + this.rng() * 18, h2: 14 + this.rng() * 8,
      squash: 0,
    };
    recv.windup = false;
  }

  celebrate(side) { for (const p of this.players) if (p.side === side) p.jump = 1; }

  step(dt) {
    const sh = this.shot; if (!sh) return;
    sh.t += dt;
    const total = sh.d1 + sh.d2;
    // movement toward targets (slow in, slow out)
    for (const p of this.players) {
      p.x += (p.tx - p.x) * Math.min(1, dt * 4.2);
      p.swing = Math.max(0, p.swing - dt * 5);
      if (p.jump > 0) p.jump = Math.max(0, p.jump - dt * 1.6);
    }
    if (sh.t >= sh.d1 && !sh.bounced) { sh.bounced = true; sh.squash = 1; }
    sh.squash = Math.max(0, sh.squash - dt * 9);
    if (sh.t >= total - 0.16) sh.recv.windup = true;
    if (sh.t >= total) {
      sh.recv.swing = 1; sh.recv.windup = false;
      this.burst(sh.x1, sh.recv.side);
      // drift the hitter back toward home
      sh.hitter.tx = lerp(sh.hitter.tx, sh.hitter.home, 0.6);
      this.nextShot(sh.recv);
    }
    for (const k of this.sparks) { k.life -= dt; k.x += k.vx * dt; k.y += k.vy * dt; k.vy += 120 * dt; }
    this.sparks = this.sparks.filter(k => k.life > 0);
  }

  burst(xn, side) {
    const n = this.hero ? 9 : 6;
    for (let i = 0; i < n; i++) {
      const ang = (side === 'A' ? 0 : Math.PI) + (this.rng() - 0.5) * 2.2;
      const sp = 40 + this.rng() * 70;
      this.sparks.push({ x: xn * this.W, y: this.handY(), vx: Math.cos(ang) * sp * this.s / 2, vy: Math.sin(ang) * sp * this.s / 2 - 30, life: 0.22 + this.rng() * 0.18 });
    }
  }

  ballPos() {
    const sh = this.shot, W = this.W, s = this.s, hy = this.handY(), g = this.ground() - 3 * s;
    if (sh.t < sh.d1) {
      const u = sh.t / sh.d1;
      const peak = Math.min(sh.h1 * s, hy - this.H * 0.07);
      return { x: lerp(sh.x0, sh.xb, u) * W, y: lerp(hy, g, u) - peak * 4 * u * (1 - u), vx: sh.xb - sh.x0 };
    }
    const u = Math.min(1, (sh.t - sh.d1) / sh.d2);
    return { x: lerp(sh.xb, sh.x1, u) * W, y: lerp(g, hy, u) - sh.h2 * s * 4 * u * (1 - u), vx: sh.x1 - sh.xb };
  }

  draw(time) {
    const { ctx, W, H, s } = this; if (!W) return;
    const gy = this.ground();
    ctx.clearRect(0, 0, W, H);
    // floor
    const grad = ctx.createLinearGradient(0, gy - 6 * s, 0, H);
    grad.addColorStop(0, COLORS.floorFar); grad.addColorStop(0.35, COLORS.floor); grad.addColorStop(1, COLORS.floor);
    ctx.fillStyle = grad; ctx.fillRect(0, gy - 4 * s, W, H - gy + 4 * s);
    ctx.strokeStyle = COLORS.line; ctx.lineWidth = Math.max(1, s * 0.8);
    ctx.beginPath(); ctx.moveTo(W * 0.03, gy); ctx.lineTo(W * 0.97, gy); ctx.stroke();
    // kitchen lines
    ctx.lineWidth = Math.max(1, s * 0.6);
    for (const x of [0.03, 0.34, 0.66, 0.97]) { ctx.beginPath(); ctx.moveTo(W * x, gy - 2 * s); ctx.lineTo(W * x, gy + 4 * s); ctx.stroke(); }
    // net
    const nx = W / 2, nTop = gy - 22 * s;
    ctx.fillStyle = 'rgba(226,234,250,0.10)'; ctx.fillRect(nx - 1.5 * s, nTop, 3 * s, gy - nTop);
    ctx.strokeStyle = COLORS.net; ctx.lineWidth = Math.max(1, s * 1.1);
    ctx.beginPath(); ctx.moveTo(nx, gy); ctx.lineTo(nx, nTop); ctx.stroke();
    ctx.lineWidth = Math.max(1, s * 1.8); ctx.beginPath(); ctx.moveTo(nx - 2 * s, nTop); ctx.lineTo(nx + 2 * s, nTop); ctx.stroke();

    const b = this.ballPos();
    // ball shadow
    const hgt = Math.max(0, (gy - b.y) / (60 * s));
    ctx.fillStyle = `rgba(0,0,0,${0.35 - Math.min(0.25, hgt * 0.25)})`;
    ctx.beginPath(); ctx.ellipse(b.x, gy + 1.5 * s, (4 - Math.min(2, hgt * 2)) * s, 1.3 * s, 0, 0, Math.PI * 2); ctx.fill();

    for (const p of this.players) this.drawPlayer(p, time);

    // sparks
    for (const k of this.sparks) {
      ctx.strokeStyle = COLORS.spark; ctx.globalAlpha = Math.min(1, k.life * 4); ctx.lineWidth = Math.max(1, s * 0.9);
      ctx.beginPath(); ctx.moveTo(k.x, k.y); ctx.lineTo(k.x - k.vx * 0.03, k.y - k.vy * 0.03); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // ball with squash & stretch
    const sq = this.shot.squash;
    const r = (this.hero ? 4.2 : 3.6) * s;
    ctx.save(); ctx.translate(b.x, b.y);
    ctx.scale(1 + sq * 0.45, 1 - sq * 0.4);
    ctx.fillStyle = COLORS.ball; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(11,17,32,0.55)';
    const spin = time * 9 * Math.sign(b.vx || 1);
    for (let i = 0; i < 3; i++) { const a = spin + i * 2.1; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r * 0.16, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }

  drawPlayer(p, time) {
    const { ctx, s, W } = this;
    const gy = this.ground();
    const face = p.side === 'A' ? 1 : -1;
    const moving = Math.abs(p.tx - p.x) > 0.004;
    const bob = Math.sin(time * 6 + p.bob) * (moving ? 1.4 : 0.6) * s;
    const jump = p.jump > 0 ? Math.sin(p.jump * Math.PI * 3) ** 2 * 10 * s * p.jump : 0;
    const x = p.x * W, y = gy - jump;
    const body = p.side === 'A' ? COLORS.A : COLORS.B, dark = p.side === 'A' ? COLORS.Adark : COLORS.Bdark;
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(x, gy + 1.2 * s, 7 * s, 1.6 * s, 0, 0, Math.PI * 2); ctx.fill();
    // legs
    ctx.strokeStyle = dark; ctx.lineWidth = 2.2 * s; ctx.lineCap = 'round';
    const step = moving ? Math.sin(time * 16 + p.bob) * 2.2 * s : 0;
    ctx.beginPath(); ctx.moveTo(x - 2.5 * s, y - 6 * s); ctx.lineTo(x - 2.5 * s + step, y - 0.5 * s);
    ctx.moveTo(x + 2.5 * s, y - 6 * s); ctx.lineTo(x + 2.5 * s - step, y - 0.5 * s); ctx.stroke();
    // body (squash when landing / idle breathe)
    const cy = y - 15 * s + bob * 0.4;
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.ellipse(x, cy, 7.2 * s, 9.6 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.ellipse(x - 2.4 * s * face, cy - 3.5 * s, 2.4 * s, 3.4 * s, -0.3 * face, 0, Math.PI * 2); ctx.fill();
    // zig-zag antenna (the "spark")
    ctx.strokeStyle = dark; ctx.lineWidth = 1.6 * s; ctx.lineJoin = 'round';
    const ay = cy - 9.4 * s;
    ctx.beginPath(); ctx.moveTo(x, ay); ctx.lineTo(x + 2 * s * face, ay - 3 * s); ctx.lineTo(x - 0.5 * s * face, ay - 4.4 * s); ctx.lineTo(x + 2.2 * s * face, ay - 8 * s); ctx.stroke();
    // eyes looking toward the net
    ctx.fillStyle = '#fff';
    for (const ex of [1.2, 4.4]) { ctx.beginPath(); ctx.ellipse(x + ex * s * face, cy - 2.6 * s, 1.5 * s, 1.9 * s, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = COLORS.ink;
    for (const ex of [1.7, 4.9]) { ctx.beginPath(); ctx.arc(x + ex * s * face, cy - 2.3 * s, 0.85 * s, 0, Math.PI * 2); ctx.fill(); }
    // paddle: wind-up pulls back, swing snaps forward
    const base = -0.5;
    const ang = p.windup ? base - 1.1 : base + p.swing * 1.6 - (p.swing > 0 ? 0.3 : 0);
    ctx.save(); ctx.translate(x + 6 * s * face, cy + 1 * s); ctx.scale(face, 1); ctx.rotate(-ang);
    ctx.strokeStyle = '#2A3550'; ctx.lineWidth = 1.8 * s; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(4 * s, 0); ctx.stroke();
    ctx.fillStyle = '#E9EEF8'; roundRect(ctx, 3.6 * s, -3.4 * s, 6.8 * s, 6.8 * s, 2.2 * s); ctx.fill();
    ctx.restore();
  }
}

function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

function frame(now) {
  if (!running) return;
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
  let any = false;
  for (const sc of scenes.values()) {
    if (!sc.visible || !sc.canvas.isConnected) continue;
    any = true; sc.resize(); sc.step(dt); sc.draw(now / 1000);
  }
  if (any && document.visibilityState === 'visible') requestAnimationFrame(frame); else running = false;
}
function kick() {
  if (reduced.matches) { for (const sc of scenes.values()) if (sc.canvas.isConnected) { sc.resize(); for (let i = 0; i < 20; i++) sc.step(0.03); sc.draw(0); } return; }
  if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kick(); });
addEventListener('resize', kick);

export function mountRally(host, key, opts) {
  let sc = scenes.get(key);
  if (!sc) { sc = new Scene(key, opts); scenes.set(key, sc); } else sc.configure(opts);
  if (sc.canvas.parentNode !== host) host.appendChild(sc.canvas);
  requestAnimationFrame(kick);
}
export function celebrate(key, side) { scenes.get(key)?.celebrate(side); }
export function prune(keep, prefix = "court:") { for (const k of scenes.keys()) if (k.startsWith(prefix) && !keep.has(k)) { scenes.get(k).io.disconnect(); scenes.delete(k); } }
