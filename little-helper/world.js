/* Game rules only: no drawing, no sound. This lets the test play every level. */
const SOLID = new Set([...'#TRHESKACW']);
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const SPEED = 3, RADIUS = 0.3;
const PUSH = 1.9;      // top speed of a pushed box, tiles per second
const TOUCH = 0.801;   // distance between the girl and a box she touches
const HITS = 3, REACH_HEART = 5, HEART_SPEED = 9; // hearts to open an egg, how far they fly (tiles), how fast
const JUMP_TIME = 0.6, CROUCH = 0.16, HOP_TIME = 0.42;

class World {
  constructor(level, { cat = false, power = false } = {}) {
    this.power = power; this.shells = []; this.shots = []; this.reload = 0;
    this.level = level;
    this.h = level.map.length;
    this.w = level.map[0].length;
    this.grid = []; this.boxes = []; this.pads = []; this.items = []; this.npcs = []; this.stones = []; this.places = [];
    this.gateOpen = false; this.step = 0; this.phase = 'talk'; this.progress = 0;
    this.carry = null; this.follow = null; this.events = []; this.time = 0; this.idle = 0;
    this.pushTime = 0; this.pushBox = null;
    for (let y = 0; y < this.h; y++) {
      const row = [];
      for (let x = 0; x < this.w; x++) {
        let c = level.map[y][x];
        if (c === '@') { this.player = { x, y, fx: 0, fy: 1, moving: false, jump: null, hop: 0, vx: 0, vy: 0, z: 0, crouch: false, pushing: null }; c = '.'; }
        else if (c === 'P') { this.portal = { x, y }; c = '.'; }
        else if (c === 'x') { this.boxes.push({ x, y, hx: x, hy: y, dx: x, dy: y, locked: false, stuck: 0, slide: null }); c = '.'; }
        else if (c === 'o') { this.pads.push({ x, y }); c = '.'; }
        else if ('MD12'.includes(c)) { this.npcs.push({ id: c, x, y }); c = '.'; }
        else if ('3456'.includes(c)) { this.stones.push({ color: +c, x, y, lit: false }); c = '.'; }
        else if (level.places && level.places[c]) { this.places.push({ id: c, icon: level.places[c], x, y, got: [] }); c = '.'; }
        else if (/[a-z]/.test(c)) { const [icon, after] = [].concat(level.items[c]); this.items.push({ id: c, icon, after, x, y, taken: false, done: false }); c = '.'; }
        row.push(c);
      }
      this.grid.push(row);
    }
    if (cat) { // Pisyusha starts next to the girl
      const p = this.player, [dx, dy] = DIRS.find(([x, y]) => this.canStand(p.x + x, p.y + y)) || [0, 0];
      this.cat = this.trailFrom(p.x + dx, p.y + dy);
    }
  }

  get task() { return this.level.steps[this.step]; }
  npc(id) { return this.npcs.find(n => n.id === id); }
  tile(x, y) { return (this.grid[y] && this.grid[y][x]) || '#'; }
  isLow(x, y) { const t = this.tile(x, y); return t === '~' || t === 'L'; }
  boxAt(x, y) { return this.boxes.find(b => b.x === x && b.y === y); }
  isStatic(x, y) { // things that never move
    const t = this.tile(x, y);
    return SOLID.has(t) || (t === 'G' && !this.gateOpen) || this.npcs.some(n => n.x === x && n.y === y) || this.places.some(n => n.x === x && n.y === y) || this.shells.some(n => n.solid && n.x === x && n.y === y);
  }
  canStand(x, y) { return !this.isStatic(x, y) && !this.isLow(x, y) && !this.boxAt(x, y); }
  cell() { return { x: Math.round(this.player.x), y: Math.round(this.player.y) }; }

  itemActive(it) {
    if (it.taken || this.phase !== 'do') return false;
    const t = this.task;
    if (t.type === 'collect') return t.ids.includes(it.id);
    if (t.type === 'smash') return t.ids.includes(it.id) && !this.shells.some(s => s.it === it);
    if (t.type === 'sort') return !this.carry && it.id in t.put;
    if (t.type === 'care') return this.carry ? t.ids.includes(it.id) : t.id === it.id;
    return t.id === it.id; // bring, lead
  }
  itemShown(it) { // flowers to water are always there; things to sort stay in sight while she carries one of them
    return !!it.after || it.home || this.itemActive(it) || (!it.taken && this.phase === 'do' && this.task.type === 'sort' && it.id in this.task.put);
  }
  target(id) { return this.npc(id) || this.places.find(q => q.id === id); }

  /* ---- boxes ---- */
  boxFree(x, y) {
    return !this.isStatic(x, y) && !this.isLow(x, y) && this.tile(x, y) !== 'G' &&
      !(this.portal.x === x && this.portal.y === y) &&
      !this.stones.some(s => s.x === x && s.y === y) &&
      !this.items.some(i => !i.taken && i.x === x && i.y === y);
  }
  // Can this box still reach a free star spot? If not, it goes back to its start.
  boxCanFinish(box) {
    const goals = this.pads.filter(p => !this.boxes.some(b => b.locked && b.x === p.x && b.y === p.y));
    const free = (x, y) => this.boxFree(x, y) && !this.boxes.some(b => b.locked && b.x === x && b.y === y);
    const seen = new Set([box.x + ',' + box.y]), queue = [[box.x, box.y]];
    while (queue.length) {
      const [x, y] = queue.shift();
      if (goals.some(g => g.x === x && g.y === y)) return true;
      for (const [dx, dy] of DIRS) {
        const k = (x + dx) + ',' + (y + dy);
        if (seen.has(k) || !free(x + dx, y + dy)) continue;
        if (this.isStatic(x - dx, y - dy) || this.isLow(x - dx, y - dy)) continue;
        seen.add(k); queue.push([x + dx, y + dy]);
      }
    }
    return false;
  }
  // A box always belongs to one tile, but it glides there while the girl walks behind it.
  tryPush(dx, dy, dt) {
    const p = this.player, c = this.cell(), b = this.boxAt(c.x + dx, c.y + dy);
    const off = dx ? Math.abs(p.y - c.y) : Math.abs(p.x - c.x);
    const gap = b ? Math.abs(dx ? b.dx - p.x : b.dy - p.y) : 9;
    if (!b || b.locked || b.slide || off > 0.45 || gap > 0.9) { this.pushTime = 0; return; }
    p.pushing = { x: dx, y: dy };
    this.pushTime += dt;
    if (this.pushTime < 0.12) return;
    const nx = b.x + dx, ny = b.y + dy;
    if (!this.boxFree(nx, ny) || this.boxAt(nx, ny)) return;
    b.x = nx; b.y = ny; b.slide = { x: dx, y: dy, v: 0.6 };
    this.pushBox = b; this.pushTime = 0; this.idle = 0;
    this.emit('push');
  }
  moveBox(b, dt, held) {
    const s = b.slide, rem = Math.abs(b.x - b.dx) + Math.abs(b.y - b.dy);
    s.v = held ? Math.min(PUSH, s.v + dt * 8) : Math.max(0.5, Math.min(s.v, rem * 7));
    const d = Math.min(rem, s.v * dt);
    b.dx += s.x * d; b.dy += s.y * d;
    if (rem - d > 0.001) return;
    b.dx = b.x; b.dy = b.y; b.slide = null;
    if (this.pads.some(q => q.x === b.x && q.y === b.y)) { b.locked = true; this.emit('good', { x: b.x, y: b.y }); return; }
    const nx = b.x + s.x, ny = b.y + s.y;
    if (!held || !this.boxFree(nx, ny) || this.boxAt(nx, ny)) return;
    const left = s.v * dt - d; // keep gliding into the next tile without a pause
    b.x = nx; b.y = ny; b.slide = s; b.dx += s.x * left; b.dy += s.y * left; this.idle = 0;
    this.emit('push');
  }

  /* ---- walking ---- */
  blocked(px, py) {
    for (const ox of [-RADIUS, RADIUS]) for (const oy of [-RADIUS, RADIUS])
      if (!this.canStand(Math.round(px + ox), Math.round(py + oy))) return true;
    return false;
  }
  // One step of walking. Near a corner she rounds it by herself instead of stopping.
  walk(dx, dy) {
    const main = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y', d = main === 'x' ? dx : dy, o = main === 'x' ? 'y' : 'x';
    const bend = d ? this.corner(main, d) : 0;
    if (bend) { // the way round wins over the sideways push, otherwise the two would cancel out
      const p = this.player, next = { x: p.x, y: p.y }; next[o] += Math.sign(bend) * Math.min(Math.abs(bend), Math.hypot(dx, dy));
      if (!this.blocked(next.x, next.y)) { p[o] = next[o]; return; }
    }
    if (Math.abs(dx) > 0.0001) this.slide('x', dx);
    if (Math.abs(dy) > 0.0001) this.slide('y', dy);
  }
  corner(axis, d) { // how far to move sideways to get past what is ahead; 0 = nothing to do
    const p = this.player, o = axis === 'x' ? 'y' : 'x', s = Math.sign(d), c = this.cell();
    const next = { x: p.x, y: p.y }; next[axis] += d;
    if (!this.blocked(next.x, next.y)) return 0;
    const at = (along, side) => axis === 'x' ? [c.x + along, c.y + side] : [c.x + side, c.y + along];
    const lean = p[o] - c[o];
    if (this.canStand(...at(s, 0))) return Math.abs(lean) > 0.001 ? -lean : 0;
    const box = this.boxAt(...at(s, 0));
    if ((box && !box.locked) || this.isLow(...at(s, 0)) || Math.abs(lean) < 0.2) return 0; // boxes are for pushing, water is for hopping
    const side = Math.sign(lean);
    return this.canStand(...at(0, side)) && this.canStand(...at(s, side)) ? c[o] + side - p[o] : 0;
  }
  slide(axis, d) {
    const p = this.player, o = axis === 'x' ? 'y' : 'x';
    const next = { x: p.x, y: p.y }; next[axis] += d;
    for (const b of this.boxes) { // stay behind a gliding box, never inside it
      if (!b.slide) continue;
      const bx = axis === 'x' ? b.dx : b.dy, bo = axis === 'x' ? b.dy : b.dx, sg = Math.sign(d);
      if (Math.abs(p[o] - bo) > 0.78 || Math.sign(bx - p[axis]) !== sg) continue;
      const limit = bx - sg * TOUCH;
      if (sg * (next[axis] - limit) > 0) next[axis] = sg * (limit - p[axis]) > 0 ? limit : p[axis];
    }
    if (!this.blocked(next.x, next.y)) p[axis] = next[axis];
  }
  jumpSpot() {
    const p = this.player, c = this.cell();
    const ranked = DIRS.map(d => [d, d[0] * p.fx + d[1] * p.fy]).sort((a, b) => b[1] - a[1]);
    for (const [[dx, dy], dot] of ranked)
      if (dot > 0.3 && this.isLow(c.x + dx, c.y + dy) && this.canStand(c.x + 2 * dx, c.y + 2 * dy))
        return { x: c.x + 2 * dx, y: c.y + 2 * dy };
    return null;
  }
  jump() {
    const p = this.player;
    if (p.jump || p.hop > 0) return;
    const to = this.jumpSpot();
    if (to) { p.jump = { x0: p.x, y0: p.y, x1: to.x, y1: to.y, t: 0 }; this.idle = 0; } else p.hop = HOP_TIME;
    this.emit('jump');
  }

  /* ---- tasks ---- */
  emit(type, data) { this.events.push({ type, ...data }); }
  accept() { this.phase = 'do'; this.progress = 0; this.idle = 0; for (const s of this.stones) s.lit = false;
    if (this.task.type === 'smash') for (const id of this.task.ids) { // the eggs appear together with the task
      const it = this.items.find(q => q.id === id); this.shells.push({ x: it.x, y: it.y, it, hits: 0, shake: 0, solid: false }); this.emit('poof', { x: it.x, y: it.y });
    }
    this.checkPush();
  }

  /* ---- heart power ---- */
  heartTarget() { // hearts find the nearest egg by themselves, no aiming needed
    const p = this.player, d = s => Math.hypot(s.x - p.x, s.y - p.y);
    return this.shells.filter(s => d(s) < REACH_HEART).sort((a, b) => d(a) - d(b))[0] || null;
  }
  shoot() {
    const p = this.player;
    if (!this.power || this.reload > 0 || p.jump) return;
    const to = this.heartTarget(), dx = to ? to.x - p.x : p.fx, dy = to ? to.y - p.y : p.fy, l = Math.hypot(dx, dy) || 1;
    if (to) { p.fx = dx / l; p.fy = dy / l; }
    this.shots.push({ x: p.x + dx / l * 0.3, y: p.y + dy / l * 0.3, vx: dx / l, vy: dy / l, to, left: REACH_HEART + 0.5 });
    this.reload = 0.22; this.emit('piu');
  }
  moveHearts(dt) {
    const p = this.player; this.reload -= dt;
    for (const s of this.shells) {
      s.shake = Math.max(0, s.shake - dt * 3);
      const near = q => Math.hypot(q.x - s.x, q.y - s.y) < 1; // never close around the girl or the kitten
      if (!s.solid && !near(p) && !(this.cat && (near(this.cat) || this.cat.trail.some(near)))) s.solid = true;
    }
    this.shots = this.shots.filter(h => {
      if (h.to) { const dx = h.to.x - h.x, dy = h.to.y - h.y, l = Math.hypot(dx, dy) || 1; h.vx = dx / l; h.vy = dy / l; }
      const d = HEART_SPEED * dt; h.x += h.vx * d; h.y += h.vy * d; h.left -= d;
      const s = this.shells.find(q => Math.hypot(q.x - h.x, q.y - h.y) < 0.4);
      if (!s) return h.left > 0 && !(h.to && !this.shells.includes(h.to));
      s.hits++; s.shake = 1; this.idle = 0;
      if (s.hits < HITS) this.emit('crack', { x: s.x, y: s.y });
      else { this.shells.splice(this.shells.indexOf(s), 1); this.emit('smash', { x: s.x, y: s.y }); }
      return false;
    });
  }
  finishStep(speaker) {
    const t = this.task;
    if (t.open) { this.gateOpen = true; this.emit('gate'); }
    this.emit('stepDone', { text: t.thanks, by: speaker || t.by });
    this.step++; this.progress = 0; this.idle = 0; this.carry = null; this.follow = null;
    this.phase = this.task ? 'talk' : 'portal';
    if (this.phase === 'portal') this.emit('portal');
  }
  checkPush() {
    if (this.phase !== 'do' || this.task.type !== 'push') return;
    this.progress = this.boxes.filter(b => b.locked).length;
    if (this.progress === this.pads.length) this.finishStep();
  }
  // Things the girl needs right now. They move and sparkle to catch the eye.
  wantsBox(b) { return this.phase === 'do' && this.task.type === 'push' && !b.locked; }
  wantsNpc(n) { return this.phase === 'talk' ? this.task.by === n.id : this.phase === 'do' && !!(this.carry || this.follow) && this.task.to === n.id; }
  wantsPlace(q) { return this.phase === 'do' && (this.task.type === 'sort' ? !!this.carry && this.task.put[this.carry.id] === q.id : !!this.follow && this.task.to === q.id); }

  // The animal walks exactly where she walked (and hops where she hopped), a little behind.
  trailFrom(x, y) {
    const p = this.player;
    return { x, y, z: 0, len: Math.hypot(p.x - x, p.y - y), trail: [{ x, y, z: 0 }, { x: p.x, y: p.y, z: 0 }] };
  }
  moveFollower(f, gap, dt) {
    const p = this.player; if (!f) return;
    const end = f.trail[f.trail.length - 1], d = Math.hypot(p.x - end.x, p.y - end.y);
    if (d > 0.04) { f.trail.push({ x: p.x, y: p.y, z: p.z }); f.len += d; }
    while (f.trail.length > 1) {
      const a = f.trail[0], b = f.trail[1], s = Math.hypot(b.x - a.x, b.y - a.y);
      if (f.len - s < gap && (p.jump || a.z === 0)) break; // once she has landed, the animal finishes its hop too
      f.len -= s; f.trail.shift();
    }
    const k = Math.min(1, dt * 14), to = f.trail[0];
    f.moving = Math.hypot(to.x - f.x, to.y - f.y) > 0.03;
    f.x += (to.x - f.x) * k; f.y += (to.y - f.y) * k; f.z += (to.z - f.z) * k;
  }

  update(dt, input) {
    if (this.phase === 'dialog' || this.phase === 'won') return;
    this.time += dt; this.idle += dt;
    const p = this.player;
    let ix = input.x, iy = input.y;
    const len = Math.hypot(ix, iy);
    if (len > 1) { ix /= len; iy /= len; }

    // The direction she wants to go; used to keep pushing a box.
    const want = Math.hypot(ix, iy) > 0.05, sideways = Math.abs(ix) > Math.abs(iy);
    const wx = want && sideways ? Math.sign(ix) : 0, wy = want && !sideways ? Math.sign(iy) : 0;
    p.pushing = null;

    for (const b of this.boxes) {
      if (b.slide) {
        const held = b === this.pushBox && b.slide.x === wx && b.slide.y === wy && !p.jump &&
          Math.hypot(b.dx - p.x, b.dy - p.y) < 1.1;
        if (held) { // walk centred behind the box
          p.pushing = { x: wx, y: wy };
          const k = Math.min(1, dt * 8);
          if (wx) p.y += (b.y - p.y) * k; else p.x += (b.x - p.x) * k;
        }
        this.moveBox(b, dt, held);
        continue;
      }
      if (b.locked || (b.x === b.hx && b.y === b.hy) || this.boxCanFinish(b)) { b.stuck = 0; continue; }
      b.stuck += dt;
      const homeFree = !this.boxAt(b.hx, b.hy) && Math.hypot(p.x - b.hx, p.y - b.hy) > 1.1;
      if (b.stuck > 1 && homeFree) {
        this.emit('poof', { x: b.x, y: b.y });
        b.x = b.dx = b.hx; b.y = b.dy = b.hy; b.stuck = 0;
        this.emit('poof', { x: b.x, y: b.y });
      }
    }

    if (p.pushing) { if (p.pushing.x) iy = 0; else ix = 0; } // a slightly crooked thumb must not lose the box

    p.crouch = false; p.z = 0;
    if (p.hop > 0) {
      p.hop -= dt;
      if (p.hop <= 0) this.emit('land'); else p.z = Math.sin(p.hop / HOP_TIME * Math.PI) * 0.42;
    }
    if (p.jump) { // a short crouch, then a flight along an arc
      const j = p.jump; j.t = Math.min(1, j.t + dt / JUMP_TIME);
      p.vx = p.vy = 0; p.moving = false;
      if (j.t < CROUCH) p.crouch = true;
      else {
        const u = (j.t - CROUCH) / (1 - CROUCH);
        p.x = j.x0 + (j.x1 - j.x0) * u; p.y = j.y0 + (j.y1 - j.y0) * u; p.z = 4 * u * (1 - u) * 0.85;
      }
      if (j.t === 1) { p.jump = null; this.emit('land'); }
    } else {
      const k = Math.min(1, dt * (want ? 26 : 32)); // quick to start, quicker to stop
      p.vx += (ix * SPEED - p.vx) * k; p.vy += (iy * SPEED - p.vy) * k;
      p.moving = Math.hypot(p.vx, p.vy) > 0.15;
      if (want) { const l = Math.hypot(ix, iy); p.fx = ix / l; p.fy = iy / l; }
      if (p.moving) this.walk(p.vx * dt, p.vy * dt);
      if (want && !p.pushing && p.hop <= 0) this.tryPush(wx, wy, dt);
      else this.pushTime = 0;
    }
    this.moveHearts(dt);
    this.moveFollower(this.follow, 0.85, dt);
    this.moveFollower(this.cat, this.follow ? 1.6 : 0.8, dt); // she lets a lost animal go first
    if (p.jump) return;

    const near = (o, r) => o && Math.hypot(o.x - p.x, o.y - p.y) < r;
    if (this.phase === 'talk' && (this.step === 0 || this.idle > 2.2) && near(this.npc(this.task.by), 1.35)) { // pause so "thank you" can be heard
      this.phase = 'dialog'; p.vx = p.vy = 0; p.moving = false; this.emit('dialog'); return;
    }
    if (this.phase === 'portal' && near(this.portal, 0.6)) { this.phase = 'won'; this.emit('won'); return; }
    if (this.phase !== 'do') return;

    const t = this.task;
    for (const it of this.items) {
      if (!this.itemActive(it) || !near(it, 0.7)) continue;
      it.taken = true; this.idle = 0;
      this.emit('pick', { x: it.x, y: it.y });
      if (t.type === 'care' && this.carry) { // watered, swept, fed...
        it.done = true; it.icon = it.after;
        if (++this.progress === t.ids.length) { this.finishStep(); return; }
        continue;
      }
      if (t.type === 'lead') this.follow = { it, ...this.trailFrom(it.x, it.y) };
      else if (t.type !== 'collect' && t.type !== 'smash') { this.carry = it; if (t.type === 'sort') break; }
      else if (++this.progress === t.ids.length) { this.finishStep(); return; }
    }
    if (t.type === 'bring' && this.carry && near(this.npc(t.to), 1.35)) { this.finishStep(t.to); return; }
    if (t.type === 'lead' && this.follow && near(this.target(t.to), 1.35)) {
      const f = this.follow; f.it.home = true; f.it.x = f.x; f.it.y = f.y; this.finishStep(); return;
    }
    if (t.type === 'sort' && this.carry) {
      const q = this.target(t.put[this.carry.id]);
      if (near(q, 1.35)) {
        this.carry.done = true; q.got.push(this.carry.icon); this.carry = null; this.idle = 0; this.emit('good', { x: q.x, y: q.y });
        if (++this.progress === Object.keys(t.put).length) { this.finishStep(); return; }
      }
    }
    if (t.type === 'stones') {
      const s = this.stones.find(q => near(q, 0.5));
      if (s && s !== this.onStone && !s.lit) {
        if (s.color === t.order[this.progress]) {
          s.lit = true; this.progress++; this.idle = 0; this.emit('good', { x: s.x, y: s.y });
          if (this.progress === t.order.length) { this.finishStep(); return; }
        } else this.emit('oops');
      }
      this.onStone = s;
    }
    this.checkPush();
  }
}
if (typeof module !== 'undefined') module.exports = { World, DIRS };
