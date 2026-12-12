// Standalone browser proxy: execute its real handler with isolated disk and
// loopback upstream sockets. Only ESM imports and I/O boundaries are adapted.
import http from 'node:http';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { WebSocketServer } from 'ws';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream';
import biliReferer from '../service/com.biliwebos.app.service/biliReferer.js';

let held, failSave = false, saved = '{}', now = Date.now();
let bootstrapCount = 0, mode = 'valid', releaseBootstrap;
const searches = [], covers = [], errors = [];
const upstream = http.createServer((req, res) => {
  if (req.url === '/x/frontend/finger/spi') {
    bootstrapCount++;
    assert.equal(req.headers.cookie, undefined);
    const reply = () => {
      res.setHeader('Set-Cookie', ['SESSDATA=must-not-be-saved', 'b_nut=fixture-nut; Path=/']);
      res.end(JSON.stringify({ code: 0, data: { b_3: 'visitor-3', b_4: 'visitor-4', SESSDATA: 'ignore' } }));
    };
    if (mode === 'held') { releaseBootstrap = reply; return; }
    if (mode === 'stall-headers') return;
    if (mode === 'stall-body') { res.write('{'); return; }
    if (mode === 'reset') return req.socket.destroy();
    if (mode === 'oversize') return res.end(' '.repeat(65537) + '{"code":0,"data":{"b_3":"unexpected"}}');
    if (mode === 'malformed') return res.end('{"code":0,"data":{"b_3":"bad;value"}}');
    if (mode === 'denied') return res.end('{"code":-412}');
    return reply();
  }
  if (req.url.startsWith('/x/web-interface/search/type?')) {
    assert.equal(req.url, '/x/web-interface/search/type?page_size=3');
    searches.push(req.headers.cookie || '');
    const ready = /(?:^|; )(?:buvid3|SESSDATA)=[^;]+/.test(searches.at(-1));
    return res.end(JSON.stringify({ code: ready && mode !== 'denied' ? 0 : -412 }));
  }
  if (req.url === '/cover') {
    covers.push(req.headers);
    res.setHeader('Set-Cookie', 'SESSDATA=must-not-be-saved');
    return res.end('image');
  }
  if (req.url.startsWith('/reset?')) return req.socket.destroy();
  held = () => { res.setHeader('Set-Cookie', 'SESSDATA=late-proxy-fixture'); res.setHeader('Content-Type', 'application/json'); res.end('{"code":0}'); };
});
await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
let server, ready;
const listening = new Promise(resolve => { ready = resolve; });
const sourceUrl = new URL('../proxy/server.js', import.meta.url);
const source = readFileSync(sourceUrl, 'utf8').replace(/^import .*;\n/gm, '').replaceAll('import.meta.url', JSON.stringify(sourceUrl.href));
vm.runInNewContext(source, {
  http: { createServer: handler => {
    server = http.createServer(handler);
    const listen = server.listen.bind(server);
    server.listen = () => listen(0, '127.0.0.1', ready);
    return server;
  } },
  https: { request: (opts, cb) => http.request({ ...opts, hostname: '127.0.0.1', port: upstream.address().port }, cb) },
  URL, Buffer, zlib, pipeline, WebSocketServer, createRequire, biliReferer, AbortController,
  Date: class extends Date { static now() { return now; } },
  existsSync: () => true, readSync: () => saved,
  writeSync: (path, value) => { if (failSave) throw new Error('fixture disk full'); saved = value; },
  process: { on() {} }, console: { log() {}, warn() {}, error(...parts) { errors.push(parts.join(' ')); } },
  setTimeout: (fn, ms) => setTimeout(fn, mode.startsWith('stall-') ? 70 : ms), clearTimeout,
}, { filename: sourceUrl.pathname });
await listening;
const base = 'http://127.0.0.1:' + server.address().port;
const search = (headers = {}) => fetch(base + '/proxy/api.bilibili.com/x/web-interface/search/type?page_size=3',
  { headers, signal: AbortSignal.timeout(3000) });
const setCookies = async values => {
  const response = await fetch(base + '/cookies', { method: 'POST', body: JSON.stringify(values) });
  assert.ok(response.ok);
};
const fresh = async nextMode => {
  now += 60000;
  mode = nextMode;
  await setCookies({ buvid3: '', buvid4: '', b_nut: '', SESSDATA: '', DedeUserID: '' });
};
const pendingSearch = async () => {
  await fresh('held');
  releaseBootstrap = null;
  const pending = search();
  const untilStarted = Date.now() + 1500;
  while (!releaseBootstrap && Date.now() < untilStarted) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(releaseBootstrap);
  return { pending };
};
try {
  const first = await Promise.all([search(), search(), search()]);
  for (const res of first) assert.equal((await res.json()).code, 0, 'initial anonymous search');
  assert.equal(bootstrapCount, 1);
  assert.equal(searches.length, 3);
  assert.ok(searches.every(header => header.includes('buvid3=visitor-3') && !header.includes('SESSDATA')));
  assert.deepEqual(JSON.parse(saved), { buvid3: 'visitor-3', buvid4: 'visitor-4', b_nut: 'fixture-nut' });
  mode = 'denied';
  assert.equal((await (await search()).json()).code, -412);
  assert.equal(bootstrapCount, 1);
  assert.equal(searches.length, 4);
  console.log('PASS first concurrent searches share anonymous startup and denied search is never replayed');

  await fresh('valid');
  await search({ 'X-Cookie': 'buvid3=explicit' });
  assert.ok(searches.at(-1).includes('buvid3=explicit'));
  await setCookies({ SESSDATA: 'account' });
  await search();
  assert.ok(searches.at(-1).includes('SESSDATA=account'));
  assert.equal(bootstrapCount, 1);
  console.log('PASS explicit client cookies and signed-in sessions take precedence');

  const cover = await fetch(base + '/proxy/archive.biliimg.com/cover', { headers: { 'X-Cookie': 'SESSDATA=private' } });
  assert.equal(await cover.text(), 'image');
  assert.equal(covers[0].cookie, undefined);
  assert.equal(cover.headers.get('X-Set-Cookie'), null);
  assert.equal(JSON.parse(saved).SESSDATA, 'account');
  assert.equal((await fetch(base + '/proxy/sub.archive.biliimg.com/cover')).status, 403);
  console.log('PASS exact search cover host cannot send or store credentials');

  for (const failure of ['stall-headers', 'stall-body', 'reset', 'oversize', 'malformed', 'denied', 'disk']) {
    await fresh(failure);
    failSave = failure === 'disk';
    const count = bootstrapCount;
    for (let i = 0; i < 2; i++) {
      const res = await search();
      assert.equal((await res.json()).code, -412);
      assert.ok(!searches.at(-1).includes('visitor-3'));
    }
    assert.equal(bootstrapCount, count + 1);
    assert.ok(!JSON.parse(saved).buvid3);
    failSave = false;
    console.log('PASS anonymous startup failure is bounded and keeps the original response:', failure);
  }

  const visitorRace = await pendingSearch();
  await setCookies({ buvid3: 'newer' });
  releaseBootstrap();
  assert.equal((await (await visitorRace.pending).json()).code, 0);
  assert.ok(searches.at(-1).includes('buvid3=newer'));
  assert.equal(JSON.parse(saved).buvid3, 'newer');
  console.log('PASS bootstrap cannot replace an identity supplied by the app while waiting');

  const loginRace = await pendingSearch();
  const requests = searches.length;
  await setCookies({ SESSDATA: 'signed-in' });
  releaseBootstrap();
  assert.equal((await loginRace.pending).status, 409);
  assert.equal(searches.length, requests);
  assert.equal(JSON.parse(saved).SESSDATA, 'signed-in');
  console.log('PASS a pending visitor search cannot run under a newly signed-in account');

  const { pending } = await pendingSearch();
  await fetch(base + '/cookies/clear', { method: 'POST' });
  releaseBootstrap();
  assert.equal((await pending).status, 409);
  assert.equal(searches.length, requests);
  assert.deepEqual(JSON.parse(saved), {});
  console.log('PASS logout cancels pending visitor startup and prevents stale search dispatch');

  const reset = await fetch(base + '/proxy/api.bilibili.com/reset?key=PRIVATE');
  assert.equal(reset.status, 502);
  assert.ok(!errors.join(' ').includes('PRIVATE'));
  console.log('PASS upstream request errors end with 502 without logging the query');

  await setCookies({ SESSDATA: 'proxy-fixture', DedeUserID: '123', buvid3: 'anonymous-fixture' });
  const old = fetch(base + '/proxy/api.bilibili.com/late-cookie');
  const until = Date.now() + 3000;
  while (!held && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(held, 'upstream request missing');
  assert.deepEqual(await (await fetch(base + '/cookies/clear', { method: 'POST' })).json(), { ok: true });
  assert.equal(JSON.parse(saved).SESSDATA, undefined);
  assert.equal(JSON.parse(saved).DedeUserID, undefined);
  assert.equal(JSON.parse(saved).buvid3, 'anonymous-fixture');
  console.log('PASS proxy clears account credentials and persists anonymous fingerprints');
  held();
  const response = await old;
  assert.equal(response.status, 409);
  assert.equal(response.headers.get('X-Set-Cookie'), null);
  assert.equal(JSON.parse(saved).SESSDATA, undefined);
  console.log('PASS proxy rejects late Set-Cookie and old account response');
  failSave = true;
  const failed = await fetch(base + '/cookies/clear', { method: 'POST' });
  assert.equal(failed.status, 500); assert.equal((await failed.json()).ok, false);
  failSave = false;
  assert.equal((await (await fetch(base + '/cookies/clear', { method: 'POST' })).json()).ok, true);
  console.log('PASS proxy persistence failure is retryable');
} finally {
  await Promise.all([server, upstream].map(s => new Promise(resolve => { s.closeAllConnections(); s.close(resolve); })));
}
