/* The characters. Units: 1 = one tile, y grows downwards, 0 = the ground. */
const PEOPLE = {
  girl: { skin: '#fdd9b8', shade: '#f0b88f', hair: '#8a4b2a', shine: '#b87042', style: 'tails', top: '#ff7aa8', low: '#e4558a', trim: '#fff', dress: true, shoe: '#d6336c', size: 0.96 },
  M: { skin: '#fdd9b8', shade: '#f0b88f', hair: '#6f3a20', shine: '#9c5c38', style: 'long', top: '#a477e0', low: '#8455c4', trim: '#f3e6ff', dress: true, shoe: '#5d3b8c', size: 1.2 },
  D: { skin: '#f8cda6', shade: '#e2a679', hair: '#4a3020', shine: '#74503a', style: 'short', top: '#4c9bdc', low: '#3179b8', trim: '#e3f2ff', trousers: '#44546a', shoe: '#33291f', size: 1.26 },
  1: { skin: '#cf9568', shade: '#b0764b', hair: '#2f1d16', shine: '#5c4034', style: 'buns', top: '#ffbf3f', low: '#ee9d1b', trim: '#fff6da', dress: true, shoe: '#c1571f', size: 0.96 },
  2: { skin: '#ffe0c4', shade: '#f0bd97', hair: '#e2a53c', shine: '#f7cb74', style: 'short', top: '#4fc087', low: '#319a66', trim: '#e4fff1', trousers: '#4b6a9b', shoe: '#c0392b', size: 0.96 }
};
const NAMES = { M: 'Mom', D: 'Dad', 1: 'Mia', 2: 'Leo' };

function rr(c, x, y, w, h, r, fill) { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = fill; c.fill(); }
function dot(c, x, y, r, fill, ry = r, rot = 0) { c.beginPath(); c.ellipse(x, y, r, ry, rot, 0, 6.2832); c.fillStyle = fill; c.fill(); }
function line(c, pts, w, color) {
  c.beginPath(); c.moveTo(pts[0], pts[1]);
  if (pts.length === 6) c.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]); else c.lineTo(pts[2], pts[3]);
  c.lineWidth = w; c.lineCap = 'round'; c.strokeStyle = color; c.stroke();
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* Pisyusha the kitten. pose: dx,dy look direction | walk phase, stride 0..1 | t time | sit true/false */
const CAT = { fur: '#a9b0bd', dark: '#7f8796', light: '#ffffff', ear: '#ffb9cb', eye: '#4fae7a', bow: '#ff5f97' };
function drawCat(c, x, y, { dx = 0, dy = 1, walk = 0, stride = 0, t = 0, sit = false } = {}) {
  const side = !sit && Math.abs(dx) > 0.4, back = !side && dy < -0.5, st = stride, bob = Math.abs(Math.sin(walk)) * 0.025 * st, sw = Math.sin(t * (sit ? 1.8 : 5)) * 0.05;
  c.save(); c.translate(x, y); if (dx < 0) c.scale(-1, 1);
  const tail = () => { const p = side ? [-0.2, -0.2, -0.42, -0.24, -0.34 + sw, -0.5] : [0.08, -0.08, 0.34, -0.06, 0.27 + sw, -0.36]; line(c, p, 0.075, CAT.dark); line(c, p, 0.05, CAT.fur); dot(c, p[4], p[5], 0.036, CAT.light); };
  const paw = (px, a, col) => { const lift = Math.max(0, Math.cos(a)) * 0.05 * st, go = side ? Math.sin(a) * 0.07 * st : 0; line(c, [px, -0.14, px + go, -0.03 - lift], 0.07, col); dot(c, px + go + (side ? 0.012 : 0), -0.025 - lift, 0.045, CAT.light, 0.03); };
  if (!back) tail();
  if (side) {
    paw(-0.13, walk + 3.14, CAT.dark); paw(0.1, walk, CAT.dark);
    dot(c, -0.02, -0.2 - bob, 0.215, CAT.fur, 0.125); for (const s of [-0.1, -0.02, 0.06]) line(c, [s, -0.315 - bob, s - 0.01, -0.25 - bob], 0.026, CAT.dark);
    dot(c, 0.0, -0.125 - bob, 0.14, CAT.light, 0.04);
    paw(-0.16, walk, CAT.fur); paw(0.13, walk + 3.14, CAT.fur);
  } else {
    dot(c, 0, -0.17 - bob, 0.145, CAT.fur, 0.165); if (!back) dot(c, 0, -0.17 - bob, 0.08, CAT.light, 0.12); else for (const s of [-0.24, -0.17, -0.1]) line(c, [-0.05, s - bob, 0.05, s - bob], 0.024, CAT.dark);
    paw(-0.07, walk, CAT.fur); paw(0.07, walk + 3.14, CAT.fur);
  }
  const hx = side ? 0.17 : 0, hy = -0.41 - bob;
  for (const s of [-1, 1]) for (const [k, col] of [[1, CAT.fur], [0.55, CAT.ear]]) {
    if (back && k < 1) continue;
    c.beginPath(); c.moveTo(hx + s * 0.1 - 0.065 * k, hy - 0.09); c.lineTo(hx + s * 0.125, hy - 0.09 - 0.15 * k); c.lineTo(hx + s * 0.1 + 0.065 * k, hy - 0.09); c.closePath(); c.fillStyle = col; c.fill();
  }
  dot(c, hx, hy, 0.19, CAT.fur, 0.16);
  for (const s of [-0.055, 0, 0.055]) line(c, [hx + s, hy - 0.15, hx + s * 0.8, hy - 0.095], 0.022, CAT.dark);
  if (!back) {
    const fx = hx + (side ? 0.035 : 0), shut = (t * 0.37) % 1 > 0.965;
    dot(c, fx, hy + 0.065, 0.095, CAT.light, 0.065);
    for (const s of [-1, 1]) {
      const ex = fx + s * 0.082;
      if (shut) line(c, [ex - 0.035, hy, ex, hy + 0.02, ex + 0.035, hy], 0.018, '#3b3440');
      else { dot(c, ex, hy - 0.002, 0.043, CAT.eye, 0.05); dot(c, ex, hy, 0.025, '#2b2430', 0.042); dot(c, ex + 0.012, hy - 0.02, 0.013, '#fff'); }
      dot(c, fx + s * 0.128, hy + 0.06, 0.03, 'rgba(255,140,170,.4)', 0.02);
      for (const w of [0.045, 0.08]) line(c, [fx + s * 0.09, hy + 0.055 + (w - 0.045) * 0.4, fx + s * 0.235, hy + w], 0.008, 'rgba(70,70,85,.55)');
      line(c, [fx, hy + 0.066, fx + s * 0.018, hy + 0.092, fx + s * 0.045, hy + 0.076], 0.012, '#6b5560');
    }
    dot(c, fx, hy + 0.048, 0.02, '#ff8fab', 0.015);
    for (const s of [-1, 1]) dot(c, hx + s * 0.05, hy + 0.17, 0.05, CAT.bow, 0.032, s * 0.35); dot(c, hx, hy + 0.17, 0.024, '#ffd84d');
  }
  if (back) tail();
  c.restore();
}

/* pose: dx,dy look direction | walk phase, stride 0..1 | t time | air 0..1 | push {x,y}
   carry, wave, talk true/false | sq squash (-) or stretch (+) | sx,sy hair and skirt swing */
function drawPerson(c, who, x, y, pose = {}) {
  const p = PEOPLE[who], seed = { girl: 0, M: 1.3, D: 2.1, 1: 0.7, 2: 2.9 }[who], t = (pose.t || 0) + seed;
  const turn = clamp(pose.dx || 0, -1, 1), dy = pose.dy === undefined ? 1 : pose.dy, back = dy < -0.55 && Math.abs(turn) < 0.8;
  const st = pose.stride || 0, ph = pose.walk || 0, air = pose.air || 0, push = pose.push, sq = clamp(pose.sq || 0, -0.3, 0.3);
  const sx = clamp(pose.sx || 0, -0.5, 0.5), sy = clamp(pose.sy || 0, -0.4, 0.4);
  const bob = Math.abs(Math.cos(ph)) * 0.045 * st, breath = Math.sin(t * 2.3) * 0.008 * (1 - st);
  c.save(); c.translate(x, y); c.scale(p.size * (1 - sq * 0.7), p.size * (1 + sq));
  c.rotate(turn * st * 0.06 + (push ? push.x * 0.13 : 0));
  const up = -bob - breath;

  /* legs */
  for (const s of [-1, 1]) {
    const a = ph + (s > 0 ? Math.PI : 0), hx = s * 0.075 * (1 - Math.abs(turn) * 0.35);
    const fx = hx + Math.sin(a) * 0.13 * turn * st + s * air * 0.05;
    const fy = -0.035 - Math.max(0, Math.cos(a)) * 0.085 * st + Math.sin(a) * 0.035 * dy * st - air * 0.07;
    line(c, [hx, -0.24 + up, (hx + fx) / 2 + turn * 0.02, (fy - 0.24) / 2, fx, fy], 0.095, p.trousers || p.skin);
    dot(c, fx + turn * 0.03, fy + 0.005, 0.07, p.shoe, 0.045); dot(c, fx + turn * 0.03 - 0.015, fy - 0.012, 0.028, 'rgba(255,255,255,.35)', 0.012);
  }

  /* arms: some poses put a hand behind the body */
  const arm = s => {
    const shx = s * 0.125, shy = -0.46 + up, a = ph + (s > 0 ? 0 : Math.PI);
    let ex = s * 0.21, ey = -0.35 + up, hx = s * 0.215 + Math.sin(a) * 0.12 * turn * st, hy = -0.255 + up - Math.abs(Math.sin(a)) * 0.05 * st + Math.sin(a) * 0.04 * dy * st;
    if (push) { hx = push.x ? push.x * 0.33 : s * 0.15; hy = -0.4 + push.y * 0.09 + s * 0.03 * push.x; ex = (shx + hx) / 2; ey = hy + 0.05; }
    else if (pose.carry) { hx = s * 0.23; hy = -0.98 + up; ex = s * 0.34; ey = -0.65 + up; }
    else if (pose.wave && s > 0) { hx = 0.34 + Math.sin(t * 9) * 0.06; hy = -0.8 + up; ex = 0.3; ey = -0.5 + up; }
    else if (air) { hx += (s * 0.36 - hx) * air; hy += (-0.66 - hy) * air; ex = s * 0.28; ey = -0.48; }
    line(c, [shx, shy, ex, ey, hx, hy], 0.075, p.skin); dot(c, hx, hy, 0.047, p.skin);
    line(c, [shx, shy, shx + (ex - shx) * 0.55, shy + (ey - shy) * 0.55], 0.1, p.top);
  };
  if (back || push) { arm(-1); arm(1); }
  if (p.style === 'long') { dot(c, sx * 0.1, -0.56 + up, 0.27, p.hair, 0.27); }

  /* body */
  const g = c.createLinearGradient(0, -0.52, 0, -0.1); g.addColorStop(0, p.top); g.addColorStop(1, p.low);
  c.beginPath();
  if (p.dress) {
    const hem = 0.235 + Math.abs(sy) * 0.12 + air * 0.03, sw = sx * 0.12;
    c.moveTo(-0.11, -0.52 + up); c.lineTo(0.11, -0.52 + up);
    c.quadraticCurveTo(0.15, -0.32 + up, hem + sw, -0.15 + sy * 0.1 + up);
    c.quadraticCurveTo(sw, -0.07 + up, -hem + sw, -0.15 + sy * 0.1 + up); c.quadraticCurveTo(-0.15, -0.32 + up, -0.11, -0.52 + up);
  } else c.roundRect(-0.155, -0.52 + up, 0.31, 0.32, 0.08);
  c.fillStyle = g; c.fill();
  if (p.dress) {
    c.save(); c.clip();
    line(c, [-0.3 + sx * 0.12, -0.155 + sy * 0.1 + up, sx * 0.12, -0.085 + up, 0.3 + sx * 0.12, -0.155 + sy * 0.1 + up], 0.03, p.trim);
    for (const [a, b] of [[-0.09, -0.27], [0.07, -0.24], [-0.01, -0.36]]) dot(c, a + sx * 0.06, b + up, 0.018, 'rgba(255,255,255,.6)');
    c.restore();
  } else { rr(c, -0.155, -0.37 + up, 0.31, 0.05, 0, p.trim); }
  if (!back) { c.beginPath(); c.arc(turn * 0.02, -0.52 + up, 0.065, 0, Math.PI); c.fillStyle = p.trim; c.fill(); }
  if (!back && !push) { arm(-1); arm(1); }

  /* head */
  c.translate(turn * 0.03, up * 1.3 - 0.7 + (air ? -0.01 : 0)); c.rotate(-sx * 0.06 + (pose.talk ? Math.sin(t * 5) * 0.03 : 0));
  const tail = s => {
    c.save(); c.translate(s * 0.235 - turn * 0.05, -0.02); c.rotate(sx * 0.9 * 0.8 + s * (-0.12 + sy * 1.1) + Math.sin(ph * 2) * 0.07 * st);
    c.beginPath(); c.moveTo(-0.04, 0); c.bezierCurveTo(-0.15, 0.09, -0.11, 0.27, s * 0.02, 0.32); c.bezierCurveTo(0.12, 0.26, 0.14, 0.09, 0.04, 0);
    c.fillStyle = p.hair; c.fill(); line(c, [-0.03, 0.07, -0.06, 0.15, -0.03, 0.22], 0.022, p.shine);
    dot(c, 0, 0, 0.05, '#ffd84d'); dot(c, -0.012, -0.014, 0.016, '#fff6cf'); c.restore();
  };
  if (p.style === 'tails') { tail(-1); tail(1); }
  if (p.style === 'buns') for (const s of [-1, 1]) { dot(c, s * 0.19 - turn * 0.03, -0.24, 0.105, p.hair); dot(c, s * 0.19 - turn * 0.03 - 0.03, -0.275, 0.035, p.shine, 0.022, -0.5); }
  dot(c, 0, -0.01, 0.268, p.hair, 0.262);
  if (!back) {
    for (const s of [-1, 1]) if (s * turn < 0.5) dot(c, s * 0.245 + turn * 0.05, 0.05, 0.045, p.shade, 0.055);
    dot(c, turn * 0.035, 0.035, 0.243, p.shade, 0.22); dot(c, turn * 0.04, 0.025, 0.24, p.skin, 0.215);
    // Fringe
    c.save(); c.beginPath(); c.ellipse(0, -0.01, 0.268, 0.262, 0, 0, 7); c.clip(); c.beginPath(); c.moveTo(-0.32, 0.02);
    if (p.style === 'short') { c.quadraticCurveTo(-0.22, -0.02, -0.2, -0.1); c.lineTo(-0.1, -0.075); c.lineTo(-0.03, -0.13); c.lineTo(0.06, -0.08); c.lineTo(0.13, -0.13); c.quadraticCurveTo(0.21, -0.04, 0.32, 0.02); }
    else { c.quadraticCurveTo(-0.2, 0.0, -0.08 + turn * 0.08, -0.15); c.quadraticCurveTo(0.12 + turn * 0.08, -0.03, 0.32, 0.03); }
    c.lineTo(0.32, -0.35); c.lineTo(-0.32, -0.35); c.fillStyle = p.hair; c.fill(); c.restore();
    // Face
    const blink = t % 3.7 < 0.13, fx = turn * 0.085, fy = clamp(dy, -0.6, 1) * 0.012 + 0.03;
    for (const s of [-1, 1]) {
      const ex = fx + s * 0.09 * (1 - Math.abs(turn) * 0.18), ew = 0.036 * (s * turn > 0 ? 1 - Math.abs(turn) * 0.25 : 1);
      if (blink) line(c, [ex - 0.03, fy, ex, fy + 0.014, ex + 0.03, fy], 0.018, '#3a2a24');
      else { dot(c, ex, fy, ew, '#3a2a24', 0.05); dot(c, ex + 0.011, fy - 0.018, 0.014, '#fff'); dot(c, ex - 0.01, fy + 0.02, 0.007, 'rgba(255,255,255,.7)'); }
      line(c, [ex - 0.032, fy - 0.075 - air * 0.02, ex, fy - 0.09 - air * 0.02, ex + 0.032, fy - 0.075 - air * 0.02], 0.014, p.hair);
      if (p.dress && !blink) line(c, [ex + s * 0.03, fy - 0.028, ex + s * 0.052, fy - 0.045], 0.012, '#3a2a24');
      dot(c, fx * 0.9 + s * 0.148, fy + 0.075, 0.042, 'rgba(255,105,120,.33)', 0.027);
    }
    dot(c, fx * 1.25, fy + 0.05, 0.015, p.shade, 0.011);
    const open = pose.talk ? 0.012 + Math.abs(Math.sin(t * 11)) * 0.032 : air ? 0.036 : 0;
    if (open) { dot(c, fx, fy + 0.108, 0.036, '#8d2f35', open); dot(c, fx, fy + 0.108 + open * 0.5, 0.02, '#ff8b94', open * 0.4); }
    else { c.beginPath(); c.arc(fx, fy + 0.07, 0.048, 0.35, Math.PI - 0.35); c.lineWidth = 0.018; c.strokeStyle = '#a8483f'; c.stroke(); }
  } else if (p.style === 'tails') line(c, [0, -0.25, 0.006, 0, 0, 0.2], 0.014, p.shine);
  c.beginPath(); c.arc(-0.01, -0.01, 0.205, -2.45, -1.5); c.lineWidth = 0.032; c.lineCap = 'round'; c.strokeStyle = p.shine; c.stroke();
  c.restore();
}
