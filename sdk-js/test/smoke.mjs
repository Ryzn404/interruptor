// O pacote compilado (ESM e CommonJS) com HTTP e SSE de verdade. O CI roda no Node 18, o mínimo que o SDK promete.
/* global console, process, setTimeout */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import * as esm from '../dist/index.js';

const cjs = createRequire(import.meta.url)('../dist/index.cjs');
let version = 1;
let enabled = false;
let stream;

const server = createServer((req, res) => {
  if (req.headers['x-sdk-key'] !== 'chave') return res.writeHead(401).end();
  if (req.url === '/api/client/stream') {
    stream = res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    return stream.write(`event: version\ndata: ${version}\n\n`);
  }
  const flags = { nova: { key: 'nova', enabled, defaultValue: false, rolloutPercentage: 100, rules: [] } };
  res.writeHead(200, { 'Content-Type': 'application/json', ETag: `"${version}"` });
  res.end(JSON.stringify({ project: 'loja', environment: 'production', version, flags }));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const event = (client, name) => new Promise((resolve) => client.on(name, resolve));

for (const { createClient } of [esm, cjs]) {
  enabled = false;
  const client = createClient({ sdkKey: 'chave', baseUrl });
  const connected = event(client, 'connect');
  await client.ready();
  assert.equal(client.isEnabled('nova', { userKey: 'ação-🚀' }), false);
  await connected;

  const changed = event(client, 'change');
  enabled = true;
  stream.write(`event: version\ndata: ${++version}\n\n`);
  assert.deepEqual(await changed, ['nova']);
  assert.deepEqual(client.evaluate('nova', { userKey: 'ação-🚀' }), { value: true, reason: 'IN_ROLLOUT' });
  client.close();

  await assert.rejects(createClient({ sdkKey: 'outra', baseUrl }).ready());
}

// Fechado o cliente, nada pode segurar o processo: quem usa o SDK num script precisa que ele termine sozinho.
server.close();
setTimeout(() => {
  console.error('O processo não terminou sozinho.');
  process.exit(1);
}, 8000).unref();
console.log(`SDK ok no Node ${process.version}`);
