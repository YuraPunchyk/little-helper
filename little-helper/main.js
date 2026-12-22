/* Screens, joystick, voice, sounds and saved progress. */
const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('lh.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('lh.' + k, JSON.stringify(v)); } catch { /* private mode */ } }
};
let unlocked = store.get('unlocked', 1); if (unlocked === 10) unlocked = 11; // the game once ended at level 10
let sound = store.get('sound', true);
let world = null, index = 0, screen = 'title';
const view = new Renderer($('game'));

/* ---- sound and voice ---- */
let ac = null;
function wakeAudio() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older iOS */ } // be heard even in silent mode
  if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (A) ac = new A(); }
  if (ac && ac.state !== 'running') ac.resume().catch(() => {});
}
function notes(list, type = 'triangle', gap = 0.09, vol = 0.12) {
  if (!sound || !ac) return;
  list.forEach((f, i) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * gap;
    o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.24);
  });
}
function slide(from, to, time, vol = 0.12) { // one gliding tone
  if (!sound || !ac) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
  o.type = 'sine'; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + time); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + time);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + time + 0.02);
}
const SFX = {
  piu: () => slide(1700, 520, 0.2), crack: () => notes([240, 190], 'triangle', 0.05), smash: () => notes([330, 523, 784, 1175], 'triangle', 0.06, 0.14),
  jump: () => notes([330, 495], 'sine', 0.06), pick: () => notes([660, 880, 1175]), push: () => notes([92, 80], 'sine', 0.12, 0.09), land: () => { notes([150], 'sine', 0.1, 0.12); view.land(); },
  good: () => notes([523, 784]), oops: () => notes([260, 220], 'sine', 0.12), step: () => notes([523, 659, 784, 1047], 'triangle', 0.11),
  portal: () => notes([392, 523, 659, 784, 1047, 1319], 'sine', 0.08), poof: () => notes([500, 350], 'sine')
};
/* Every character has a voice of their own. The first voice found on the device wins.
   Names: iPhone/iPad and Mac first, then Edge "Natural" voices, then Windows, then Android/Chrome. */
const VOICES = {
  M: { names: ['samantha', 'ava', 'allison', 'jenny', 'aria', 'hazel', 'zira', 'google us english'], female: true, pitch: 1.05, rate: 0.92 },
  D: { names: ['daniel', 'aaron', 'evan', 'tom', 'guy', 'ryan', 'george', 'mark', 'david', 'google uk english male'], female: false, pitch: 0.95, rate: 0.92 },
  1: { names: ['karen', 'tessa', 'ana', 'sonia', 'susan', 'zira', 'google uk english female'], female: true, pitch: 1.35, rate: 1 },
  2: { names: ['moira', 'nicky', 'libby', 'zira', 'susan', 'google uk english female'], female: true, pitch: 1.2, rate: 1.04 }
};
function pickVoice(who) {
  const en = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)), want = VOICES[who];
  for (const n of want.names) {
    const same = en.filter(v => new RegExp('(^|\\W)' + n + '(\\W|$)', 'i').test(v.name));
    if (same.length) return { voice: same.find(v => /premium|enhanced|natural/i.test(v.name + v.voiceURI)) || same[0], known: true };
  }
  return { voice: en.find(v => /US/i.test(v.lang)) || en[0], known: false };
}
let speaking = null; // who is talking right now, so their mouth moves
let turn = 0, playing = null; // only the newest line may be heard
const clips = new Map();
function clip(key) { // load and decode a recording once
  if (!clips.has(key)) {
    const p = fetch('voices/' + key + '.mp3').then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }).then(d => new Promise((ok, no) => ac.decodeAudioData(d, ok, no)));
    p.catch(() => clips.delete(key)); clips.set(key, p);
  }
  return clips.get(key);
}
function hush() {
  turn++; speaking = null;
  if (playing) { playing.onended = null; try { playing.stop(); } catch { /* already over */ } playing = null; }
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
function say(text, who = 'M') {
  hush();
  if (!sound) return;
  const mine = turn;
  if (!ac) { deviceVoice(text, who); return; }
  clip(voiceKey(who, text)).then(buf => {
    if (mine !== turn) return;
    const src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination);
    src.onended = () => { if (playing === src) { playing = null; speaking = null; } };
    playing = src; speaking = who; src.start();
  }).catch(() => { if (mine === turn) deviceVoice(text, who); });
}
function preload(level) { // so nobody has to wait for a voice
  if (!ac) return;
  for (const t of level.steps) { clip(voiceKey(t.by, t.text)).catch(() => {}); clip(voiceKey(thanksBy(t), t.thanks)).catch(() => {}); }
}
function deviceVoice(text, who) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text), { voice, known } = pickVoice(who), v = VOICES[who];
  if (voice) u.voice = voice;
  u.lang = voice ? voice.lang : 'en-US'; u.volume = 0.85; u.rate = v.rate;
  u.pitch = known || v.female ? v.pitch : 0.7; // no male voice on this device: at least make Dad deeper
  u.onstart = () => { speaking = who; }; u.onend = u.onerror = () => { if (speaking === who) speaking = null; };
  deviceVoice.now = u; // keeps Safari from dropping the voice halfway
  speechSynthesis.speak(u);
}
if ('speechSynthesis' in window) speechSynthesis.getVoices();

/* ---- screens ---- */
function show(name) {
  screen = name;
  for (const s of ['title', 'dialog', 'win', 'menu']) $(s).hidden = s !== name;
  $('hud').hidden = name === 'title' || name === 'win'; $('jump').hidden = name !== 'play'; $('heart').hidden = name !== 'play' || !world.power;
  $('pad').classList.toggle('off', name !== 'play'); // only see-through: a finger held through a dialog keeps walking after it
  if (name === 'title') resetStick();
}
function portrait(id, who, pose, kitten) {
  const cv = $(id); if (!cv) return;
  const c = cv.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
  c.setTransform(205, 0, 0, 205, 120, 0); 
  const t = performance.now() / 1000, y = 1.12 * PEOPLE[who].size - 0.03;
  drawPerson(c, who, kitten ? -0.24 : 0, y, { t, ...pose });
  if (kitten) drawCat(c, 0.3, y, { t, dx: -0.2, sit: true });
}
function livePortraits(t) {
  const hop = Math.max(0, Math.sin(t * 6));
  if (screen === 'title') portrait('heroine', 'girl', { wave: Math.sin(t * 0.8) > -0.2, dx: Math.sin(t * 0.7) * 0.3, sx: Math.sin(t * 1.6) * 0.12 });
  else if (screen === 'win') portrait('winGirl', 'girl', meeting ? { dx: 0.5, wave: true } : { air: hop > 0.2 ? 1 : 0, sq: hop * 0.06 - 0.03, sy: Math.cos(t * 6) * 0.2 }, meeting || index >= CAT_FROM);
  else if (screen === 'dialog') { portrait('face', world.task.by, { talk: speaking === world.task.by, dx: 0.25 }); if (world.npc(world.task.to)) portrait('toWho', world.task.to, {}); }
}
function titleScreen() {
  world = null; hush();
  const box = $('levels'); box.textContent = '';
  LEVELS.forEach((l, i) => {
    const b = document.createElement('button'), open = i < unlocked;
    b.className = 'lvl ' + l.theme; b.disabled = !open;
    b.setAttribute('aria-label', `Level ${i + 1}: ${l.name}${open ? '' : ' (locked)'}`);
    b.innerHTML = `<b>${open ? i + 1 : '🔒'}</b><span>${l.name}</span>`;
    b.onclick = () => { wakeAudio(); start(i); };
    box.append(b);
  });
  show('title');
}
const CAT_FROM = 10; // from level 11 on, Pisyusha the kitten walks with the girl
const POWER_FROM = 19; // from level 20 on she can shoot hearts
const NEWS = [ // cards shown once, before the first level with something new
  { from: CAT_FROM, key: 'cat', title: 'A new friend!', line: LINES.cat, icon: '💕🐾💕' },
  { from: POWER_FROM, key: 'power', title: 'A new power!', line: LINES.power, icon: '💗💗💗' }
], seenNews = new Set();
const makeWorld = i => new World(LEVELS[i], { cat: i >= CAT_FROM, power: i >= POWER_FROM });
let meeting = false, onNext = null;
function meet(i, news) {
  meeting = true; index = i; world = makeWorld(i);
  $('winTitle').textContent = news.title; $('winText').textContent = news.line; $('winIcon').textContent = news.icon; $('next').textContent = 'Let us go!';
  onNext = () => { store.set(news.key, true); seenNews.add(news.key); start(i); };
  $('fade').classList.remove('on'); show('win'); SFX.step(); say(news.line);
}
function start(i) {
  const news = NEWS.find(n => i >= n.from && !seenNews.has(n.key) && !store.get(n.key, false));
  if (news) return meet(i, news);
  meeting = false; index = i; world = makeWorld(i);
  show('play'); hud();
  $('levelName').textContent = `${i + 1}. ${LEVELS[i].name}`;
  $('levelName').classList.remove('pop'); void $('levelName').offsetWidth; $('levelName').classList.add('pop');
  $('fade').classList.remove('on');
  say(LEVELS[i].name); preload(LEVELS[i]);
}
// Picture version of a task: who, what, how many.
function pictures(t) {
  const icon = id => world.items.find(q => q.id === id).icon, row = ids => [...ids].map(id => chip(icon(id))).join(''), arrow = '<em>➜</em>';
  const chip = s => `<i>${s}</i>`, stone = c => `<i class="stone" style="background:${STONE[c][0]}">${STONE[c][1]}</i>`;
  if (t.type === 'smash') return chip('💗') + arrow + row(t.ids);
  if (t.type === 'collect') return [...t.ids].map(id => chip(world.items.find(q => q.id === id).icon)).join('');
  if (t.type === 'bring') return chip(world.items.find(q => q.id === t.id).icon) + '<em>➜</em><canvas id="toWho" width="240" height="240"></canvas>';
  if (t.type === 'lead') return chip(icon(t.id)) + arrow + (world.npc(t.to) ? '<canvas id="toWho" width="240" height="240"></canvas>' : chip(world.target(t.to).icon));
  if (t.type === 'care') return chip(icon(t.id)) + arrow + row(t.ids);
  if (t.type === 'sort') return world.places.map(q => [q, Object.keys(t.put).filter(id => t.put[id] === q.id)]).filter(g => g[1].length)
    .map(([q, ids]) => `<span>${row(ids)}${arrow}${chip(q.icon)}</span>`).join('');
  if (t.type === 'push') return chip({ gift: '🎁', snow: '⚪' }[world.level.box] || '📦') + '<em>➜</em>' + chip('⭐');
  return t.order.map(stone).join('<em>➜</em>');
}
function dialog() {
  const t = world.task;
  $('who').textContent = NAMES[t.by]; $('line').textContent = t.text; $('pics').innerHTML = pictures(t);
  $('toast').hidden = true; show('dialog'); say(t.text, t.by);
}
function hud() {
  if (!world) return;
  const t = world.task, bar = $('task');
  let html = '';
  if (world.phase === 'portal' || world.phase === 'won') html = '<i>🌀</i>';
  else if (world.phase === 'talk') html = '<i>💬</i>';
  else if (t.type === 'collect' || t.type === 'smash') html = world.items.filter(q => t.ids.includes(q.id)).sort((a, b) => b.taken - a.taken).map(q => `<i class="${q.taken ? '' : 'todo'}">${q.icon}</i>`).join('');
  else if (t.type === 'stones') html = t.order.map((c, i) => `<i class="stone ${i < world.progress ? 'done' : ''}" style="background:${STONE[c][0]}">${i < world.progress ? '✔' : STONE[c][1]}</i>`).join('');
  else if (t.type === 'push') html = world.pads.map((_, i) => `<i class="${i < world.progress ? '' : 'todo'}">⭐</i>`).join('');
  else if (t.type === 'sort') html = Object.keys(t.put).map(id => world.items.find(q => q.id === id)).sort((a, b) => b.done - a.done).map(q => `<i class="${q.done ? '' : 'todo'}">${q.icon}</i>`).join('');
  else if (t.type === 'care') html = [t.id, ...t.ids].map(id => world.items.find(q => q.id === id)).map(q => `<i class="${q.taken ? '' : 'todo'}">${q.icon}</i>`).join('');
  else html = `<i class="${world.carry || world.follow ? '' : 'todo'}">${world.items.find(q => q.id === t.id).icon}</i>`;
  bar.innerHTML = html;
  const all = world.level.steps.length, done = world.step; // level number, and a dot for every task in it
  $('badge').innerHTML = `<b>${index + 1}</b><span>${world.level.steps.map((_, i) => `<i class="${i < done ? 'done' : i === done ? 'now' : ''}"></i>`).join('')}</span>`;
  $('badge').setAttribute('aria-label', `Level ${index + 1} of ${LEVELS.length}, ${done} of ${all} tasks done`);
}
let toastTimer;
function toast(who, text) {
  $('toast').textContent = (NAMES[who] ? NAMES[who] + ': ' : '') + text; $('toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3200);
}
function win() {
  if (index + 2 > unlocked) { unlocked = Math.min(LEVELS.length, index + 2); store.set('unlocked', unlocked); }
  SFX.portal(); $('fade').classList.add('on');
  const last = index === LEVELS.length - 1, from = world;
  setTimeout(() => {
    if (world !== from) return;
    $('winTitle').textContent = last ? 'You finished the game!' : 'Great job!';
    $('winText').textContent = last ? 'Everyone is so proud of you.' : 'Next: ' + LEVELS[index + 1].name;
    $('winIcon').textContent = last ? '🎉🎂🎉' : '⭐⭐⭐';
    $('next').textContent = last ? 'Play again' : 'Next level';
    onNext = () => (last ? titleScreen() : start(index + 1));
    $('fade').classList.remove('on'); show('win');
    say(last ? LINES.end : LINES.win);
  }, 900);
}
function handle(e) {
  if (e.type === 'dialog') dialog();
  else if (e.type === 'stepDone') { SFX.step(); toast(e.by, e.text); say(e.text, e.by); view.purr(); view.burst(world.player.x, world.player.y, 24); }
  else if (e.type === 'won') win();
  else if (e.type === 'gate' || e.type === 'portal') { if (e.type === 'portal') view.burst(world.portal.x, world.portal.y, 30); }
  else { if (SFX[e.type]) SFX[e.type](); if (e.x !== undefined) view.burst(e.x, e.y); }
  hud();
}

/* ---- controls: joystick in the left corner, or arrows/WASD + space ---- */
const REACH = 56, DEAD = 6, FULL = 0.6; // knob travel and dead zone in pixels; share of the travel that gives full speed
const stick = { id: null, dx: 0, dy: 0 }, keys = new Set();
function knob(x, y) { $('stick').firstElementChild.style.transform = `translate(${x}px,${y}px)`; }
function letGo() { stick.id = null; stick.dx = stick.dy = 0; knob(0, 0); $('stick').classList.remove('on'); }
function resetStick() { letGo(); keys.clear(); }
function steer(e) {
  const b = $('stick').getBoundingClientRect();
  const sx = e.clientX - b.left - b.width / 2, sy = e.clientY - b.top - b.height / 2, x = SCREEN.turned ? sy : sx, y = SCREEN.turned ? -sx : sy; // finger direction as the game sees it
  const d = Math.hypot(x, y), show = Math.min(1, REACH / (d || 1));
  knob(x * show, y * show);
  if (d < DEAD) { stick.dx = stick.dy = 0; return; }
  const power = 0.35 + 0.65 * Math.min(1, (d - DEAD) / (REACH * FULL - DEAD));
  let ux = x / d, uy = y / d;
  if (Math.abs(ux) < 0.17) { ux = 0; uy = Math.sign(uy); } else if (Math.abs(uy) < 0.17) { uy = 0; ux = Math.sign(ux); } // almost straight means straight
  stick.dx = ux * power; stick.dy = uy * power;
}
$('pad').addEventListener('pointerdown', e => {
  e.preventDefault(); wakeAudio();
  if (screen !== 'play' || stick.id !== null) return;
  stick.id = e.pointerId; $('stick').classList.add('on');
  try { $('pad').setPointerCapture(e.pointerId); } catch { /* finger already gone */ }
  steer(e);
});
addEventListener('pointermove', e => { if (e.pointerId === stick.id) steer(e); });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (e.pointerId === stick.id) letGo(); });
$('game').addEventListener('pointerdown', wakeAudio);
$('jump').addEventListener('pointerdown', e => { e.preventDefault(); wakeAudio(); if (world && screen === 'play') world.jump(); });
$('heart').addEventListener('pointerdown', e => { e.preventDefault(); wakeAudio(); if (world && screen === 'play') world.shoot(); });
addEventListener('keydown', e => {
  if (screen === 'title') return;
  keys.add(e.code);
  if (screen !== 'play') return;
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) world.jump(); }
  if (e.code === 'KeyF' || e.code === 'KeyX') world.shoot();
  if (/^Arrow/.test(e.code)) e.preventDefault();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', resetStick);
function input() {
  const k = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0);
  return { x: stick.dx + k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA'), y: stick.dy + k('ArrowDown', 'KeyS') - k('ArrowUp', 'KeyW') };
}

/* ---- buttons ---- */
$('ok').onclick = () => { hush(); world.accept(); show('play'); hud(); };
$('again').onclick = () => say(world.task.text, world.task.by);
$('task').onclick = () => world.phase === 'do' ? say(world.task.text, world.task.by) : say(world.phase === 'talk' ? LINES.go(NAMES[world.task.by]) : LINES.portal);
$('pause').onclick = () => show('menu');
$('resume').onclick = () => show('play');
$('restart').onclick = () => start(index);
$('home').onclick = titleScreen;
$('next').onclick = () => onNext();
$('play').onclick = () => { wakeAudio(); start(Math.min(unlocked, LEVELS.length) - 1); };
function soundLabel() { for (const b of document.querySelectorAll('.sound')) { b.textContent = sound ? '🔊 Sound on' : '🔇 Sound off'; b.setAttribute('aria-pressed', sound); } }
for (const b of document.querySelectorAll('.sound')) b.onclick = () => { sound = !sound; store.set('sound', sound); wakeAudio(); if (!sound) hush(); soundLabel(); if (sound) SFX.good(); };

/* ---- main loop ---- */
let last = performance.now(), near = null;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  livePortraits(now / 1000);
  if (world && screen !== 'title') {
    if (screen === 'play') {
      world.update(dt, input());
      for (const e of world.events.splice(0)) handle(e);
    }
    if (world) {
      view.draw(world, dt, screen !== 'play');
      const j = !!world.jumpSpot(); if (j !== near) { near = j; $('jump').classList.toggle('ready', j); }
      $('heart').classList.toggle('ready', !!world.heartTarget());
    }
  }
  requestAnimationFrame(frame);
}
addEventListener('resize', () => view.resize());
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden) { resetStick(); hush(); } });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
soundLabel(); titleScreen(); requestAnimationFrame(frame);
