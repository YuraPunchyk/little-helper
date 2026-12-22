/* What the characters say. Recordings live in voices/ and are made by tools/voices.mjs.
   A line without a recording (for example after you edit a text) uses the device's own voice. */
const LINES = {
  go: name => `Go to ${name}!`, portal: 'Go to the magic portal!', win: 'Great job!',
  cat: 'Look, a little kitten! This is Pisyusha. She wants to walk with you!',
  power: 'You have a new power! Press the heart button. Piu, piu! Hearts open the surprise eggs!',
  end: 'Hooray! You finished the game! Everyone is so proud of you!'
};
function voiceKey(who, text) { // short, stable file name for a line
  let h = 2166136261;
  for (const ch of who + '|' + text) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return { M: 'mom', D: 'dad', 1: 'mia', 2: 'leo' }[who] + '-' + h.toString(16).padStart(8, '0');
}
function thanksBy(step) { return step.type === 'bring' ? step.to : step.by; }
function spokenLines(levels, names) {
  const all = [['M', LINES.portal], ['M', LINES.win], ['M', LINES.end], ['M', LINES.cat], ['M', LINES.power]];
  for (const n of Object.values(names)) all.push(['M', LINES.go(n)]);
  for (const l of levels) { all.push(['M', l.name]); for (const s of l.steps) all.push([s.by, s.text], [thanksBy(s), s.thanks]); }
  return [...new Map(all.map(a => [voiceKey(...a), a])).entries()].map(([key, [who, text]]) => ({ key, who, text }));
}
if (typeof module !== 'undefined') module.exports = { voiceKey, spokenLines, thanksBy };
