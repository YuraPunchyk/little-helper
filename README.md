# Little Helper

A gentle browser game for small children: walk around, help the family and friends, open the magic portal.
20 levels, spoken tasks, no reading needed. Works on phones, also offline after the first visit.

- `little-helper/` - the game (plain HTML, CSS and JavaScript, no build step)
- `little-helper/levels.js` - all maps, tasks and texts, with a legend at the top
- `node tools/serve.js` - play locally
- `node tools/test.js` - a robot plays every level
- `node tools/voices.mjs <folder>` - record voices for new texts (see the notes in the file)

Every push to `main` runs the tests and publishes the game.
