/* The world picture. Ground and hedges are painted once per level into one big image,
   trees and furniture once each into small images, so every frame stays fast. */
const STONE = { 3: ['#ef5b5b', '●', '#b93a3a'], 4: ['#f7c531', '★', '#c49310'], 5: ['#4a90e2', '■', '#2c66ad'], 6: ['#4fb95f', '▲', '#2f8a3e'] };
const THEMES = {
  home: { a: '#e9bf8b', b: '#dfb079', out: '#a9786a' },
  grass: { a: '#9ed672', b: '#88c65e', dark: '#5fa548', light: '#c5ec92', hedge: ['#2f7a3b', '#3f9448', '#5cb356', '#86cf6c'], out: '#2f7a3b' },
  forest: { a: '#84c26c', b: '#6cad59', dark: '#468a45', light: '#aedd86', hedge: ['#1f5637', '#2b6e42', '#3e8a4e', '#5fa85f'], out: '#1f5637' },
  beach: { a: '#f6dfa4', b: '#eecf8a', dark: '#d9b36c', light: '#fff0c4', hedge: ['#3c8a4a', '#4ea557', '#6fc066', '#a3dc80'], out: '#3c8a4a' },
  snow: { a: '#eaf4fb', b: '#d6e8f4', dark: '#b9d3e4', light: '#ffffff', hedge: ['#6f9db5', '#94bccf', '#c4deea', '#ffffff'], out: '#6f9db5' },
  party: { a: '#aade7e', b: '#94cf68', dark: '#68ad50', light: '#d0f0a0', hedge: ['#2f7a3b', '#43994c', '#62b85c', '#8fd474'], out: '#2f7a3b' }
};
/* Phones: always landscape. iPhones cannot lock the rotation of a web page, so while the phone is
   upright the whole page is drawn turned by 90 degrees. SCREEN is the size the game sees. */
const SCREEN = { w: 0, h: 0, turned: false };
function measure() {
  const w = window.innerWidth, h = window.innerHeight, root = document.documentElement;
  const phone = Math.min(w, h) < 600 && (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1);
  SCREEN.turned = phone && h > w; SCREEN.w = SCREEN.turned ? h : w; SCREEN.h = SCREEN.turned ? w : h;
  root.classList.toggle('turned', SCREEN.turned);
  root.classList.toggle('narrow', SCREEN.w <= 560); root.classList.toggle('low', SCREEN.h <= 460);
  root.style.setProperty('--w', SCREEN.w + 'px'); root.style.setProperty('--h', SCREEN.h + 'px');
}
const PAD = 5; // tiles painted around the map; enough to fill a tall phone screen
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const stamps = new Map(); // emoji, symbols and shadows are drawn once and then stamped
function stamp(key, size, paint) {
  let cv = stamps.get(key);
  if (!cv) { cv = document.createElement('canvas'); cv.width = cv.height = size; paint(cv.getContext('2d')); stamps.set(key, cv); }
  return cv;
}
function glyph(c, s, x, y, size, color = '#000') {
  const cv = stamp(s + color, 192, q => {
    q.font = '128px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillStyle = color; q.fillText(s, 96, 104);
  }), d = size * 1.5;
  c.drawImage(cv, x - d / 2, y - d / 2, d, d);
}
function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
function grad(c, x0, y0, x1, y1, ...stops) { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; }
function ball(c, x, y, r, inner, outer) { const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); g.addColorStop(0, inner); g.addColorStop(1, outer); dot(c, x, y, r, g); }
function shadow(c, x, y, rx, ry, a = 0.22) {
  const cv = stamp('shadow', 128, q => { const g = q.createRadialGradient(64, 64, 19, 64, 64, 64); g.addColorStop(0, 'rgb(30,40,20)'); g.addColorStop(1, 'rgba(30,40,20,0)'); q.fillStyle = g; q.fillRect(0, 0, 128, 128); });
  const old = c.globalAlpha; c.globalAlpha = old * a; c.drawImage(cv, x - rx, y - ry, rx * 2, ry * 2); c.globalAlpha = old;
}

class Renderer {
  constructor(canvas) { this.cv = canvas; this.c = canvas.getContext('2d'); this.sparks = []; this.puffs = []; this.resize(); }
  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    measure(); this.W = SCREEN.w; this.H = SCREEN.h;
    this.cv.width = this.W * this.dpr; this.cv.height = this.H * this.dpr;
    this.ts = Math.max(46, Math.min(92, Math.min(this.W, this.H) / 7.5));
    this.sprites = new Map(); this.world = null;
  }
  // An image drawn once. (ax, ay) is its origin inside the w x h tile area.
  sprite(key, w, h, ax, ay, paint) {
    let s = this.sprites.get(key);
    if (!s) {
      const k = this.ts * this.dpr, cv = document.createElement('canvas');
      cv.width = Math.ceil(w * k); cv.height = Math.ceil(h * k);
      const c = cv.getContext('2d'); c.scale(k, k); c.translate(ax, ay); paint(c);
      s = { cv, w, h, ax, ay }; this.sprites.set(key, s);
    }
    return s;
  }
  put(c, s, x, y) { c.drawImage(s.cv, x - s.ax, y - s.ay, s.w, s.h); }

  /* ---- camera ---- */
  target(w) {
    const fit = (p, size, view, padA, padB) => size * this.ts + padA + padB <= view ? (view - padA - padB - size * this.ts) / 2 + padA
      : Math.min(padA, Math.max(view - padB - size * this.ts, view / 2 - (p + 0.5) * this.ts));
    const p = w.player;
    return [fit(p.x + (this.a ? this.a.lead : 0), w.w, this.W, 0, 0), fit(p.y, w.h, this.H, 76, 150)]; // room below, so the joystick never covers the girl
  }

  /* ---- particles ---- */
  burst(x, y, n = 16, colors = ['#ffd84d', '#ff7aa8', '#6bd0ff', '#8be07a']) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 7, v = 1 + Math.random() * 2.8;
      this.sparks.push({ x: x + 0.5, y: y + 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.8, life: 1, r: 0.05 + Math.random() * 0.05, rot: a, c: colors[i % colors.length], star: i % 3 === 0 });
    }
  }
  puff(x, y, n, spread = 0.5) {
    const col = this.world && this.world.level.theme === 'home' ? '255,250,240' : '240,245,215';
    for (let i = 0; i < n; i++) this.puffs.push({ x: x + (Math.random() - 0.5) * 0.3, y: y + (Math.random() - 0.5) * 0.08, vx: (n > 2 ? (i / (n - 1) - 0.5) * 3 : Math.random() - 0.5) * spread, vy: -0.25 * Math.random(), life: 1, r: 0.07 + Math.random() * 0.05, col });
  }
  land() { const p = this.world && this.world.player; if (!p) return; this.puff(p.x + 0.5, p.y + 0.88, 7, 0.9); this.a.sqv = -4.2; }

  /* ================= painted once per level ================= */
  build(w) {
    this.world = w; this.sparks = []; this.puffs = []; this.gate = 0; this.doors = [];
    this.a = { px: w.player.x, py: w.player.y, walk: 0, stride: 0, sq: 0, sqv: 0, sx: 0, sxv: 0, sy: 0, syv: 0, lx: 0, ly: 1, lead: 0, air: 0, z: 0, vx: 0, foot: 0, dust: 0 };
    const [ox, oy] = this.target(w); this.ox = ox; this.oy = oy;
    const W = w.w + PAD * 2, H = w.h + PAD * 2, k = Math.min(this.ts * this.dpr, Math.sqrt(9e6 / (W * H)));
    const cv = document.createElement('canvas'); cv.width = Math.ceil(W * k); cv.height = Math.ceil(H * k);
    const c = cv.getContext('2d'); c.scale(cv.width / W, cv.height / H); c.translate(PAD, PAD);
    const R = rng(w.w * 71 + w.h * 13 + w.level.name.length * 997), th = THEMES[w.level.theme];
    w.level.theme === 'home' ? this.paintHome(c, w, R, th) : this.paintOutside(c, w, R, th);
    this.layer = cv; this.lw = W; this.lh = H;
    this.props = this.makeProps(w);
    this.flies = Array.from({ length: ['home', 'snow'].includes(w.level.theme) ? 0 : 5 }, (_, i) => ({ s: i * 2.3 + 1, x: R() * w.w, y: 2 + R() * (w.h - 4), c: ['#ff9ac2', '#ffd84d', '#8fd0ff', '#ffffff', '#c9a2ff'][i] }));
  }
  each(w, f, pad = 0) { for (let y = -pad; y < w.h + pad; y++) for (let x = -pad; x < w.w + pad; x++) f(x, y, w.tile(x, y)); }

  paintOutside(c, w, R, th) {
    c.fillStyle = th.a; c.fillRect(-PAD, -PAD, w.w + 2 * PAD, w.h + 2 * PAD);
    for (let i = 0; i < w.w * w.h * 0.5; i++) { // soft patches of light and darker grass
      const x = R() * w.w, y = R() * w.h, r = 0.7 + R() * 1.7, col = R() < 0.5 ? th.b : th.light;
      const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col + '70'); g.addColorStop(1, col + '00'); dot(c, x, y, r, g);
    }
    for (let i = 0; i < w.w * w.h * 5; i++) { // blades
      const x = R() * w.w, y = R() * w.h, s = 0.05 + R() * 0.09, col = [th.dark, th.b, th.light][Math.floor(R() * 3)];
      c.globalAlpha = 0.55; line(c, [x, y, x + (R() - 0.5) * 0.05, y - s * 0.6, x + (R() - 0.5) * 0.12, y - s], 0.022, col); c.globalAlpha = 1;
    }
    for (let i = 0; i < w.w * w.h * 0.22; i++) {
      const x = R() * w.w, y = R() * w.h, kind = R();
      if (kind < 0.2) { shadow(c, x, y + 0.03, 0.1, 0.05); ball(c, x, y, 0.055, '#e8e8e2', '#a5a99f'); continue; }
      if (w.level.theme === 'snow') { glyph(c, '✦', x, y, 0.1 + R() * 0.1, '#ffffff'); dot(c, x + 0.3, y + 0.1, 0.12 + R() * 0.1, 'rgba(160,195,220,.25)', 0.05); continue; }
      if (w.level.theme === 'beach') { // little shells and starfish
        if (R() < 0.3) glyph(c, '★', x, y, 0.2, '#f08a5d'); else { const col = ['#ffd3c4', '#fff6ea', '#f7b9c4'][Math.floor(R() * 3)]; dot(c, x, y + 0.02, 0.075, 'rgba(120,80,40,.25)', 0.055); dot(c, x, y, 0.07, col, 0.05); for (const q of [-0.03, 0, 0.03]) line(c, [x + q, y - 0.03, x + q * 0.4, y + 0.04], 0.01, 'rgba(160,90,70,.5)'); }
        continue;
      }
      const col = ['#ffffff', '#ffd9ec', '#fff0a8', '#d9e4ff'][Math.floor(R() * 4)];
      for (let n = 0; n < 1 + R() * 3; n++) {
        const fx = x + (R() - 0.5) * 0.5, fy = y + (R() - 0.5) * 0.35;
        line(c, [fx, fy, fx, fy + 0.09], 0.018, th.dark);
        for (let q = 0; q < 5; q++) dot(c, fx + Math.cos(q * 1.2566) * 0.032, fy + Math.sin(q * 1.2566) * 0.028, 0.025, col);
        dot(c, fx, fy, 0.02, '#f7b731');
      }
    }
    // Road
    this.each(w, (x, y, t) => {
      if (t !== '=') return;
      const U = w.tile(x, y - 1) !== '=', D = w.tile(x, y + 1) !== '=';
      c.fillStyle = grad(c, 0, y, 0, y + 1, '#8f95a3', '#868c9a'); c.fillRect(x, y, 1.02, 1.02);
      for (let i = 0; i < 14; i++) dot(c, x + R(), y + R(), 0.014, R() < 0.5 ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.1)');
      if (U) { rr(c, x, y - 0.06, 1.02, 0.14, 0, '#d9d5c8'); rr(c, x, y + 0.08, 1.02, 0.05, 0, 'rgba(0,0,0,.18)'); }
      if (D) rr(c, x, y + 0.92, 1.02, 0.14, 0, '#d9d5c8');
      if (U || D) rr(c, x, y + (U ? -0.06 : 0.92), 0.02, 0.14, 0, 'rgba(0,0,0,.15)');
      const cross = x === 10 || x === 11;
      if (cross) for (let i = 0; i < 2; i++) rr(c, x + 0.08 + i * 0.5, y + (U ? 0.18 : 0), 0.26, U || D ? 0.82 : 1, 0.02, 'rgba(255,255,255,.85)');
      else if (!D && x % 2) rr(c, x + 0.1, y + 0.95, 0.8, 0.1, 0.04, 'rgba(255,255,255,.85)');
    });
    // Water: sandy bank, dark edge, then the water itself
    const wet = (x, y) => '~W'.includes(w.tile(x, y)), joins = (x, y) => wet(x, y) || w.tile(x, y) === '#';
    const water = (grow, color, r) => this.each(w, (x, y) => {
      if (!wet(x, y)) return;
      const L = joins(x - 1, y), Q = joins(x + 1, y), U = joins(x, y - 1), D = joins(x, y + 1), g = v => (v ? 0.02 : grow);
      const cr = (a, b) => (a || b ? 0 : r), x0 = x - g(L), y0 = y - g(U);
      rr(c, x0, y0, x + 1 + g(Q) - x0, y + 1 + g(D) - y0, [cr(L, U), cr(Q, U), cr(Q, D), cr(L, D)], color);
    });
    water(0.13, '#e9d9a4', 0.4); water(0.06, '#c9b47c', 0.36); water(0, '#3f9fd8', 0.32); water(-0.07, '#5bb9ea', 0.28); water(-0.2, '#79cdf4', 0.2);
    this.each(w, (x, y, t) => {
      if (!wet(x, y)) return;
      if (R() < 0.35) ball(c, x + (R() < 0.5 ? 0.06 : 0.94), y + R() * 0.9, 0.08 + R() * 0.05, '#dfe3e2', '#8e9a9c');
      if (t === 'W' && !['beach', 'snow'].includes(w.level.theme) && R() < 0.5) { const lx = x + 0.3 + R() * 0.4, ly = y + 0.3 + R() * 0.4; c.beginPath(); c.moveTo(lx, ly); c.ellipse(lx, ly, 0.2, 0.15, 0, 0.4, 6); c.fillStyle = '#4fae5b'; c.fill(); if (R() < 0.6) { for (let q = 0; q < 6; q++) dot(c, lx + Math.cos(q) * 0.06, ly - 0.04 + Math.sin(q) * 0.04, 0.045, '#ffb3d1'); dot(c, lx, ly - 0.04, 0.03, '#ffe27a'); } }
    });
    // Hedges
    this.each(w, (x, y, t) => { if (t === '#' && w.tile(x, y + 1) !== '#' && y < w.h) { c.fillStyle = grad(c, 0, y + 1, 0, y + 1.4, 'rgba(20,50,20,.35)', 'rgba(20,50,20,0)'); c.fillRect(x, y + 1, 1, 0.4); } }, PAD);
    this.each(w, (x, y, t) => {
      if (t !== '#') return;
      c.fillStyle = th.hedge[0]; c.fillRect(x, y, 1.02, 1.02);
    }, PAD);
    this.each(w, (x, y, t) => {
      if (t !== '#') return;
      const D = w.tile(x, y + 1) !== '#';
      for (let q = 0; q < 6; q++) { // leafy cushions, back row first
        const bx = x + 0.17 + (q % 3) * 0.33 + (R() - 0.5) * 0.12, by = y + 0.22 + Math.floor(q / 3) * (D ? 0.36 : 0.48) + (R() - 0.5) * 0.1, r = 0.25 + R() * 0.05;
        ball(c, bx, by, r, th.hedge[2], th.hedge[1]);
        for (let n = 0; n < 9; n++) { // small leaves, lighter towards the sun
          const lx = (R() - 0.5) * r * 1.6, ly = (R() - 0.5) * r * 1.6;
          dot(c, bx + lx, by + ly, 0.05, lx + ly < 0 ? th.hedge[3] : lx + ly < 0.12 ? th.hedge[2] : th.hedge[0], 0.026, R() * 3.1);
        }
      }
      if (D) { c.fillStyle = grad(c, 0, y + 0.6, 0, y + 1, 'rgba(10,40,20,0)', 'rgba(10,40,20,.4)'); c.fillRect(x, y + 0.6, 1, 0.4); }
      if (R() < (w.level.theme === 'party' ? 0.8 : 0.22)) {
        const bx = x + 0.2 + R() * 0.6, by = y + 0.2 + R() * 0.45, col = w.level.theme === 'party' ? ['#ff8fc0', '#ffd84d', '#fff'][Math.floor(R() * 3)] : ['forest', 'snow'].includes(w.level.theme) ? '#e4574e' : '#fff';
        for (let q = 0; q < 5; q++) dot(c, bx + Math.cos(q * 1.2566) * 0.045, by + Math.sin(q * 1.2566) * 0.04, 0.035, col); dot(c, bx, by, 0.025, '#ffc93c');
      }
    }, PAD);
    if (w.level.theme === 'party') for (let x = 0; x < w.w - 1; x += 3) { // bunting on the top hedge
      line(c, [x + 0.5, 0.55, x + 2, 1.05, x + 3.5, 0.55], 0.03, '#fff');
      for (let i = 1; i < 7; i++) { const u = i / 7, px = x + 0.5 + 3 * u, py = 0.55 + 2 * u * (1 - u) * 0.5; c.beginPath(); c.moveTo(px - 0.13, py); c.lineTo(px + 0.13, py); c.lineTo(px, py + 0.27); c.fillStyle = ['#ff5f8f', '#ffd23f', '#4fb0f0', '#7ed069'][(i + x) % 4]; c.fill(); }
    }
  }

  paintHome(c, w, R, th) {
    c.fillStyle = th.a; c.fillRect(0, 0, w.w, w.h);
    for (let row = 0; row < w.h * 2; row++) for (let x = -R() * 2; x < w.w;) { // floor boards
      const len = 1.6 + R() * 1.8, y = row / 2, v = R();
      c.fillStyle = v < 0.33 ? '#e6ba84' : v < 0.66 ? '#edc694' : '#e0b079'; c.fillRect(x, y, len, 0.5);
      for (let i = 0; i < 3; i++) { const gy = y + 0.08 + R() * 0.34, gx = x + R() * len * 0.5; line(c, [gx, gy, gx + 0.3, gy + (R() - 0.5) * 0.06, gx + 0.3 + R() * 0.7, gy], 0.012, 'rgba(150,95,50,.2)'); }
      c.fillStyle = 'rgba(120,72,38,.28)'; c.fillRect(x, y, 0.02, 0.5); c.fillRect(x, y + 0.48, len, 0.02);
      c.fillStyle = 'rgba(255,255,255,.16)'; c.fillRect(x + 0.02, y, len, 0.02); x += len;
    }
    // The rug goes to the most central place where it fits without touching a wall.
    let cx = w.w / 2, cy = w.h / 2, rx = 0;
    const fits = (x, y, r) => { for (let j = Math.floor(y - r * 0.62); j < y + r * 0.62; j++) for (let i = Math.floor(x - r); i < x + r; i++) if (w.tile(i, j) === '#') return false; return true; };
    for (let r = Math.min(3.1, w.w * 0.24); r > 1 && !rx; r -= 0.2) {
      let best = 1e9;
      for (let y = 1.5; y < w.h - 1; y += 0.5) for (let x = 1.5; x < w.w - 1; x += 0.5) { const d = Math.hypot(x - w.w / 2, y - w.h / 2); if (d < best && fits(x, y, r)) { best = d; cx = x; cy = y; rx = r; } }
    }
    const ry = rx * 0.62;
    shadow(c, cx, cy + 0.06, rx * 1.06, ry * 1.08, 0.3);
    [['#d8668a', 1], ['#ffe3ea', 0.9], ['#f08fac', 0.83], ['#ffe3ea', 0.5], ['#f7b4c6', 0.45]].forEach(([q, k]) => dot(c, cx, cy, rx * k, q, ry * k));
    for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; dot(c, cx + Math.cos(a) * rx * 0.66, cy + Math.sin(a) * ry * 0.66, 0.07, '#fff3c4'); }
    const wall = (x, y) => w.tile(x, y) === '#';
    this.each(w, (x, y) => {
      if (!wall(x, y)) return;
      c.fillStyle = '#c99a86'; c.fillRect(x, y, 1.02, 1.02);
      if (wall(x, y + 1)) return;
      c.fillStyle = grad(c, 0, y + 1, 0, y + 1.45, 'rgba(90,50,30,.32)', 'rgba(90,50,30,0)'); c.fillRect(x, y + 1, 1, 0.45);
      c.fillStyle = grad(c, 0, y, 0, y + 1, '#bfe3ea', '#a5d2dc'); c.fillRect(x, y + 0.08, 1.02, 0.92); // wallpaper
      for (let i = 0; i < 4; i++) { c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(x + i * 0.25 + 0.05, y + 0.1, 0.09, 0.75); }
      c.fillStyle = '#fff8ef'; c.fillRect(x, y + 0.84, 1.02, 0.16); c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(x, y + 0.98, 1.02, 0.03);
      c.fillStyle = '#e2b7a4'; c.fillRect(x, y, 1.02, 0.09);
    }, PAD);
    this.each(w, (x, y) => { // side walls get an edge highlight
      if (!wall(x, y)) return;
      if (!wall(x + 1, y) && x >= 0) { c.fillStyle = '#e2b7a4'; c.fillRect(x + 0.9, y, 0.1, 1.01); c.fillStyle = grad(c, x + 1, 0, x + 1.25, 0, 'rgba(90,50,30,.22)', 'rgba(90,50,30,0)'); c.fillRect(x + 1, y, 0.25, 1.01); }
      if (!wall(x - 1, y) && x < w.w) { c.fillStyle = '#e2b7a4'; c.fillRect(x, y, 0.1, 1.01); }
    }, PAD);
    for (let x = 2; x < w.w - 2; x++) { // windows and pictures on the back wall
      if (!wall(x, 0) || !wall(x + 1, 0) || w.tile(x, 1) !== '.' || w.tile(x + 1, 1) !== '.') continue;
      rr(c, x + 0.15, 0.1, 1.7, 0.7, 0.06, '#fff'); rr(c, x + 0.22, 0.16, 1.56, 0.58, 0.03, grad(c, 0, 0.1, 0, 0.8, '#8fd6fb', '#e6f8ff'));
      dot(c, x + 0.7, 0.42, 0.13, 'rgba(255,255,255,.9)', 0.07); dot(c, x + 0.82, 0.38, 0.1, 'rgba(255,255,255,.9)', 0.08); dot(c, x + 1.5, 0.76, 0.3, '#86cc70', 0.16);
      rr(c, x + 0.97, 0.12, 0.06, 0.64, 0, '#fff'); c.save(); c.beginPath(); c.rect(x, 0.08, 2, 0.78); c.clip();
      for (const s of [0, 1]) { c.beginPath(); const e = x + 0.08 + s * 1.84, d = s ? -1 : 1; c.moveTo(e, 0.05); c.lineTo(e + d * 0.42, 0.05); c.quadraticCurveTo(e + d * 0.34, 0.5, e + d * 0.12, 0.84); c.lineTo(e, 0.84); c.fillStyle = '#ffb35c'; c.fill(); } c.restore();
      c.beginPath(); c.moveTo(x + 0.2, 1.1); c.lineTo(x + 1.8, 1.1); c.lineTo(x + 2.7, 3.2); c.lineTo(x + 0.9, 3.2); c.fillStyle = grad(c, 0, 1, 0, 3.2, 'rgba(255,248,200,.5)', 'rgba(255,248,200,0)'); c.fill(); // sunlight
      x += 4;
    }
  }

  /* ---- trees, furniture, houses ---- */
  makeProps(w) {
    const list = [], home = w.level.theme === 'home', used = new Set();
    this.each(w, (x, y, ch) => {
      if (!'TRHESKACL'.includes(ch) || used.has(x + ',' + y)) return;
      let W = 1, H = 1;
      if ('HESAC'.includes(ch)) {
        while (w.tile(x + W, y) === ch) W++;
        while (w.tile(x, y + H) === ch) H++;
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) used.add((x + i) + ',' + (y + j));
      }
      const v = (x * 7 + y * 13) % 5, up = ch === 'L' && (w.tile(x, y + 1) === 'L' || w.tile(x, y - 1) === 'L');
      const p = { ch, x, y, W, H, base: y + H - 0.5 };
      if (ch === 'T' && !home) {
        const snow = w.level.theme === 'snow', pine = w.level.theme === 'forest' && v !== 1, kind = snow ? 'pinesnow' : w.level.theme === 'beach' ? 'palm' : pine ? 'pine' + v % 2 : v === 0 ? 'apple' : v === 3 ? 'blossom' : 'round';
        p.tree = this.sprite('leaf-' + kind, 1.6, 1.9, 0.8, 1.75, c => this.paintTree(c, kind)); p.trunk = this.sprite('trunk', 1.4, 1, 0.7, 0.75, c => this.paintTrunk(c)); p.fade = 1;
      } else p.img = this.sprite([ch, home, W, H, up, 'RA'.includes(ch) ? v % 3 : ''].join(), W + 0.8, H + 1.4, 0.4, 1.1, c => this.paintProp(c, ch, W, H, home, up, v));
      list.push(p);
    });
    return list;
  }
  paintTrunk(c) {
    shadow(c, 0.08, 0.02, 0.6, 0.2, 0.42);
    c.beginPath(); c.moveTo(-0.09, -0.6); c.quadraticCurveTo(-0.07, -0.15, -0.18, 0.03); c.quadraticCurveTo(0, 0.08, 0.18, 0.03); c.quadraticCurveTo(0.07, -0.15, 0.09, -0.6);
    c.fillStyle = grad(c, -0.12, 0, 0.14, 0, '#b27a4c', '#74482a'); c.fill(); line(c, [-0.03, -0.4, -0.01, -0.1], 0.02, 'rgba(70,40,20,.4)');
  }
  paintTree(c, kind) { // origin = foot of the trunk
    if (kind.startsWith('pine')) {
      const col = kind === 'pine1' ? ['#1f6a47', '#4fa86d'] : ['#26734a', '#66b877'];
      [[0.56, -0.28, 0.62], [0.47, -0.66, 0.58], [0.35, -1.04, 0.56]].forEach(([r, y, h]) => {
        c.beginPath(); c.moveTo(0, y - h); c.quadraticCurveTo(r * 0.4, y - h * 0.35, r, y); c.quadraticCurveTo(r * 0.6, y + 0.1, r * 0.33, y + 0.03); c.quadraticCurveTo(0, y + 0.15, -r * 0.33, y + 0.03); c.quadraticCurveTo(-r * 0.6, y + 0.1, -r, y); c.quadraticCurveTo(-r * 0.4, y - h * 0.35, 0, y - h);
        c.fillStyle = grad(c, -r, y - h, r * 0.8, y, col[1], col[0]); c.fill(); line(c, [-r * 0.6, y - 0.08, -r * 0.3, y - h * 0.4], 0.03, 'rgba(220,255,200,.3)');
        if (kind === 'pinesnow') { c.beginPath(); c.moveTo(0, y - h - 0.02); c.quadraticCurveTo(r * 0.35, y - h * 0.45, r * 0.72, y - h * 0.18); c.quadraticCurveTo(r * 0.4, y - h * 0.1, r * 0.25, y - h * 0.3); c.quadraticCurveTo(0, y - h * 0.05, -r * 0.25, y - h * 0.3); c.quadraticCurveTo(-r * 0.4, y - h * 0.1, -r * 0.72, y - h * 0.18); c.quadraticCurveTo(-r * 0.35, y - h * 0.45, 0, y - h - 0.02); c.fillStyle = '#fff'; c.fill(); }
      }); return;
    }
    if (kind === 'palm') {
      line(c, [0, 0, 0.05, -0.5, 0, -1.02], 0.17, '#9a6a3c'); line(c, [-0.02, 0, 0.03, -0.5, -0.02, -1], 0.08, '#c08a52');
      for (const a of [-2.75, -0.4, -2.25, -0.9, -1.57, 2.9, 0.25]) { c.save(); c.translate(0, -1.04); c.rotate(a); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(0.36, -0.24, 0.74, 0.05); c.quadraticCurveTo(0.36, 0.04, 0, 0); c.fillStyle = grad(c, 0, 0, 0.74, 0, '#3d9a4c', '#86d267'); c.fill(); line(c, [0.05, -0.02, 0.35, -0.08, 0.66, 0.02], 0.016, 'rgba(25,90,45,.45)'); c.restore(); }
      for (const [x, y] of [[-0.09, -0.95], [0.1, -0.96], [0, -0.89]]) ball(c, x, y, 0.08, '#b98050', '#7a4c28');
      return;
    }
    const pal = kind === 'blossom' ? ['#ffd9ea', '#e98bb4', '#c9628f'] : ['#9be077', '#4ba64c', '#2f7f3c'], R = rng(kind.length * 99);
    const blobs = [[-0.36, -0.68, 0.3], [0.36, -0.68, 0.3], [0, -0.58, 0.32], [-0.25, -0.98, 0.32], [0.27, -0.97, 0.31], [0, -1.18, 0.32], [0, -0.86, 0.34]];
    blobs.forEach(([x, y, r]) => dot(c, x + 0.02, y + 0.05, r + 0.015, pal[2])); blobs.forEach(([x, y, r]) => ball(c, x, y, r, pal[0], pal[1]));
    for (let i = 0; i < 34; i++) { const a = R() * 6.28, d = R() * 0.52; c.globalAlpha = 0.5; dot(c, Math.cos(a) * d, -0.88 + Math.sin(a) * d * 0.9, 0.045, R() < 0.5 ? pal[0] : pal[1], 0.026, a); c.globalAlpha = 1; }
    if (kind === 'apple') for (const [x, y] of [[-0.3, -0.72], [0.24, -0.6], [0.05, -1.02], [0.38, -0.9], [-0.2, -1.1]]) { ball(c, x, y, 0.07, '#ff8d7a', '#d43a3a'); line(c, [x, y - 0.06, x + 0.02, y - 0.1], 0.016, '#5f3d22'); }
  }
  paintProp(c, ch, W, H, home, up, v) { // origin = top left corner of the tiles
    const wood = (x, y, w, h, r = 0.06) => { rr(c, x, y, w, h, r, grad(c, 0, y, 0, y + h, '#d39a62', '#b0743f')); for (let i = 0; i < w * 2; i++) line(c, [x + 0.12 + i * 0.5, y + h * 0.35, x + 0.3 + i * 0.5, y + h * 0.4], 0.014, 'rgba(110,65,30,.3)'); };
    if (ch !== 'H') shadow(c, W / 2 + 0.05, H - 0.08, W * 0.58, 0.24, 0.4);
    if (ch === 'T') { // house plant
      c.beginPath(); c.moveTo(0.27, 0.52); c.lineTo(0.73, 0.52); c.lineTo(0.66, 0.93); c.lineTo(0.34, 0.93); c.fillStyle = grad(c, 0.27, 0, 0.73, 0, '#f0926a', '#c25f3b'); c.fill(); rr(c, 0.24, 0.47, 0.52, 0.11, 0.04, '#e88560');
      [-1.2, 1.2, -0.75, 0.75, -0.3, 0.35, 0].forEach((a, i) => { c.save(); c.translate(0.5, 0.5); c.rotate(a); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-0.19, -0.36, 0, -0.75 + Math.abs(a) * 0.14); c.quadraticCurveTo(0.19, -0.36, 0, 0); c.fillStyle = grad(c, -0.1, 0, 0.1, 0, i % 2 ? '#79cf6c' : '#62bd60', '#368f47'); c.fill(); line(c, [0, -0.08, 0, -0.52], 0.014, 'rgba(230,255,210,.5)'); c.restore(); });
    } else if (ch === 'R') {
      c.beginPath(); c.moveTo(0.06, 0.88); c.quadraticCurveTo(0, 0.42, 0.25, 0.24 - v * 0.02); c.quadraticCurveTo(0.55, 0.06, 0.78, 0.28); c.quadraticCurveTo(1.03, 0.5, 0.95, 0.88); c.quadraticCurveTo(0.5, 1.0, 0.06, 0.88);
      c.fillStyle = grad(c, 0.1, 0.1, 0.8, 1, '#dfe4e6', '#a1abb1', '#717c85'); c.fill(); c.beginPath(); c.moveTo(0.2, 0.5); c.quadraticCurveTo(0.3, 0.26, 0.55, 0.24); c.quadraticCurveTo(0.42, 0.36, 0.38, 0.52); c.fillStyle = 'rgba(255,255,255,.4)'; c.fill();
      line(c, [0.62, 0.42, 0.7, 0.55, 0.64, 0.68], 0.02, 'rgba(60,70,80,.4)'); dot(c, 0.24, 0.84, 0.17, '#6fb457', 0.07); dot(c, 0.75, 0.87, 0.13, '#5fa548', 0.05);
    } else if (ch === 'H') {
      c.fillStyle = grad(c, 0, H, 0, H + 0.3, 'rgba(20,50,20,.35)', 'rgba(20,50,20,0)'); c.fillRect(0, H - 0.02, W, 0.3);
      const wy = H - 1.25; rr(c, W - 0.95, -0.95, 0.38, 0.9, 0.03, grad(c, W - 0.95, 0, W - 0.57, 0, '#d98468', '#a9543f')); rr(c, W - 1, -1.0, 0.48, 0.12, 0.03, '#f0e2cf');
      rr(c, 0.06, wy, W - 0.12, 1.25, 0.03, grad(c, 0, wy, 0, H, '#fff3d6', '#f0d9ac')); c.fillStyle = 'rgba(120,80,40,.22)'; c.fillRect(0.06, wy + 0.1, W - 0.12, 0.16); rr(c, 0.06, H - 0.14, W - 0.12, 0.14, 0, '#c9b190');
      c.beginPath(); c.moveTo(-0.12, wy + 0.14); c.lineTo(0.28, -0.42); c.lineTo(W - 0.28, -0.42); c.lineTo(W + 0.12, wy + 0.14); c.closePath(); c.fillStyle = grad(c, 0, -0.42, 0, wy, '#f08a6d', '#c94f42'); c.fill();
      c.save(); c.clip(); for (let r = 0, y = -0.36; y < wy + 0.15; y += 0.2, r++) for (let x = (r % 2) * 0.15 - 0.3; x < W + 0.3; x += 0.3) { c.beginPath(); c.arc(x + 0.15, y, 0.15, 0, Math.PI); c.lineWidth = 0.025; c.strokeStyle = 'rgba(130,40,35,.35)'; c.stroke(); } c.restore();
      rr(c, -0.12, wy + 0.1, W + 0.24, 0.07, 0.03, '#fff5e6');
      const m = W / 2; rr(c, m - 0.27, H - 0.86, 0.54, 0.86, [0.27, 0.27, 0, 0], '#fff'); rr(c, m - 0.21, H - 0.8, 0.42, 0.8, [0.21, 0.21, 0, 0], grad(c, m - 0.2, 0, m + 0.2, 0, '#5aa7d6', '#3a7fae')); dot(c, m + 0.12, H - 0.36, 0.03, '#ffd84d');
      for (const x of [m - 0.95, m + 0.95]) { rr(c, x - 0.29, H - 0.86, 0.58, 0.5, 0.05, '#fff'); rr(c, x - 0.24, H - 0.81, 0.48, 0.4, 0.03, grad(c, x - 0.2, H - 0.8, x + 0.2, H - 0.4, '#fff0b0', '#9fdcf7')); rr(c, x - 0.02, H - 0.81, 0.04, 0.4, 0, '#fff'); rr(c, x - 0.32, H - 0.36, 0.64, 0.12, 0.03, '#a9683f'); for (let i = 0; i < 5; i++) ball(c, x - 0.24 + i * 0.12, H - 0.4, 0.065, '#ffd0e2', i % 2 ? '#ff6f9f' : '#ffb347'); }
    } else if (ch === 'E') {
      rr(c, 0.03, -0.32, W - 0.06, 0.75, 0.14, grad(c, 0, -0.3, 0, 0.4, '#c98a55', '#8f5a30')); wood(0.03, 0.2, W - 0.06, H - 0.26, 0.1); rr(c, 0.09, 0.06, W - 0.18, H - 0.3, 0.1, '#fffaf2');
      for (let i = 0; i < W; i++) { rr(c, i + 0.17, 0.12, 0.66, 0.42, 0.14, grad(c, 0, 0.1, 0, 0.55, '#fff', '#dfe6f2')); }
      rr(c, 0.07, 0.66, W - 0.14, H - 0.88, 0.1, grad(c, 0, 0.66, 0, H, '#9ecbf5', '#6aa3e0')); rr(c, 0.07, 0.66, W - 0.14, 0.17, 0.06, '#d8ecff');
      for (let i = 0; i < W * 4 - 1; i++) glyph(c, '★', 0.25 + (i % (W * 2)) * 0.5 + (i >= W * 2 ? 0.25 : 0), 1.05 + (i >= W * 2 ? 0.4 : 0), 0.17, 'rgba(255,240,170,.9)');
    } else if (ch === 'S') {
      rr(c, 0.02, -0.18, W - 0.04, 0.8, 0.2, grad(c, 0, -0.2, 0, 0.6, '#f291a7', '#cd5b78')); rr(c, 0.02, 0.4, W - 0.04, 0.52, 0.12, '#b84a67');
      for (let i = 0; i < W; i++) rr(c, i + (i ? 0.03 : 0.17), 0.26, 0.94 - (i ? 0 : 0.14) - (i === W - 1 ? 0.14 : 0), 0.48, 0.12, grad(c, 0, 0.26, 0, 0.74, '#ffb6c6', '#ea8099'));
      for (const x of [0, W - 0.2]) rr(c, x, 0.12, 0.2, 0.78, 0.1, grad(c, 0, 0.1, 0, 0.9, '#f08aa1', '#c25270'));
      if (W > 1) { c.save(); c.translate(0.55, 0.32); c.rotate(0.3); rr(c, -0.17, -0.17, 0.34, 0.34, 0.07, '#ffd45e'); c.restore(); }
    } else if (ch === 'K') {
      wood(0.04, -0.62, 0.92, 1.56); rr(c, 0.11, -0.54, 0.78, 0.6, 0.03, '#6f4426'); rr(c, 0.11, 0.14, 0.78, 0.62, 0.03, '#6f4426');
      const cols = ['#ef6a6a', '#f7c94b', '#5aa0ea', '#5fc470', '#b07fe0'];
      for (let i = 0; i < 5; i++) { const h = 0.4 + (i * 3 % 4) * 0.04; rr(c, 0.15 + i * 0.115, 0.06 - h, 0.1, h, 0.015, cols[i]); rr(c, 0.15 + i * 0.115, 0.1 - h, 0.1, 0.03, 0, 'rgba(255,255,255,.5)'); }
      glyph(c, '🧸', 0.79, -0.04, 0.24); for (let i = 0; i < 4; i++) { const h = 0.38 + (i * 5 % 3) * 0.05; rr(c, 0.46 + i * 0.105, 0.76 - h, 0.09, h, 0.015, cols[(i + 2) % 5]); } glyph(c, '🪴', 0.28, 0.6, 0.32);
    } else if (ch === 'A' || ch === 'C') {
      for (const x of [0.12, W - 0.24]) rr(c, x, H - 0.45, 0.12, 0.42, 0.03, '#8f5a30');
      if (ch === 'A') { wood(0.03, 0.02, W - 0.06, H - 0.3, 0.12); rr(c, 0.03, H - 0.32, W - 0.06, 0.1, 0.04, '#935c31'); rr(c, W / 2 - 0.32, 0.02, 0.64, H - 0.3, 0, 'rgba(255,255,255,.55)'); glyph(c, v % 2 ? '🍎' : '🌷', W / 2, (H - 0.3) / 2 - 0.06, 0.5); }
      else { rr(c, 0, 0, W, 0.86, 0.08, grad(c, 0, 0, 0, 0.86, '#fff', '#ffe0ee')); for (let i = 0; i < W * 4; i++) dot(c, 0.125 + i * 0.25, 0.84, 0.125, i % 2 ? '#ff9ac2' : '#fff', 0.09); ['🧁', '🍓', '🧃', '🍪'].slice(0, W * 2).forEach((g, i) => glyph(c, g, 0.27 + i * 0.49, 0.2 + (i % 2) * 0.14, 0.4)); }
    } else if (ch === 'L') {
      c.save(); if (up) { c.translate(0.5, 0.5); c.rotate(Math.PI / 2); c.translate(-0.5, -0.5); }
      rr(c, 0, 0.27, 1, 0.5, 0.16, grad(c, 0, 0.27, 0, 0.77, '#c08a5a', '#8d5c37', '#64401f')); for (const y of [0.4, 0.52, 0.63]) line(c, [0.2, y, 0.45, y + 0.02, 0.75, y], 0.018, 'rgba(60,35,15,.4)');
      dot(c, 0.93, 0.52, 0.09, '#e6bd88', 0.23); dot(c, 0.93, 0.52, 0.055, '#c99659', 0.14); dot(c, 0.93, 0.52, 0.025, '#e6bd88', 0.06); dot(c, 0.33, 0.31, 0.16, '#77bd5c', 0.055); c.restore();
    }
  }
  boxSprite(kind) {
    return this.sprite('box-' + kind, 1.3, 1.5, 0.15, 0.35, c => {
      shadow(c, 0.54, 0.9, 0.56, 0.18, 0.5);
      if (kind === 'snow') { ball(c, 0.5, 0.48, 0.45, '#ffffff', '#b9d6e8'); for (const [x, y, r] of [[0.32, 0.6, 0.07], [0.62, 0.7, 0.09], [0.68, 0.36, 0.06], [0.42, 0.3, 0.05]]) dot(c, x, y, r, 'rgba(140,180,205,.3)', r * 0.6); return; }
      if (kind === 'gift') {
        rr(c, 0.08, 0.1, 0.84, 0.82, 0.07, grad(c, 0, 0.1, 0, 0.92, '#a77bec', '#7446c0')); for (let i = 0; i < 8; i++) dot(c, 0.18 + (i % 4) * 0.21, 0.48 + Math.floor(i / 4) * 0.25, 0.03, 'rgba(255,255,255,.45)');
        rr(c, 0.42, 0.1, 0.16, 0.82, 0, grad(c, 0.42, 0, 0.58, 0, '#ffe27a', '#f2b91f')); rr(c, 0.04, 0.02, 0.92, 0.26, 0.06, grad(c, 0, 0, 0, 0.28, '#c3a0f7', '#9264da')); rr(c, 0.42, 0.02, 0.16, 0.26, 0, '#ffd84d');
        for (const s of [-1, 1]) { c.save(); c.translate(0.5, 0.02); c.rotate(s * 0.45); dot(c, s * 0.16, -0.06, 0.17, '#f2b91f', 0.1); dot(c, s * 0.16, -0.06, 0.08, '#c98f0c', 0.045); c.restore(); } ball(c, 0.5, 0, 0.075, '#fff0a8', '#f2b91f');
      } else {
        rr(c, 0.05, 0.02, 0.9, 0.92, 0.06, '#8d5a2f'); for (let i = 0; i < 4; i++) rr(c, 0.08, 0.05 + i * 0.215, 0.84, 0.195, 0.02, grad(c, 0, 0.05 + i * 0.215, 0, 0.245 + i * 0.215, '#e5b57a', '#cb9355'));
        line(c, [0.2, 0.78, 0.8, 0.18], 0.13, '#a87040'); line(c, [0.2, 0.78, 0.8, 0.18], 0.09, '#d9a566'); for (const x of [0.05, 0.8]) rr(c, x, 0.02, 0.15, 0.92, 0.03, grad(c, x, 0, x + 0.15, 0, '#dca86a', '#b57c45')); for (const y of [0.02, 0.78]) rr(c, 0.05, y, 0.9, 0.15, 0.03, grad(c, 0, y, 0, y + 0.15, '#ebbf88', '#bb8248'));
        for (const x of [0.12, 0.88]) for (const y of [0.09, 0.86]) { dot(c, x, y, 0.028, '#7d6a58'); dot(c, x - 0.008, y - 0.008, 0.011, '#e8dccd'); }
      }
    });
  }

  /* ================= every frame ================= */
  animate(w, dt) { // turns plain positions into lively body motion
    const a = this.a, p = w.player, dx = p.x - a.px, dy = p.y - a.py, sp = dt > 0 ? Math.hypot(dx, dy) / dt : 0, vx = dt > 0 ? dx / dt : 0, vz = dt > 0 ? (p.z - a.z) / dt : 0;
    const k = r => 1 - Math.exp(-dt * r), flying = p.z > 0.02;
    const target = flying || p.jump ? 0 : Math.min(1, sp / 1.5);
    a.stride += (target - a.stride) * k(14); if (!flying) a.walk += sp * dt * 4.8;
    a.lx += (p.fx - a.lx) * k(16); a.ly += (p.fy - a.ly) * k(16); a.lead += (p.fx * (p.moving ? 0.7 : 0.2) - a.lead) * k(2); a.air += ((flying ? 1 : 0) - a.air) * k(20);
    const spring = (v, vel, to, stiff, damp) => { a[vel] += ((to - a[v]) * stiff - a[vel] * damp) * dt; a[v] += a[vel] * dt; };
    spring('sq', 'sqv', p.crouch ? -0.2 : flying ? clamp(vz * 0.035, -0.05, 0.12) : 0, 380, 20);
    spring('sx', 'sxv', clamp(vx * 0.09, -0.4, 0.4), 120, 9); spring('sy', 'syv', clamp(-vz * 0.12, -0.35, 0.35), 160, 11);
    if (!flying && a.stride > 0.6) { const f = Math.floor(a.walk / Math.PI); if (f !== a.foot) { a.foot = f; this.puff(p.x + 0.5 - p.fx * 0.15, p.y + 0.87, 1, 0.3); } }
    for (const b of w.boxes) if (b.slide && (a.dust -= dt) <= 0) { a.dust = 0.08; this.puff(b.dx + 0.5 - b.slide.x * 0.42, b.dy + 0.9 - b.slide.y * 0.3, 1, 0.5); }
    a.px = p.x; a.py = p.y; a.z = p.z;
    this.gate += ((w.gateOpen ? 1 : 0) - this.gate) * k(5);
    const [tx, ty] = this.target(w); this.ox += (tx - this.ox) * k(9); this.oy += (ty - this.oy) * k(9);
  }

  draw(w, dt, paused) {
    if (this.world !== w) this.build(w);
    if (!paused) this.animate(w, dt);
    this.clock = (this.clock || 0) + dt;
    const c = this.c, th = THEMES[w.level.theme], t = this.clock, k = this.ts * this.dpr, p = w.player, a = this.a, home = w.level.theme === 'home';
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = th.out; c.fillRect(0, 0, this.cv.width, this.cv.height);
    c.setTransform(k, 0, 0, k, this.ox * this.dpr, this.oy * this.dpr);
    c.drawImage(this.layer, -PAD, -PAD, this.lw, this.lh);
    const vx0 = -this.ox / this.ts - 1.5, vy0 = -this.oy / this.ts - 1.5, vx1 = vx0 + this.W / this.ts + 3, vy1 = vy0 + this.H / this.ts + 3.6;
    const seen = (x, y, m = 0) => x > vx0 - m && x < vx1 + m && y > vy0 - m && y < vy1 + m;

    this.each(w, (x, y, q) => { // moving water
      if ((q !== '~' && q !== 'W') || !seen(x, y)) return;
      const s = x * 1.7 + y * 2.3, o = Math.sin(t * 1.6 + s) * 0.12, f = (t * 0.45 + s) % 1;
      line(c, [x + 0.22 + o, y + 0.36, x + 0.36 + o, y + 0.28, x + 0.5 + o, y + 0.36], 0.035, 'rgba(255,255,255,.7)');
      line(c, [x + 0.5 - o, y + 0.72, x + 0.62 - o, y + 0.65, x + 0.74 - o, y + 0.72], 0.03, `rgba(255,255,255,${0.55 * Math.sin(f * Math.PI)})`);
      if ((x * 3 + y * 5) % 4 === 0) { const g = Math.max(0, Math.sin(t * 2.4 + s)) * 0.06; if (g > 0.01) { line(c, [x + 0.7 - g, y + 0.3, x + 0.7 + g, y + 0.3], 0.02, '#fff'); line(c, [x + 0.7, y + 0.3 - g, x + 0.7, y + 0.3 + g], 0.02, '#fff'); } }
    });

    for (const q of w.pads) {
      const s = 1 + Math.sin(t * 3) * 0.05; dot(c, q.x + 0.5, q.y + 0.52, 0.47 * s, 'rgba(255,225,110,.35)'); dot(c, q.x + 0.5, q.y + 0.52, 0.39, 'rgba(255,255,255,.6)');
      c.save(); c.translate(q.x + 0.5, q.y + 0.52); c.rotate(Math.sin(t * 1.5) * 0.15); glyph(c, '⭐', 0, 0, 0.52 * s); c.restore();
    }
    for (const s of w.stones) {
      const [col, sym, dark] = STONE[s.color], x = s.x + 0.5, y = s.y + 0.5, next = w.phase === 'do' && w.task.type === 'stones' && w.task.order[w.progress] === s.color;
      s.sink = (s.sink || 0) + ((Math.hypot(p.x - s.x, p.y - s.y) < 0.5 && p.z < 0.1 ? 1 : 0) - (s.sink || 0)) * Math.min(1, dt * 14); const d = s.sink * 0.06;
      if (next) this.drawCall(c, x, y, t, s.x, 1.1);
      if (s.lit || next) dot(c, x, y + 0.04, 0.53 + Math.sin(t * 4) * 0.04, s.lit ? 'rgba(255,255,200,.55)' : 'rgba(255,255,255,.4)', 0.49);
      dot(c, x, y + 0.1, 0.44, '#8c8577', 0.4); dot(c, x, y + 0.02 + d, 0.44, '#ded7c8', 0.4); dot(c, x, y + 0.02 + d, 0.35, dark, 0.31); dot(c, x, y - 0.01 + d, 0.335, col, 0.29); dot(c, x - 0.09, y - 0.14 + d, 0.15, 'rgba(255,255,255,.3)', 0.07, -0.3);
      glyph(c, s.lit ? '✔' : sym, x, y + d, 0.32, '#fff');
    }
    this.drawPortal(c, w, t);

    /* everything that can stand in front of something else */
    const list = [], add = (z, f) => list.push([z, f]);
    for (const q of this.props) {
      if (!seen(q.x, q.y, Math.max(q.W, q.H))) continue;
      if (q.tree) add(q.base, () => {
        const X = q.x + 0.5, Y = q.y + 0.88, behind = o => Math.abs(o.x - q.x) < 0.75 && o.y < q.y && o.y > q.y - 1.7;
        const hide = behind(p) || w.items.some(i => w.itemActive(i) && behind(i)) || w.stones.some(behind); q.fade += ((hide ? 0.5 : 1) - q.fade) * Math.min(1, dt * 8);
        this.put(c, q.trunk, X, Y); c.save(); c.globalAlpha = q.fade; c.translate(X, Y); c.transform(1, 0, Math.sin(t * 1.3 + q.x * 1.7 + q.y) * 0.03, 1 + Math.sin(t * 1.9 + q.x) * 0.008, 0, 0); this.put(c, q.tree, 0, 0); c.restore();
      });
      else add(q.base - (q.ch === 'L' ? 0.3 : 0), () => {
        this.put(c, q.img, q.x, q.y);
        if (q.ch === 'H') for (let i = 0; i < 3; i++) { const u = (t * 0.25 + i / 3) % 1; dot(c, q.x + q.W - 0.76 + Math.sin(u * 5 + i) * 0.12 + u * 0.3, q.y - 1.05 - u * 1.1, 0.09 + u * 0.16, `rgba(255,255,255,${0.55 * (1 - u)})`); }
      });
    }
    this.each(w, (x, y, q) => { if (q === 'G') add(y + 0.5, () => this.drawGate(c, w, x, y)); });
    for (const b of w.boxes) add(b.dy + 0.5, () => {
      const pop = b.locked ? (b.pop = Math.min(1, (b.pop || 0) + dt * 3)) : 0, s = pop && pop < 1 ? Math.sin(pop * 9) * (1 - pop) * 0.12 : 0, call = w.wantsBox(b) && !b.slide && !p.pushing, e = call ? this.excite(t, b.hx) : { up: 0, turn: 0 }, tilt = b.slide ? Math.sin(t * 26) * 0.008 : e.turn * 0.35;
      if (call) this.drawCall(c, b.dx + 0.5, b.dy + 0.5, t, b.hx, 1.25);
      c.save(); c.translate(b.dx + 0.5, b.dy + 0.92 - e.up * 0.4); c.scale(1 + s, 1 - s); c.rotate(tilt); this.put(c, this.boxSprite(['gift', 'snow'].includes(w.level.box) ? w.level.box : 'box'), -0.5, -0.92); c.restore();
      if (b.locked) glyph(c, '⭐', b.dx + 0.5, b.dy + 0.45, 0.5 + s);
    });
    for (const i of w.items) if (w.itemShown(i)) add(i.y + 0.3, () => this.drawItem(c, i, t, w.itemActive(i)));
    if (w.cat) add(w.cat.y + 0.45, () => this.drawPet(c, w.cat, p, t, dt));
    if (w.follow) add(w.follow.y + 0.4, () => this.drawFollower(c, w.follow, t));
    for (const q of w.shells) add(q.y + 0.5, () => this.drawEgg(c, q, t));
    for (const h of w.shots) add(h.y + 0.8, () => { const s = 1 + Math.sin(t * 30) * 0.12; dot(c, h.x + 0.5, h.y + 0.35, 0.26, 'rgba(255,150,190,.35)'); glyph(c, '♥', h.x + 0.5 - h.vx * 0.32, h.y + 0.37 - h.vy * 0.32, 0.24, '#ffb3cf'); glyph(c, '♥', h.x + 0.5, h.y + 0.35, 0.44 * s, '#ff3f86'); });
    for (const q of w.places) add(q.y + 0.5, () => this.drawPlace(c, w, q, t));
    for (const n of w.npcs) add(n.y + 0.5, () => {
      const dx = p.x - n.x, dy = p.y - n.y, l = Math.hypot(dx, dy) || 1, calls = w.wantsNpc(n), hop = calls ? Math.max(0, Math.sin(t * 5)) * 0.07 : 0;
      shadow(c, n.x + 0.54, n.y + 0.9, 0.36, 0.13, 0.5);
      drawPerson(c, n.id, n.x + 0.5, n.y + 0.92 - hop, { dx: l > 5 ? Math.sin(t * 0.5 + n.x) * 0.5 : dx / l * 0.85, dy: Math.max(-0.4, dy / l), t, wave: calls && l > 1.6, talk: w.phase === 'dialog' && w.task.by === n.id, sx: Math.sin(t * 1.1 + n.x) * 0.06 });
      if (calls) { const b = Math.abs(Math.sin(t * 3.5)) * 0.12, y = n.y - 0.6 - b; dot(c, n.x + 0.5, y + 0.03, 0.27, 'rgba(0,0,0,.15)'); dot(c, n.x + 0.5, y, 0.26, '#fff'); glyph(c, w.carry ? w.carry.icon : '❗', n.x + 0.5, y, 0.35); }
    });
    add(p.y + 0.5, () => {
      const s = 1 - p.z * 0.4; shadow(c, p.x + 0.52, p.y + 0.88, 0.32 * s, 0.12 * s, 0.55 * s);
      drawPerson(c, 'girl', p.x + 0.5, p.y + 0.9 - p.z, { dx: a.lx, dy: a.ly, walk: a.walk, stride: a.stride, t, air: a.air, push: p.pushing, wave: w.reload > 0, carry: !!w.carry, sq: a.sq, sx: a.sx, sy: a.sy, talk: false });
      if (w.carry) glyph(c, w.carry.icon, p.x + 0.5 + a.sx * 0.12, p.y - 0.28 - p.z - Math.abs(Math.cos(a.walk)) * 0.04 * a.stride, 0.6);
    });
    this.puffs = this.puffs.filter(s => (s.life -= dt * 1.9) > 0);
    for (const s of this.puffs) add(s.y - 0.36, () => { s.x += s.vx * dt; s.y += s.vy * dt; dot(c, s.x, s.y, s.r * (1.9 - s.life), `rgba(${s.col},${s.life * 0.6})`); });
    list.sort((q, r) => q[0] - r[0]).forEach(q => q[1]());

    this.drawAir(c, w, t, home);
    this.sparks = this.sparks.filter(s => (s.life -= dt * 1.1) > 0);
    for (const s of this.sparks) {
      s.vy += 5 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.rot += dt * 6; c.globalAlpha = Math.min(1, s.life * 2);
      if (s.star) glyph(c, '★', s.x, s.y, s.r * 4, s.c); else { c.save(); c.translate(s.x, s.y); c.rotate(s.rot); rr(c, -s.r, -s.r * 0.6, s.r * 2, s.r * 1.2, 0.02, s.c); c.restore(); }
    }
    c.globalAlpha = 1;
  }

  drawEgg(c, q, t) { // a surprise egg; every heart adds a crack
    const x = q.x + 0.5, y = q.y + 0.9, e = this.excite(t, q.x + q.y);
    this.drawCall(c, x, q.y + 0.5, t, q.x, 1.25);
    shadow(c, x + 0.03, y, 0.42, 0.13, 0.55);
    c.save(); c.translate(x, y); c.rotate(Math.sin(t * 45) * 0.12 * q.shake + e.turn * 0.4); c.scale(1 + q.shake * 0.08, 1 - q.shake * 0.08);
    c.beginPath(); c.moveTo(0, -0.98); c.bezierCurveTo(0.3, -0.98, 0.42, -0.55, 0.4, -0.34); c.bezierCurveTo(0.38, 0.04, -0.38, 0.04, -0.4, -0.34); c.bezierCurveTo(-0.42, -0.55, -0.3, -0.98, 0, -0.98);
    const g = c.createRadialGradient(-0.12, -0.68, 0.05, 0, -0.45, 0.62); g.addColorStop(0, '#fffdf5'); g.addColorStop(0.6, '#d9ccff'); g.addColorStop(1, '#a58be0'); c.fillStyle = g; c.fill();
    c.save(); c.clip(); [[-0.2, -0.3, 0.09, '#ff9cc2'], [0.17, -0.2, 0.08, '#ffd84d'], [0.2, -0.56, 0.08, '#7fd6f5'], [-0.12, -0.62, 0.07, '#8fdc9a'], [0.02, -0.84, 0.06, '#ff9cc2'], [-0.32, -0.5, 0.05, '#ffd84d']].forEach(([a, b, r, col]) => dot(c, a, b, r, col)); c.restore();
    const crack = pts => { c.beginPath(); pts.forEach(([a, b], i) => c[i ? 'lineTo' : 'moveTo'](a, b)); c.lineWidth = 0.035; c.lineJoin = 'round'; c.strokeStyle = '#5b4390'; c.stroke(); };
    if (q.hits > 0) crack([[-0.02, -0.96], [0.06, -0.8], [-0.06, -0.68], [0.05, -0.55]]);
    if (q.hits > 1) { crack([[-0.38, -0.48], [-0.24, -0.4], [-0.14, -0.5], [0.02, -0.4], [0.14, -0.5], [0.26, -0.4], [0.38, -0.46]]); dot(c, 0, -0.45, 0.09, 'rgba(255,250,190,.75)'); }
    c.restore();
  }
  purr() { this.love = 1; } // hearts when a task is done
  drawPet(c, q, p, t, dt) {
    const s = q.look = q.look || { x: q.x, y: q.y, dx: 0, dy: 1, walk: 0, stride: 0, still: 1 }, vx = q.x - s.x, vy = q.y - s.y, d = Math.hypot(vx, vy), sp = dt > 0 ? d / dt : 0, k = Math.min(1, dt * 12);
    s.x = q.x; s.y = q.y;
    if (sp > 0.3) { s.still = 0; s.dx += (vx / d - s.dx) * k; s.dy += (vy / d - s.dy) * k; } else s.still += dt;
    const sit = s.still > 0.35; if (sit) { s.dx += (Math.sign(p.x - q.x) * 0.3 - s.dx) * k; s.dy += (1 - s.dy) * k; }
    s.stride += (Math.min(1, sp / 1.5) - s.stride) * k; s.walk += Math.min(sp, 4) * dt * 7;
    shadow(c, q.x + 0.52, q.y + 0.88, 0.27 - q.z * 0.1, 0.1, 0.5);
    drawCat(c, q.x + 0.5, q.y + 0.9 - q.z, { dx: s.dx, dy: s.dy, walk: s.walk, stride: s.stride, t, sit });
    if (this.love > 0) { this.love -= dt * 0.55; const u = 1 - this.love; for (const i of [-1, 0, 1]) { c.globalAlpha = Math.max(0, Math.min(1, this.love * 2)); glyph(c, '♥', q.x + 0.5 + i * 0.2 + Math.sin(t * 4 + i) * 0.04, q.y + 0.2 - u * 0.7 - (i ? 0 : 0.15), 0.26, '#ff5f97'); } c.globalAlpha = 1; }
  }
  drawFollower(c, f, t) {
    const hop = f.moving ? Math.abs(Math.sin(t * 11)) * 0.13 : 0, x = f.x + 0.5;
    shadow(c, x + 0.02, f.y + 0.86, 0.27, 0.1, 0.5);
    c.save(); c.translate(x, f.y + 0.83 - f.z - hop); c.rotate(f.moving ? Math.sin(t * 11) * 0.09 : 0); glyph(c, f.it.icon, 0, -0.34, 0.7); c.restore();
  }
  drawPlace(c, w, q, t) { // basket, box, little house... with a bubble that shows what belongs in it
    const call = w.wantsPlace(q), x = q.x + 0.5, e = call ? this.excite(t, q.x) : { up: 0, turn: 0 };
    if (call) this.drawCall(c, x, q.y + 0.5, t, q.x, 1.3);
    shadow(c, x + 0.03, q.y + 0.9, 0.44, 0.14, 0.55);
    c.save(); c.translate(x, q.y + 0.9 - e.up * 0.4); c.rotate(e.turn * 0.35); glyph(c, q.icon, 0, -0.45, 0.95); c.restore();
    q.got.forEach((s, i) => glyph(c, s, x + (i - (q.got.length - 1) / 2) * 0.32, q.y + 0.12, 0.38));
    if (w.phase !== 'do' || w.task.type !== 'sort') return;
    const want = [...new Set(w.items.filter(i => !i.done && w.task.put[i.id] === q.id).map(i => i.icon))];
    if (!want.length) return;
    const W = want.length * 0.42 + 0.16, y = q.y - 0.5 - Math.abs(Math.sin(t * 2.5)) * 0.06;
    rr(c, x - W / 2, y - 0.25, W, 0.5, 0.22, 'rgba(255,255,255,.94)');
    want.forEach((s, i) => glyph(c, s, x + (i - (want.length - 1) / 2) * 0.42, y, 0.34));
  }
  drawItem(c, i, t, active) {
    const x = i.x + 0.5, animal = '🐰🐱🦆🐿️🦔🐤🐑🐶🐢🦌🦉🐦🐄🦀🐒🐧🦜🐞'.includes(i.icon), balloon = i.icon === '🎈', s = i.x * 1.3 + i.y;
    const beat = (t * 1.1 + s) % 1, up = animal ? (beat < 0.45 ? Math.sin(beat / 0.45 * Math.PI) * 0.2 : 0) : balloon ? 0.15 + Math.sin(t * 1.7 + s) * 0.08 : 0.06 + Math.sin(t * 2.6 + s) * 0.05, e = active ? this.excite(t, s) : { up: 0, turn: 0 };
    if (active) this.drawCall(c, x, i.y + 0.5, t, s);
    shadow(c, x + 0.02, i.y + 0.86, 0.3 - up * 0.3, 0.1, 0.5);
    c.save(); c.translate(x, i.y + 0.83 - up - e.up); const q = animal && up === 0 ? Math.max(0, 0.62 - beat) * 0.5 : 0; c.scale(1 + q, 1 - q); c.rotate(Math.sin(t * (animal ? 1.2 : 2) + s) * 0.08 + e.turn); glyph(c, i.icon, 0, -0.34, 0.7); c.restore();
  }
  drawPortal(c, w, t) {
    const on = w.phase === 'portal' || w.phase === 'won', x = w.portal.x + 0.5, y = w.portal.y + 0.5;
    this.glow = (this.glow || 0) + ((on ? 1 : 0) - (this.glow || 0)) * 0.08;
    c.save(); c.translate(x, y);
    if (this.glow < 0.02) { c.rotate(t * 0.2); c.setLineDash([0.16, 0.14]); c.beginPath(); c.arc(0, 0, 0.36, 0, 7); c.lineWidth = 0.06; c.strokeStyle = 'rgba(150,100,220,.45)'; c.stroke(); c.setLineDash([]); c.restore(); return; }
    c.scale(this.glow, this.glow); const g = c.createRadialGradient(0, 0, 0.2, 0, 0, 1); g.addColorStop(0, 'rgba(200,140,255,.75)'); g.addColorStop(1, 'rgba(200,140,255,0)'); dot(c, 0, 0, 1 + Math.sin(t * 3) * 0.08, g);
    ball(c, 0, 0, 0.52, '#e9d2ff', '#7438dc');
    for (let arm = 0; arm < 4; arm++) { c.beginPath(); for (let i = 0; i <= 14; i++) { const r = 0.05 + i * 0.031, q = arm * 1.571 + i * 0.22 - t * 3.2; c[i ? 'lineTo' : 'moveTo'](Math.cos(q) * r, Math.sin(q) * r); } c.lineWidth = 0.06; c.lineCap = 'round'; c.strokeStyle = arm % 2 ? 'rgba(255,255,255,.85)' : 'rgba(255,190,240,.85)'; c.stroke(); }
    for (let i = 0; i < 7; i++) { const u = (t * 0.6 + i / 7) % 1, q = i * 2.4; glyph(c, '✦', Math.cos(q) * 0.5, Math.sin(q) * 0.3 - u * 0.9, 0.2 * (1 - u), i % 2 ? '#fff' : '#ffd6f5'); }
    c.restore();
  }
  drawGate(c, w, x, y) {
    const o = this.gate, half = 0.43 * (1 - o * 0.82);
    shadow(c, x + 0.5, y + 0.95, 0.6, 0.14, 0.4);
    for (const s of [0, 1]) for (let i = 0; i < 2; i++) { const W = half / 2, X = s ? x + 0.93 - (i + 1) * W : x + 0.07 + i * W; rr(c, X + 0.008, y - 0.12, Math.max(0.03, W - 0.016), 1.06, [0.08, 0.08, 0.02, 0.02], grad(c, 0, y - 0.1, 0, y + 0.95, '#dca269', '#a86d3c')); }
    for (const Y of [0.14, 0.64]) for (const s of [0, 1]) rr(c, s ? x + 0.93 - half : x + 0.07, y + Y, half, 0.1, 0.02, '#8a5630');
    for (const X of [-0.04, 0.9]) { rr(c, x + X, y - 0.26, 0.14, 1.22, 0.04, grad(c, x + X, 0, x + X + 0.14, 0, '#b57c48', '#7b4d29')); ball(c, x + X + 0.07, y - 0.28, 0.09, '#ffe9a0', '#e0a52a'); }
    if (o < 0.5) { c.globalAlpha = 1 - o * 2; glyph(c, '🔒', x + 0.5, y + 0.44 - o * 0.6, 0.42); c.globalAlpha = 1; }
  }
  // "Look at me!": turning rays, a widening ring and twinkling stars behind a thing she needs.
  drawCall(c, x, y, t, s, size = 1) {
    const q = calm ? 0 : t, u = calm ? 0.4 : (t * 0.7 + s * 0.37) % 1;
    c.save(); c.translate(x, y);
    dot(c, 0, 0, 0.52 * size, 'rgba(255,240,130,.4)');
    c.save(); c.rotate(q * 0.8 + s); c.fillStyle = 'rgba(255,244,150,.6)';
    for (let i = 0; i < 8; i++) { c.rotate(Math.PI / 4); c.beginPath(); c.moveTo(-0.05, 0.3 * size); c.lineTo(0.05, 0.3 * size); c.lineTo(0.12, 0.72 * size); c.lineTo(-0.12, 0.72 * size); c.fill(); }
    c.restore();
    c.beginPath(); c.arc(0, 0, (0.4 + u * 0.5) * size, 0, 7); c.lineWidth = 0.06; c.strokeStyle = `rgba(255,255,255,${0.9 * (1 - u)})`; c.stroke();
    for (let i = 0; i < 3; i++) { const v = calm ? 0.5 : (t * 0.8 + i / 3 + s) % 1, r = i * 2.1 + s; glyph(c, '✦', Math.cos(r) * 0.55 * size, Math.sin(r) * 0.45 * size, 0.3 * Math.sin(v * Math.PI), '#fff'); }
    c.restore();
  }
  // Every two seconds: a hop and a wiggle.
  excite(t, s) {
    const u = calm ? 1 : (t * 0.5 + s * 0.23) % 1 / 0.35;
    return u < 1 ? { up: Math.sin(u * Math.PI) * 0.22, turn: Math.sin(u * Math.PI * 5) * 0.22 * (1 - u) } : { up: 0, turn: 0 };
  }
  drawAir(c, w, t, home) { // butterflies, falling petals, cloud shadows, dust in the sunlight
    if (calm) return;
    for (const f of this.flies) {
      const x = f.x + Math.sin(t * 0.31 + f.s) * 2.4 + Math.sin(t * 1.1 + f.s) * 0.4, y = f.y + Math.cos(t * 0.27 + f.s * 2) * 1.6 + Math.sin(t * 2.3 + f.s) * 0.18, flap = 0.25 + Math.abs(Math.sin(t * 11 + f.s)) * 0.75;
      shadow(c, x, y + 0.7, 0.13, 0.05, 0.3); c.save(); c.translate(x, y); c.rotate(Math.sin(t * 0.9 + f.s) * 0.5);
      for (const s of [-1, 1]) { dot(c, s * 0.075 * flap, -0.035, 0.085 * flap, f.c, 0.095, s * 0.5); dot(c, s * 0.055 * flap, 0.06, 0.06 * flap, f.c, 0.065); dot(c, s * 0.08 * flap, -0.04, 0.03 * flap, 'rgba(255,255,255,.7)', 0.035); }
      line(c, [0, -0.07, 0, 0.08], 0.028, '#4a342b'); c.restore();
    }
    const snow = w.level.theme === 'snow', n = snow ? 36 : home ? 12 : 9, vw = this.W / this.ts, vh = this.H / this.ts, X0 = -this.ox / this.ts, Y0 = -this.oy / this.ts;
    for (let i = 0; i < n; i++) {
      const u = (t * (home ? 0.02 : 0.05) + i * 0.137) % 1, x = X0 + ((i * 0.618 + u * 0.35) % 1) * vw + Math.sin(t + i) * 0.3, y = Y0 + (home ? 1 - u : u) * vh;
      if (home) dot(c, x, y, 0.022, `rgba(255,250,210,${0.55 * Math.sin(u * Math.PI)})`);
      else { const party = w.level.theme === 'party'; c.globalAlpha = 0.8 * Math.sin(u * Math.PI); dot(c, x, y, 0.07, party ? ['#ff7aa8', '#ffd84d', '#6bd0ff'][i % 3] : w.level.theme === 'forest' ? '#d9e27a' : snow ? '#fff' : '#ffc4dc', snow ? 0.07 : 0.035, t * 1.5 + i); c.globalAlpha = 1; }
    }
    if (home) return;
    const cloud = this.sprite('cloud', 6, 3.4, 3, 1.7, q => { for (const [x, y, r] of [[-1.2, 0.1, 1.3], [0, -0.2, 1.5], [1.3, 0.15, 1.25]]) { const g = q.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(25,60,45,.17)'); g.addColorStop(1, 'rgba(25,60,45,0)'); dot(q, x, y, r, g); } });
    for (let i = 0; i < 3; i++) this.put(c, cloud, ((t * 0.35 + i * 11) % (w.w + 12)) - 6, 2.5 + i * 4.6);
  }
}
