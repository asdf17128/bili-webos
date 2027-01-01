// Start Vite then run node tools/measure-player-shelf.mjs (Chrome + ffmpeg).
// Defaults to a 902-video collection at 4x CPU slowdown. Set SHELF_COUNT=16 for a small control.
// Real React, Shaka, 1080p AVC decoding and danmaku. All content is synthetic.
// Key timestamps and frame-sampled geometry are browser proxies, not TV display latency.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const base = new URL(process.env.SHELF_URL || 'http://127.0.0.1:5173');
assert.equal(base.hostname, '127.0.0.1');
const cpu = Number(process.env.SHELF_CPU || 4);
const count = Number(process.env.SHELF_COUNT || 902);
assert.ok(Number.isSafeInteger(count) && count >= 2, 'Use a multi-video collection');
const duration = 18;
const dir = mkdtempSync(join(tmpdir(), 'bili-shelf-'));

// SegmentBase input for the production DASH player, as in test-quality-failover-media.
function track(id, video) {
  const file = join(dir, id + '.mp4');
  const src = video ? 'testsrc2=size=1920x1080:rate=30' : 'anullsrc=r=48000';
  const codec = video ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '36', '-bf', '0', '-g', '60', '-sc_threshold', '0'] : ['-c:a', 'aac'];
  execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', src, '-t', String(duration), ...codec,
    '-movflags', '+dash+global_sidx', '-frag_duration', '2000000', file]);
  const bytes = readFileSync(file), index = bytes.indexOf('sidx') - 4, avc = bytes.indexOf('avcC') + 5;
  assert.ok(index > 0 && (!video || avc > 5));
  return { bytes, rep: {
    id, bandwidth: Math.ceil(bytes.length * 8 / duration), baseUrl: 'https://media.fixture.invalid/' + id,
    SegmentBase: { Initialization: '0-' + (index - 1), indexRange: index + '-' + (index + bytes.readUInt32BE(index) - 1) },
    ...(video ? { width: 1920, height: 1080, frameRate: '30', codecs: 'avc1.' + bytes.subarray(avc, avc + 3).toString('hex') } : { codecs: 'mp4a.40.2' }),
  } };
}
let tracks;
try { tracks = { 80: track(80, true), 30280: track(30280, false) }; }
finally { rmSync(dir, { recursive: true, force: true }); }

// Single-part UGC video in a large, multi-BV collection.
const episodes = Array.from({ length: count }, (_, i) => ({
  aid: 100 + i, cid: 200 + i, bvid: 'BVShelf' + i, title: '播放中展开与收起合集 ' + (i + 1),
  arc: { duration, pic: 'https://fixture.invalid/cover-' + i, author: { name: '测试作者', mid: 1 }, stat: { view: 12345 }, pubdate: 1790323200 },
}));
const dm = Array.from({ length: duration * 10 }, (_, i) => '<d p="' + (i / 10) + ',1,25,16777215,0,0,0,' + i + '">测试弹幕 ' + i + '</d>').join('');
function respond(route) {
  const req = route.request(), { origin, pathname } = new URL(req.url());
  if (origin === base.origin) return route.continue();
  if (origin !== 'http://127.0.0.1:9527') return route.abort();
  const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Content-Range' };
  const id = pathname.match(/media\.fixture\.invalid\/(\d+)$/)?.[1];
  if (id) {
    const { bytes } = tracks[id];
    const [a, b] = /^bytes=(\d+)-(\d+)$/.exec(req.headers().range).slice(1).map(Number);
    return route.fulfill({ status: 206, body: bytes.subarray(a, b + 1), contentType: id === '80' ? 'video/mp4' : 'audio/mp4',
      headers: { ...headers, 'content-range': `bytes ${a}-${b}/${bytes.length}` } });
  }
  if (pathname.endsWith('/seg.so')) return route.abort(); // Exercise the XML fallback.
  if (pathname.endsWith('/list.so')) return route.fulfill({ headers, contentType: 'text/xml', body: '<i>' + dm + '</i>' });
  if (pathname.includes('/cover-')) return route.fulfill({ headers, contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#669"/></svg>' });
  let data = {};
  if (pathname.endsWith('/nav')) data = { wbi_img: { img_url: 'https://a/abcdefghijklmnopqrstuvwxyz123456.png', sub_url: 'https://a/abcdefghijklmnopqrstuvwxyz123456.png' } };
  if (pathname.endsWith('/view')) data = { ...episodes[0], owner: episodes[0].arc.author, pages: [{ cid: episodes[0].cid }],
    ugc_season: { title: '合成测试合集', sections: [{ episodes }] } };
  if (pathname.endsWith('/playurl')) data = { quality: 80, accept_quality: [80], dash: { duration, audio: [tracks[30280].rep], video: [tracks[80].rep] } };
  return route.fulfill({ headers, json: { code: 0, data } });
}

// Arm before dispatch so an immediate response still has a known starting
// position. The viewport should expose two full rows or only the preview.
async function measure(page, key) {
  await page.evaluate(key => {
    const panel = document.querySelector('.player-controls-vod');
    const shelf = panel.querySelector('.player-related-scroll');
    const v = document.querySelector('video');
    const opening = key === 'ArrowDown';
    const mounted = panel.querySelectorAll('.related-card').length;
    const top = () => shelf.getBoundingClientRect().top;
    const start = top(), preview = parseFloat(getComputedStyle(panel).getPropertyValue('--preview-height'));
    const target = innerHeight - (opening ? shelf.offsetHeight : preview);
    if (panel.classList.contains('hidden') || Math.abs(target - start) < 100) throw Error('Unexpected initial shelf position');
    window.__shelfMeasurement = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Shelf did not reach target ' + target + ', actual ' + top())), 3500);
      window.addEventListener('keydown', e => {
        if (!e.isTrusted || e.key !== key) return reject(Error('Unexpected key'));
        const elapsed = () => Math.round(performance.now() - e.timeStamp);
        const sample = { key, mounted, eventAgeMs: elapsed(), danmaku: document.querySelector('.danmaku-container').childElementCount };
        // This callback runs after the DOM mutation and synchronous work on that turn.
        const update = new MutationObserver(() => {
          if (panel.classList.contains('recommendations-open') !== opening) return;
          sample.classChangeMs = elapsed();
          update.disconnect();
        });
        update.observe(panel, { attributes: true, attributeFilter: ['class'] });
        const frame = () => {
          const y = top(), ms = elapsed();
          const moved = Math.abs(start - y);
          if (moved >= 1 && sample.firstMoveMs == null) sample.firstMoveMs = ms;
          if (moved >= Math.abs(target - start) / 2 && sample.halfwayMs == null) sample.halfwayMs = ms;
          if (Math.abs(target - y) > 1 || panel.classList.contains('recommendations-open') !== opening) return requestAnimationFrame(frame);
          clearTimeout(timeout);
          resolve({ ...sample, settledMs: ms, mediaMs: Math.round(v.currentTime * 1000) });
        };
        requestAnimationFrame(frame);
      }, { once: true, capture: true });
    });
  }, key);
  await page.keyboard.press(key);
  return page.evaluate(() => window.__shelfMeasurement);
}

const browser = await chromium.launch({ channel: process.env.MEDIA_CHANNEL || 'chrome', args: ['--mute-audio'] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(10000);
  await page.routeWebSocket('**/*', socket => socket.close());
  await page.route('**/*', respond);
  await page.addInitScript(() => {
    localStorage.setItem('bili_settings', JSON.stringify({ language: 'zh', quality: 80, qualityMode: 'manual', danmaku: true }));
    localStorage.setItem('bili_proxyUrl', JSON.stringify('http://127.0.0.1:9527'));
  });
  await page.goto(base.href);
  await page.waitForFunction(() => !!window.__openVideo);
  await page.evaluate(() => window.__openVideo({ bvid: 'BVShelf0', resumeMode: 'none' }));
  await page.waitForFunction(() => document.querySelector('video')?.currentTime > 1.5 && document.querySelector('.danmaku-container')?.childElementCount > 0);
  assert.equal(await page.locator('video').evaluate(v => v.videoWidth), 1920);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  await page.keyboard.press('ArrowUp');
  await page.locator('.player-recommendation-preview .related-card').first().waitFor();
  await page.waitForTimeout(500);
  let previous = 0;
  // Approximate the two-second interval between physical button clicks.
  const start = performance.now();
  for (const [i, key] of ['ArrowDown', 'ArrowUp', 'ArrowDown'].entries()) {
    if (i) await page.waitForTimeout(Math.max(0, 2000 * i - (performance.now() - start)));
    const result = await measure(page, key);
    console.log(JSON.stringify({ cpu, count, ...result }));
    if (!i) assert.equal((await page.locator('.panel-tab-row > div').first().innerText()).trim(), '合集 · ' + count);
    assert.ok(result.mounted > 0 && result.mounted <= count && Number.isFinite(result.classChangeMs));
    assert.ok(result.firstMoveMs <= result.halfwayMs && result.halfwayMs <= result.settledMs);
    assert.ok(result.danmaku > 0 && result.mediaMs > previous, 'playback with active danmaku');
    previous = result.mediaMs;
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
