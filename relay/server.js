// Gun relay for Picka-Picka. Runs on Render's free plan (see render.yaml) or any Node host.
// Game data is encrypted by the app, so this server only ever passes along noise.
const http = require('http');
const Gun = require('gun');

const port = process.env.PORT || 8765;
const server = http.createServer((req, res) => {
  if (Gun.serve(req, res)) return;
  res.writeHead(200, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
  res.end('Picka-Picka relay is awake. Point the app at /gun on this address.');
});

Gun({ web: server.listen(port), file: process.env.DATA_DIR || 'radata' });
console.log(`Picka-Picka relay listening on :${port}/gun`);
