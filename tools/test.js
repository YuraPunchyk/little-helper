// A robot plays every level with the real game rules. Run: node tools/test.js
const { LEVELS } = require('../little-helper/levels.js');
const { World, DIRS } = require('../little-helper/world.js');
const DT = 1 / 60;
let failed = 0;

function tick(w, x = 0, y = 0) {
  const p = w.player, before = [p.x, p.y, ...w.boxes.flatMap(b => [b.dx, b.dy])];
  w.update(DT, { x, y });
  const after = [p.x, p.y, ...w.boxes.flatMap(b => [b.dx, b.dy])], poof = w.events.some(e => e.type === 'poof');
  w.events.length = 0;
  if (w.cat) { // the kitten stays close and never walks through things
    if (Math.hypot(w.cat.x - p.x, w.cat.y - p.y) > 4) throw Error('the kitten got lost');
    if (w.isStatic(Math.round(w.cat.x), Math.round(w.cat.y))) throw Error('the kitten is inside something');
  }
  // Nothing may teleport, and the girl may never be inside a box.
  if (!poof) after.forEach((v, i) => { if (Math.abs(v - before[i]) > 0.12) throw Error('jerky movement of ' + Math.abs(v - before[i]).toFixed(2)); });
  if (!p.jump) for (const b of w.boxes) if (Math.abs(b.dx - p.x) < 0.75 && Math.abs(b.dy - p.y) < 0.75) throw Error('girl is inside a box'); if (w.phase === 'dialog') w.accept(); }

// Search over (player, box); box = null for plain walking.
function plan(w, box, done) {
  const free = (x, y, bx, by) => !w.isStatic(x, y) && !w.isLow(x, y) && !(x === bx && y === by) &&
    !w.boxes.some(b => b !== box && b.x === x && b.y === y);
  const c = w.cell(), start = { x: c.x, y: c.y, bx: box ? box.x : -9, by: box ? box.y : -9 };
  const key = s => [s.x, s.y, s.bx, s.by].join();
  const seen = new Set([key(start)]), q = [start];
  while (q.length) {
    const s = q.shift();
    if (done(s)) { const r = []; for (let n = s; n.prev; n = n.prev) r.unshift(n); return r; }
    for (const [dx, dy] of DIRS) {
      const x = s.x + dx, y = s.y + dy; let n = null;
      if (x === s.bx && y === s.by) {
        const X = x + dx, Y = y + dy;
        if (w.boxFree(X, Y) && free(X, Y, -9, -9)) n = { x, y, bx: X, by: Y, act: 'push' };
      } else if (free(x, y, s.bx, s.by)) n = { x, y, bx: s.bx, by: s.by, act: 'walk' };
      else if (w.isLow(x, y) && free(x + dx, y + dy, s.bx, s.by)) n = { x: x + dx, y: y + dy, bx: s.bx, by: s.by, act: 'hop' };
      if (n && !seen.has(key(n))) { seen.add(key(n)); q.push({ ...n, dx, dy, prev: s }); }
    }
  }
  return null;
}
function run(w, moves, stop) {
  for (const m of moves) {
    for (let i = 0; ; i++) {
      if (stop()) return;
      const p = w.player, dx = m.x - p.x, dy = m.y - p.y;
      if (!p.jump && Math.abs(dx) < 0.07 && Math.abs(dy) < 0.07) break;
      if (i > 400) throw Error(`robot stuck at ${p.x.toFixed(2)},${p.y.toFixed(2)} doing ${m.act}`);
      if (m.act === 'hop' && !p.jump) { p.fx = m.dx; p.fy = m.dy; w.jump(); }
      tick(w, Math.max(-1, Math.min(1, dx * 5)), Math.max(-1, Math.min(1, dy * 5)));
    }
  }
}
function visit(w, t, r, stop) {
  const moves = plan(w, null, s => Math.hypot(s.x - t.x, s.y - t.y) <= r);
  if (!moves) throw Error(`cannot reach ${JSON.stringify(t)} in step ${w.step + 1}`);
  run(w, moves, stop); for (let i = 0; i < 3; i++) tick(w);
}

LEVELS.forEach((L, i) => {
  try {
    L.map.forEach((r, y) => { if (r.length !== L.map[0].length) throw Error(`row ${y} has length ${r.length}, expected ${L.map[0].length}`); });
    const w = new World(L, { cat: true, power: i >= 19 });
    for (const s of L.steps) {
      for (const id of [...(s.ids || ''), ...(s.id || ''), ...Object.keys(s.put || {})]) if (!w.items.some(it => it.id === id && it.icon)) throw Error('missing item ' + id);
      for (const id of [s.by, ...(s.to || ''), ...Object.values(s.put || {})]) if (!w.target(id)) throw Error('missing person or place ' + id);
      if (s.type === 'care') for (const id of s.ids) if (!w.items.find(it => it.id === id).after) throw Error('no "after" picture for ' + id);
    }
    L.steps.forEach((s, k) => { if (k && s.type === L.steps[k - 1].type) throw Error('two ' + s.type + ' tasks in a row'); });
    const used = new Set(L.steps.flatMap(s => [...(s.ids || ''), ...(s.id || ''), ...Object.keys(s.put || {})]));
    for (const it of w.items) if (!used.has(it.id)) throw Error('item never used: ' + it.id);
    if (w.boxes.length < w.pads.length) throw Error('not enough boxes');
    for (let guard = 0; w.phase !== 'won'; guard++) {
      if (guard > 60) throw Error('too many actions in step ' + (w.step + 1));
      const st = w.step, ph = w.phase, t = w.task, moved = () => w.phase === 'won' || w.step !== st || w.phase !== ph;
      if (ph === 'talk') { visit(w, w.npc(t.by), 1, moved); for (let k = 0; k < 150 && !moved(); k++) tick(w); }
      else if (ph === 'portal') visit(w, w.portal, 0, moved);
      else if (t.type === 'collect') { const it = w.items.find(q => w.itemActive(q)); visit(w, it, 0, () => it.taken); }
      else if (t.type === 'bring') { const it = w.items.find(q => q.id === t.id); w.carry ? visit(w, w.npc(t.to), 1, moved) : visit(w, it, 0, () => it.taken); }
      else if (t.type === 'care') { const it = w.items.find(q => w.itemActive(q)); visit(w, it, 0, () => it.taken); }
      else if (t.type === 'smash') {
        const it = w.items.find(q => w.itemActive(q));
        if (it) visit(w, it, 0, () => it.taken);
        else { // walk near an egg, then shoot until it opens
          const n = w.shells.length, s = w.shells[0]; visit(w, s, 3, () => false);
          for (let k = 0; k < 240 && w.shells.length === n; k++) { w.shoot(); tick(w); }
          if (w.shells.length === n) throw Error('the egg does not open');
        }
      }
      else if (t.type === 'lead') { const it = w.items.find(q => q.id === t.id); w.follow ? visit(w, w.target(t.to), 1, moved) : visit(w, it, 0, () => it.taken); }
      else if (t.type === 'sort') {
        if (w.carry) { const it = w.carry; visit(w, w.target(t.put[it.id]), 1, () => it.done); }
        else { const it = w.items.find(q => w.itemActive(q)); visit(w, it, 0, () => it.taken); }
      }
      else if (t.type === 'stones') visit(w, w.stones.find(s => s.color === t.order[w.progress]), 0, moved);
      else {
        let ok = false;
        for (const b of w.boxes.filter(q => !q.locked)) {
          const m = plan(w, b, s => w.pads.some(q => q.x === s.bx && q.y === s.by && !w.boxAt(q.x, q.y)));
          if (m) { run(w, m, () => b.locked); for (let k = 0; k < 20; k++) tick(w); ok = b.locked; break; }
        }
        if (!ok) throw Error('box puzzle has no solution');
      }
    }
    console.log(`ok   ${i + 1}. ${L.name} (robot: ${Math.round(w.time)}s)`);
  } catch (e) { failed++; console.log(`FAIL ${i + 1}. ${L.name}: ${e.message}`); }
});

// A box pushed into a corner must return to its start.
{
  const w = new World({ map: ['######', '#..x.#', '#@...#', '#.o.P#', '#....#', '######'], items: {}, steps: [{ by: 'M', type: 'push' }] });
  w.phase = 'do'; const b = w.boxes[0]; b.x = 4; b.y = 1;
  for (let i = 0; i < 120; i++) tick(w);
  if (b.x === 3 && b.y === 1) console.log('ok   stuck box returns'); else { failed++; console.log('FAIL stuck box returns'); }
}
// Holding one direction must push a box several tiles without stopping between them.
{
  const w = new World({ map: ['###########', '#@x.....oP#', '#.........#', '###########'], items: {}, steps: [{ by: 'M', type: 'push' }] });
  w.phase = 'do'; let slowest = 9;
  for (let i = 0, prev = 2; i < 240; i++) { tick(w, 1, 0); const x = w.boxes[0].dx; if (x > 3 && x < 7.9) slowest = Math.min(slowest, (x - prev) / DT); prev = x; }
  if (slowest > 1.5) console.log('ok   long push is continuous (slowest ' + slowest.toFixed(1) + ' tiles/s)');
  else { failed++; console.log('FAIL long push stops, slowest ' + slowest.toFixed(2)); }
}
// Walking must feel smooth: no sticking in gaps or on corners, quick turns.
{
  const check = (name, ok, info = '') => { if (ok) console.log('ok   ' + name + info); else { failed++; console.log('FAIL ' + name + info); } };
  const room = (map, x, y) => { const w = new World({ map, items: {}, steps: [{ by: 'M', type: 'collect', ids: 'z' }] }); w.phase = 'do'; w.player.x = x; w.player.y = y; return w; };
  const gap = ['#########', '#.......#', '#.......#', '#.......#', '####.####', '#.......#', '#......P#', '#...@...#', '#########'];
  const tree = ['#########', '#.......#', '#.......#', '#...T...#', '#.......#', '#...@..P#', '#########'];
  let stuck = [];
  for (let x = 3.3; x <= 4.7; x += 0.1) for (let a = -40; a <= 40; a += 5) { // roughly in front of the gap, pushing roughly towards it
    if (x + Math.tan(a * Math.PI / 180) * 1.2 < 3.3 || x + Math.tan(a * Math.PI / 180) * 1.2 > 4.7) continue;
    const w = room(gap, x, 6), r = a * Math.PI / 180; let i = 0;
    for (; i < 240 && w.player.y > 3; i++) tick(w, Math.sin(r), -Math.cos(r));
    if (i === 240) stuck.push(x.toFixed(1) + '@' + a);
  }
  check('walks through a one-tile gap', !stuck.length, ' ' + stuck.join(' '));
  stuck = [];
  for (const x of [3.3, 3.5, 3.75, 4.25, 4.5, 4.7]) { const w = room(tree, x, 5); let i = 0; for (; i < 180 && w.player.y > 1.2; i++) tick(w, 0, -1); if (i === 180) stuck.push(x); }
  check('goes around a tree', !stuck.length, ' ' + stuck.join(' '));
  const w = room(tree, 2, 1); for (let i = 0; i < 30; i++) tick(w, 1, 0);
  let turn = 0; while (w.player.vx > -2.4 && turn < 60) { tick(w, -1, 0); turn++; }
  check('turns back quickly', turn <= 12, ' (' + Math.round(turn / 60 * 1000) + ' ms)');
  { // an animal that follows her over a stream must land as well, even if she stops at once
    const g = new World({ map: ['########', '#.a@~..#', '#.....P#', '########'], items: { a: '🐤' }, steps: [{ by: 'M', type: 'lead', id: 'a', to: 'M' }] }, { cat: true });
    g.phase = 'do'; for (let i = 0; i < 20; i++) tick(g, -1, 0); for (let i = 0; i < 20; i++) tick(g, 1, 0); g.jump(); for (let i = 0; i < 120; i++) tick(g);
    const f = g.follow; check('follower lands after a hop', !!f && f.z < 0.02 && !g.isLow(Math.round(f.x), Math.round(f.y)), f ? ` (x ${f.x.toFixed(1)}, girl ${g.player.x.toFixed(1)})` : ' (not following)');
    const k = g.cat; check('kitten lands after a hop', k.z < 0.02 && !g.isLow(Math.round(k.x), Math.round(k.y)), ` (x ${k.x.toFixed(1)})`);
  }
  { // hearts: three hits open an egg, she can pick up what was inside, and nothing happens without the power
    const map = ['########', '#@...a.#', '#.....P#', '########'], L = { map, items: { a: '🎺' }, steps: [{ by: 'M', type: 'smash', ids: 'a' }] };
    const g = new World(L, { power: true }), z = new World(L); let shots = 0; g.accept(); z.accept();
    for (let i = 0; i < 20; i++) { tick(g); tick(z); } z.shoot(); check('no hearts before the power', z.shots.length === 0);
    check('egg is solid and hides the thing', g.isStatic(5, 1) && !g.itemActive(g.items[0]));
    while (g.shells.length && shots < 9) { g.shoot(); shots++; for (let i = 0; i < 40; i++) tick(g); }
    for (let i = 0; i < 150 && !g.items[0].taken; i++) tick(g, 1, 0);
    check('three hearts open an egg', shots === 3 && g.items[0].taken, ' (' + shots + ')');
  }
  let n = 0, seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  let inside = 0;
  for (const L of LEVELS) { const g = new World(L, { cat: true, power: true }); let x = 0, y = 0; for (let i = 0; i < 6000; i++) { if (i % 25 === 0) { const a = rnd() * 6.283; x = Math.cos(a); y = Math.sin(a); if (rnd() < 0.2) g.jump(); if (rnd() < 0.5) g.shoot(); } if (g.phase === 'won') break; tick(g, x, y); if (!g.player.jump && !g.player.pushing && g.isStatic(g.cell().x, g.cell().y)) inside++; n++; } }
  check('random walking never enters a wall', inside === 0, ' (' + n + ' steps)');
}
process.exit(failed ? 1 : 0);
