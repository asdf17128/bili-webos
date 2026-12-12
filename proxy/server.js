import http from 'node:http';
import https from 'node:https';
import { URL } from 'node:url';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream';
import biliReferer from '../service/com.biliwebos.app.service/biliReferer.js';

// Prevent crash on unhandled errors
process.on('uncaughtException', (err) => {
  console.error('[Proxy] Uncaught exception:', err.message);
});
process.on('unhandledRejection', (err) => {
  console.error('[Proxy] Unhandled rejection:', err);
});

const PORT = 9527;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const BILI_HOSTS = [
  'api.bilibili.com',
  'passport.bilibili.com',
  'api.live.bilibili.com',
  's.search.bilibili.com',
  's1.hdslb.com',
  'i0.hdslb.com',
  'i1.hdslb.com',
  'i2.hdslb.com',
  'comment.bilibili.com',
  // Video CDN domains
  'upos-sz-static.bilivideo.com',
  'upos-sz-mirror.bilivideo.com',
  'upos-sz-mirrorcos.bilivideo.com',
  'upos-sz-mirrorhw.bilivideo.com',
  'upos-sz-mirrorali.bilivideo.com',
  'upos-sz-mirroraliov.bilivideo.com',
  'upos-hz-mirrorakam.akamaized.net',
  'cn-hk-eq-bcache-01.bilivideo.com',
  'xy220x145x.mcdn.bilivideo.com',
];

// Allow any bilivideo.com or hdslb.com subdomain; bili credentials/disguise
// headers only ever go to these (see isBiliHost below).
function isAllowedHost(host) {
  return isBiliHost(host) || host === 'translate.googleapis.com' || host === 'archive.biliimg.com';
}

function isBiliHost(host) {
  return BILI_HOSTS.some(h => host === h || host.endsWith('.' + h))
    || host.endsWith('.bilivideo.com')
    || host.endsWith('.bilivideo.cn')
    || host.endsWith('.hdslb.com')
    || host.endsWith('.akamaized.net');
}

// Cookie storage - persisted to file so restart doesn't lose login
import { existsSync, readFileSync as readSync, writeFileSync as writeSync } from 'node:fs';
const COOKIE_FILE = new URL('./cookies.json', import.meta.url).pathname;
let storedCookies = {};
let cookieGeneration = 0;
try { if (existsSync(COOKIE_FILE)) storedCookies = JSON.parse(readSync(COOKIE_FILE, 'utf-8')); } catch {}
function saveCookies() {
  try { writeSync(COOKIE_FILE, JSON.stringify(storedCookies)); return true; }
  catch { return false; }
}

function parseCookies(cookieStr) {
  const cookies = {};
  if (!cookieStr) return cookies;
  cookieStr.split(';').forEach(pair => {
    const [k, ...v] = pair.trim().split('=');
    if (k) cookies[k.trim()] = v.join('=').trim();
  });
  return cookies;
}

function serializeCookies(cookies) {
  return Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
}

// The TV service initializes its anonymous cookie jar at startup. The standalone
// proxy needs the same session for search, but other endpoints need not wait.
let visitorFlight = null;
let visitorRetryAt = 0;

function needsVisitor() {
  return !storedCookies.buvid3 && !storedCookies.buvid4 && !storedCookies.SESSDATA && !storedCookies.DedeUserID;
}

async function readVisitor(signal) {
  const response = await new Promise((resolve, reject) => {
    const request = https.request({
      hostname: 'api.bilibili.com', path: '/x/frontend/finger/spi', method: 'GET', signal,
      headers: { 'User-Agent': USER_AGENT, Referer: 'https://www.bilibili.com/', 'Accept-Encoding': 'identity' },
    }, resolve);
    request.on('error', reject);
    request.end();
  });
  if (response.statusCode !== 200) { response.destroy(); throw new Error('Visitor unavailable'); }
  let body = '';
  for await (const chunk of response) {
    body += chunk;
    if (body.length > 65536) throw new Error('Visitor response too large');
  }
  const { code, data } = JSON.parse(body);
  const usable = value => typeof value === 'string' && /^[a-zA-Z0-9._%=-]{1,256}$/.test(value);
  if (code !== 0 || !usable(data?.b_3)) throw new Error('Invalid visitor response');
  // Only import anonymous fields. In particular never merge SPI account cookies.
  const cookies = { buvid3: data.b_3 };
  if (usable(data.b_4)) cookies.buvid4 = data.b_4;
  const nut = response.headers['set-cookie']?.find(item => item.startsWith('b_nut='))?.split(';')[0].slice(6);
  if (usable(nut)) cookies.b_nut = nut;
  return cookies;
}

function ensureVisitor() {
  if (visitorFlight) return visitorFlight.promise;
  if (Date.now() < visitorRetryAt) return;
  const generation = cookieGeneration;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  const promise = readVisitor(controller.signal).then(cookies => {
    if (generation !== cookieGeneration || controller.signal.aborted || !needsVisitor()) return;
    const previous = storedCookies;
    if (previous.b_nut) delete cookies.b_nut;
    storedCookies = { ...previous, ...cookies };
    if (!saveCookies()) {
      storedCookies = previous;
      throw new Error('Visitor persistence failed');
    }
  }).catch(() => {
    // Let the original search run once. Do not replay denied requests or
    // trigger a new bootstrap on every keystroke while the service is down.
    if (generation === cookieGeneration) visitorRetryAt = Date.now() + 15000;
  }).finally(() => {
    clearTimeout(timer);
    if (visitorFlight?.controller === controller) visitorFlight = null;
  });
  visitorFlight = { controller, promise };
  return promise;
}

const server = http.createServer(async (req, res) => {
  // CORS headers for TV app
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Cookie, X-Set-Cookie');
  res.setHeader('Access-Control-Expose-Headers', 'X-Set-Cookie');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqUrl = new URL(req.url, `http://localhost:${PORT}`);
  const path = reqUrl.pathname;

  // Health check
  if (path === '/ping') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', cookies: Object.keys(storedCookies) }));
    return;
  }

  // Cookie management
  if (path === '/cookies') {
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(storedCookies));
      return;
    }
    if (req.method === 'POST') {
      let body = '';
      req.on('data', c => body += c);
      req.on('end', () => {
        try {
          storedCookies = { ...storedCookies, ...JSON.parse(body) };
          saveCookies();
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
        } catch {
          res.writeHead(400);
          res.end('Invalid JSON');
        }
      });
      return;
    }
  }

  // Clear cookies (logout)
  if (path === '/cookies/clear') {
    cookieGeneration++;
    visitorFlight?.controller.abort();
    visitorFlight = null;
    const anonymous = {};
    for (const key of ['buvid3', 'buvid4', 'b_nut']) if (storedCookies[key]) anonymous[key] = storedCookies[key];
    storedCookies = anonymous;
    const ok = saveCookies();
    res.writeHead(ok ? 200 : 500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok }));
    return;
  }

  // Proxy: /proxy/api.bilibili.com/x/web-interface/popular?ps=20
  if (path.startsWith('/proxy/')) {
    const generation = cookieGeneration;
    const targetPath = path.slice(7); // Remove "/proxy/"
    const slashIdx = targetPath.indexOf('/');
    const hostWithPort = slashIdx > 0 ? targetPath.slice(0, slashIdx) : targetPath;
    const apiPath = slashIdx > 0 ? targetPath.slice(slashIdx) : '/';

    // Parse host and port (e.g., "cdn.bilivideo.cn:8082")
    const [hostname, portStr] = hostWithPort.split(':');
    const port = portStr ? parseInt(portStr) : 443;

    if (!isAllowedHost(hostname)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Host not allowed: ' + hostname }));
      return;
    }

    const query = reqUrl.search || '';
    const fullPath = apiPath + query;

    // Merge cookies from client header and stored cookies
    const clientCookies = parseCookies(req.headers['x-cookie'] || '');
    if (hostname === 'api.bilibili.com' && apiPath === '/x/web-interface/search/type' &&
        req.method === 'GET' && !req.headers['x-cookie'] && needsVisitor()) {
      await ensureVisitor();
      if (res.destroyed) return;
      if (generation !== cookieGeneration || storedCookies.SESSDATA || storedCookies.DedeUserID) {
        res.writeHead(409); res.end('Account session changed'); return;
      }
    }
    const allCookies = { ...storedCookies, ...clientCookies };

    // Detect if this is a CDN/video segment request
    const isCDN = hostname.includes('bilivideo') || hostname.includes('akamaized');

    const options = {
      hostname: hostname,
      port: port,
      path: fullPath,
      method: req.method,
      rejectUnauthorized: false, // Some CDN nodes have non-standard certs
      headers: {
        'User-Agent': USER_AGENT,
        'Accept': isCDN ? '*/*' : 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Accept-Encoding': isCDN ? 'identity' : 'gzip, deflate',
      }
    };

    // Bili credentials + disguise headers go ONLY to the bilibili family —
    // never to third-party hosts (the translator must not see our cookies).
    if (isBiliHost(hostname)) {
      options.headers['Referer'] = biliReferer(hostname, apiPath);
      options.headers['Cookie'] = serializeCookies(allCookies);
      // CDN requests should not send Origin (causes 403)
      if (!isCDN) options.headers['Origin'] = 'https://www.bilibili.com';
    }

    // Forward Range header for video segment requests
    if (req.headers['range']) {
      options.headers['Range'] = req.headers['range'];
    }

    // Forward content-type for POST
    if (req.headers['content-type']) {
      options.headers['Content-Type'] = req.headers['content-type'];
    }

    const proxyReq = https.request(options, (proxyRes) => {
      if (generation !== cookieGeneration) {
        proxyRes.destroy();
        res.writeHead(409); res.end('Account session changed'); return;
      }
      // Capture set-cookie from Bilibili and store them
      const setCookieHeaders = proxyRes.headers['set-cookie'];
      if (isBiliHost(hostname) && setCookieHeaders) {
        const newCookies = {};
        setCookieHeaders.forEach(sc => {
          const parts = sc.split(';')[0];
          const [k, ...v] = parts.split('=');
          if (k) newCookies[k.trim()] = v.join('=').trim();
        });
        storedCookies = { ...storedCookies, ...newCookies };
        saveCookies();
        // Send cookies back to client for storage
        res.setHeader('X-Set-Cookie', JSON.stringify(newCookies));
      }

      // Forward response, decompressing if needed
      const contentType = proxyRes.headers['content-type'] || 'application/octet-stream';
      const encoding = proxyRes.headers['content-encoding'];

      const responseHeaders = {
        'Content-Type': contentType,
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'X-Set-Cookie, Content-Range, Content-Length',
      };

      // Forward relevant headers for CDN/video responses
      if (proxyRes.headers['content-range']) {
        responseHeaders['Content-Range'] = proxyRes.headers['content-range'];
      }
      if (proxyRes.headers['content-length'] && !encoding) {
        responseHeaders['Content-Length'] = proxyRes.headers['content-length'];
      }
      if (proxyRes.headers['accept-ranges']) {
        responseHeaders['Accept-Ranges'] = proxyRes.headers['accept-ranges'];
      }

      res.writeHead(proxyRes.statusCode, responseHeaders);

      let stream = proxyRes;
      if (encoding === 'gzip') {
        stream = proxyRes.pipe(zlib.createGunzip());
      } else if (encoding === 'deflate') {
        // Bilibili uses raw deflate (not zlib-wrapped), so try inflateRaw first
        // by collecting chunks and decompressing manually
        const chunks = [];
        proxyRes.on('data', c => chunks.push(c));
        proxyRes.on('end', () => {
          const buf = Buffer.concat(chunks);
          // Try zlib inflate first, fall back to raw inflate
          zlib.inflate(buf, (err, result) => {
            if (!err) {
              res.end(result);
            } else {
              zlib.inflateRaw(buf, (err2, result2) => {
                if (!err2) {
                  res.end(result2);
                } else {
                  console.error('Deflate decompress failed:', err2.message);
                  res.end(buf); // Forward raw as fallback
                }
              });
            }
          });
        });
        return; // Don't pipe below
      } else if (encoding === 'br') {
        stream = proxyRes.pipe(zlib.createBrotliDecompress());
      }

      stream.pipe(res);
      stream.on('error', (err) => {
        console.error('Decompress error:', err.message);
        res.end();
      });
    });

    proxyReq.on('error', (err) => {
      console.error('Proxy error:', hostname, err.code || 'UPSTREAM');
      if (res.destroyed || res.writableEnded) return;
      if (res.headersSent) { res.destroy(); return; }
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Upstream request failed' }));
    });

    // Forward POST body
    if (req.method === 'POST') {
      req.pipe(proxyReq);
    } else {
      proxyReq.end();
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

// ── Dev-only live danmaku bridge ──────────────────────────────────────────
// On the TV the app talks to the Node service, which holds the B站 chat
// WebSocket (the browser can't: wrong Origin, no cookies). In the dev browser
// that path is simply absent, so live danmaku AND the gift/SC/上舰 interaction
// feed were untestable without the TV (owner 2026-08-02). Reuse the SAME relay
// module the service runs, and expose it over a plain WebSocket here.
import { WebSocketServer } from 'ws';
import { createRequire } from 'node:module';
const requireCjs = createRequire(import.meta.url);
let danmakuRelay = null;
try {
  danmakuRelay = requireCjs('../service/com.biliwebos.app.service/danmaku.js');
} catch (e) {
  console.warn('[Proxy] danmaku relay unavailable:', e.message);
}

const dmWss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  if (!req.url.startsWith('/danmaku')) { socket.destroy(); return; }
  dmWss.handleUpgrade(req, socket, head, (ws) => {
    const q = new URL(req.url, 'http://localhost');
    const roomid = parseInt(q.searchParams.get('roomid') || '0', 10);
    const token = q.searchParams.get('token') || '';
    const host = q.searchParams.get('host') || 'broadcastlv.chat.bilibili.com';
    if (!danmakuRelay || !roomid || !token) { ws.close(); return; }
    const uid = parseInt(storedCookies['DedeUserID'] || '0', 10) || 0;
    const stop = danmakuRelay.connectDanmaku(
      { host, port: 443, roomid, token, buvid: storedCookies['buvid3'] || '', uid,
        cookie: serializeCookies(storedCookies) },
      (text, evt) => {
        if (ws.readyState !== 1) return;
        try { ws.send(JSON.stringify({ danmaku: text || null, event: evt || null })); } catch (e) { /* ignore */ }
      });
    console.log('[Proxy] danmaku bridge open, room', roomid);
    ws.on('close', () => { try { stop && stop(); } catch (e) { /* ignore */ } });
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  🚀 Bilibili proxy server running at http://0.0.0.0:${PORT}`);
  console.log(`  TV app should connect to: http://<your-mac-ip>:${PORT}\n`);
  // Show local IP
  import('node:os').then(os => {
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      for (const net of nets[name]) {
        if (net.family === 'IPv4' && !net.internal) {
          console.log(`  Local IP: http://${net.address}:${PORT}`);
        }
      }
    }
    console.log('');
  });
});
