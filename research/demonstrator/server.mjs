import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { model, run } from './model.mjs';
import { modelCatalog, shop } from './catalog.mjs';

const port = 4378;
const origin = 'http://127.0.0.1:' + port;
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/client.mjs', ['client.mjs', 'text/javascript; charset=utf-8']],
]);

function json(res, body, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function body(req) {
  let payload = '';
  for await (const chunk of req) {
    payload += chunk;
    if (payload.length > 4096) throw new Error('Request too large');
  }
  return JSON.parse(payload);
}

let busy = false;
createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'");
  if (req.headers.host !== new URL(origin).host) return json(res, { error: 'Local address required' }, 403);
  const asset = assets.get(req.url);
  if (req.method === 'GET' && asset) {
    try {
      const file = await readFile(new URL('./ui/' + asset[0], import.meta.url));
      res.writeHead(200, { 'Content-Type': asset[1] });
      return res.end(file);
    } catch { return json(res, { error: 'Asset unavailable' }, 500); }
  }
  if (req.method === 'GET' && ['/catalog/ridge', '/catalog/shore'].includes(req.url)) {
    return json(res, modelCatalog(shop(req.url.split('/')[2]).candidates));
  }
  if (req.method !== 'POST' || req.url !== '/compare') return json(res, { error: 'Not found' }, 404);
  if (req.headers.origin !== origin || !req.headers['content-type']?.startsWith('application/json')) {
    return json(res, { error: 'Same-origin demo request required' }, 403);
  }
  let input;
  try { input = await body(req); } catch { return json(res, { error: 'Invalid request' }, 400); }
  if (!input || !['ridge','shore'].includes(input.store) || typeof input.query !== 'string'
    || !input.query.trim() || input.query.length > 500) return json(res, { error: 'Choose a store and enter a question' }, 400);
  if (busy) return json(res, { error: 'A comparison is already running' }, 409);
  busy = true;
  try {
    const compare = {};
    for (const arm of ['backbone','baseline']) {
      const { outcome, usage, proposal } = await run(arm, input.query, input.store);
      compare[arm] = { model, outcome, usage, proposal };
    }
    return json(res, compare);
  } catch {
    return json(res, { error: 'Local comparison unavailable. Check that the Ollama server is running.' }, 503);
  } finally { busy = false; }
}).listen(port, '127.0.0.1', () => console.log('Shopi Research Demonstrator at ' + origin));
