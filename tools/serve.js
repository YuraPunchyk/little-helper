// Local preview, only reachable from this computer. Run: node tools/serve.js
const PORT = process.env.PORT || 8123;
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../little-helper');
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.mp3': 'audio/mpeg', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split('?')[0]), f = path.join(root, url === '/' ? 'index.html' : url);
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(PORT, '127.0.0.1', () => console.log('http://localhost:' + PORT));
