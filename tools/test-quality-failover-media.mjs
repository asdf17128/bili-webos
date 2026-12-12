// Offline regression with the real Shaka player and browser decoder.
// Start Vite, then run MEDIA_CHANNEL=chrome node tools/test-quality-failover-media.mjs
// Requires ffmpeg (libx264, AAC) and a browser with H.264/AAC support. No login or TV.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const base = process.env.LOADING_BASE_URL || 'http://127.0.0.1:5173';
assert.equal(new URL(base).hostname, '127.0.0.1');
const duration = 12;
const backupQuery = '?sign=backup%2Fonly&part=1';
const dir = mkdtempSync(join(tmpdir(), 'bili-quality-'));
function track(id, width, height) {
  const path = join(dir, id + '.mp4');
  const source = width ? `testsrc2=size=${width}x${height}:rate=24` : 'sine=sample_rate=48000';
  const encode = width ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '36', '-bf', '0', '-g', '48', '-sc_threshold', '0']
    : ['-c:a', 'aac', '-b:a', '64k'];
  execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', source, '-t', String(duration), ...encode,
    '-movflags', '+dash+global_sidx', '-frag_duration', '2000000', path]);
  const bytes = readFileSync(path);
  const index = bytes.indexOf('sidx') - 4;
  assert.ok(index > 0, 'ffmpeg must write a global segment index');
  const avc = bytes.indexOf('avcC') + 5;
  if (width) assert.ok(avc > 5);
  const rep = {
    id, bandwidth: Math.ceil(bytes.length * 8 / duration),
    baseUrl: 'https://main.fixture.invalid/' + id,
    SegmentBase: { Initialization: '0-' + (index - 1), indexRange: index + '-' + (index + bytes.readUInt32BE(index) - 1) },
    ...(width ? { width, height, frameRate: '24', codecs: 'avc1.' + bytes.subarray(avc, avc + 3).toString('hex') }
      : { codecs: 'mp4a.40.2', backupUrl: ['https://backup.fixture.invalid/' + id + backupQuery] }),
  };
  return { bytes, rep };
}
let tracks;
try {
  tracks = { 32: track(32, 854, 480), 16: track(16, 640, 360), 30280: track(30280) };
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const browser = await chromium.launch({ channel: process.env.MEDIA_CHANNEL });
const requests = [], qualities = [];
let deny480 = false;
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(9000);
  await page.routeWebSocket('**/*', socket => socket.close());
  await page.addInitScript(() => {
    localStorage.setItem('bili_settings', JSON.stringify({ language: 'zh', quality: 32, qualityMode: 'manual', danmaku: false }));
    localStorage.setItem('bili_proxyUrl', JSON.stringify('http://127.0.0.1:9527'));
    localStorage.setItem('bili_perfopt', JSON.stringify({ prefetchPage: false, warmPlayer: false }));
  });
  await page.route('**/*', route => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin === new URL(base).origin) return route.continue();
    if (u.origin !== 'http://127.0.0.1:9527') return route.abort();
    const match = u.pathname.match(/^\/proxy\/(main|backup)\.fixture\.invalid\/(\d+)$/);
    if (match) {
      const [, host, id] = match;
      const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Content-Range' };
      if (host === 'main' && (id === '30280' || (deny480 && id === '32'))) {
        requests.push({ host, id, status: 403 });
        return route.fulfill({ status: 403, headers });
      }
      const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers().range);
      assert.ok(range, 'Shaka should issue bounded Range requests');
      const [start, end] = range.slice(1).map(Number);
      const { bytes } = tracks[id];
      assert.ok(start <= end && end < bytes.length);
      const body = bytes.subarray(start, end + 1);
      requests.push({ host, id, status: 206, start, end, query: u.search });
      return route.fulfill({ status: 206, body, contentType: id === '30280' ? 'audio/mp4' : 'video/mp4',
        headers: { ...headers, 'content-range': `bytes ${start}-${end}/${bytes.length}` } });
    }
    let data = {};
    if (u.pathname.endsWith('/nav')) data = { wbi_img: { img_url: 'https://a/abcdefghijklmnopqrstuvwxyz123456.png', sub_url: 'https://a/abcdefghijklmnopqrstuvwxyz123456.png' } };
    if (u.pathname.endsWith('/view')) data = { aid: 1, cid: 2, bvid: 'BVfixture', title: '播放恢复', owner: {}, pages: [{ cid: 2 }] };
    if (u.pathname.endsWith('/playurl')) {
      const qn = Number(u.searchParams.get('qn'));
      qualities.push(qn);
      data = { quality: qn, accept_quality: [32, 16], dash: { duration, audio: [tracks[30280].rep], video: [tracks[qn].rep] } };
    }
    return route.fulfill({ json: { code: 0, data } });
  });
  await page.goto(base);
  await page.waitForFunction(() => !!window.__openVideo);
  assert.ok(await page.evaluate(types => types.every(type => MediaSource.isTypeSupported(type)), [
    `video/mp4; codecs="${tracks[32].rep.codecs}"`, `video/mp4; codecs="${tracks[16].rep.codecs}"`, 'audio/mp4; codecs="mp4a.40.2"',
  ]), 'Use MEDIA_CHANNEL=chrome to select a browser with H.264/AAC support');
  await page.evaluate(() => window.__openVideo({ bvid: 'BVfixture', resumeMode: 'none' }));
  const sample = () => page.locator('video').evaluate(v => ({
    position: v.currentTime, width: v.videoWidth, paused: v.paused, audio: v.webkitAudioDecodedByteCount,
    frames: v.getVideoPlaybackQuality().totalVideoFrames,
  }));
  await page.waitForFunction(() => document.querySelector('video')?.currentTime > 1.5 || document.querySelector('.player-error'));
  assert.equal(await page.locator('.player-error').count(), 0, 'startup failed');
  const before = await sample();
  assert.ok(before.audio > 0 && before.frames > 0, 'startup should decode audio and video');
  assert.equal(before.width, 854);
  assert.equal(requests.filter(r => r.id === '30280' && r.status === 403).length, 1);
  assert.ok(requests.some(r => r.host === 'backup' && r.status === 206));
  await page.keyboard.press('ArrowUp');
  await page.locator('.player-btns [data-control="settings"]').click();
  await page.locator('.player-more-panel [data-control="quality"]').click();
  const marker = requests.length;
  await page.locator('.quality-option').filter({ hasText: '360P' }).click();
  await page.waitForFunction(() => document.querySelector('video')?.videoWidth === 640 || document.querySelector('.player-error'));
  assert.equal(await page.locator('.player-error').count(), 0, 'playback interrupted after quality switch');
  const resumed = await sample();
  assert.ok(resumed.position >= before.position - 0.2, 'switch lost the old playhead');
  await page.waitForFunction(t => document.querySelector('video').currentTime > t + 0.5, resumed.position);
  const after = await sample();
  assert.equal(after.width, 640);
  assert.ok(after.audio > 0 && after.frames > resumed.frames, 'switch should decode audio and video');
  assert.ok(requests.slice(marker).some(r => r.host === 'backup' && r.status === 206 && r.query === backupQuery));
  assert.deepEqual(qualities, [32, 32, 16]);
  console.log('PASS real Shaka switch with denied primary audio', { before, resumed, after });

  // Make 480P unavailable and switch back while paused. The previous stream
  // must be reloaded from its working audio backup and remain paused.
  await page.keyboard.press('Escape');
  await page.locator('.player-btns [data-control="play"]').click();
  await page.waitForFunction(() => document.querySelector('video').paused);
  const paused = await sample();
  await page.locator('.player-btns [data-control="settings"]').click();
  await page.locator('.player-more-panel [data-control="quality"]').click();
  deny480 = true;
  const restoreStart = requests.length;
  await page.locator('.quality-option').filter({ hasText: '480P' }).click();
  await page.waitForFunction(() => document.querySelector('.player-toast') || document.querySelector('.player-error'));
  await page.waitForFunction(() => document.querySelector('.player-error') ||
    (!document.querySelector('.player-page .loading') && document.querySelector('video')?.readyState >= 2));
  assert.equal(await page.locator('.player-error').count(), 0, 'failed to restore paused stream');
  const restored = await sample();
  assert.equal(restored.paused, true);
  assert.equal(restored.width, 640);
  assert.ok(Math.abs(restored.position - paused.position) < 0.2);
  const restoreRequests = requests.slice(restoreStart);
  const denials = requests.filter(r => r.status === 403).map(r => r.id);
  assert.deepEqual(denials, ['30280', '32'], 'a previously failed URL must not be selected again');
  assert.ok(restoreRequests.some(r => r.id === '16' && r.status === 206));
  assert.ok(restoreRequests.some(r => r.host === 'backup' && r.status === 206));
  assert.deepEqual(qualities, [32, 32, 16, 32]);
  await page.keyboard.press('Escape');
  await page.locator('.player-btns [data-control="play"]').click();
  await page.waitForFunction(t => document.querySelector('video').currentTime > t + 0.5, restored.position);
  const playing = await sample();
  assert.ok(playing.audio > 0 && playing.frames > restored.frames, 'rollback should decode audio and video');
  console.log('PASS real Shaka rollback after failed paused switch', { paused, restored, playing, denials });
} catch (err) {
  console.log({ qualities, requests: requests.map(r => [r.host, r.id, r.status, r.start, r.end]) });
  throw err;
} finally {
  await browser.close();
}
