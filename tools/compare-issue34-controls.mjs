// Real anonymous playback in Chrome, opt-in only. Keep URLs, responses, error
// strings and Chrome/service logs out of the timing report.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';

async function measure(page, paused, hold) {
  const focus = page.locator('.player-btns .player-control.focused');
  if (!await focus.isVisible()) await page.keyboard.press('ArrowUp');
  await focus.waitFor({ timeout: 3000 });
  const read = () => page.evaluate(() => {
    const video = document.querySelector('video');
    const quality = video.getVideoPlaybackQuality();
    return { time: video.currentTime, frames: quality.totalVideoFrames, dropped: quality.droppedVideoFrames, paused: video.paused };
  });
  const start = await read();
  await page.evaluate(() => {
    const current = () => document.querySelector('.player-btns .player-control.focused')?.dataset.control;
    let previous = current();
    window.__moves = 0;
    window.__observer = new MutationObserver(() => {
      const next = current();
      if (next && next !== previous) window.__moves++;
      if (next) previous = next;
    });
    window.__observer.observe(document.querySelector('.player-btns'), { subtree: true, attributes: true, attributeFilter: ['class'] });
    window.__timing.reset();
  });
  const count = hold ? 32 : 8;
  for (let i = 0; i < count; i++) {
    if (hold) await page.keyboard.down('ArrowRight');
    else await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(hold ? 80 : 230);
  }
  if (hold) await page.keyboard.up('ArrowRight');
  await page.waitForTimeout(150);
  const end = await read();
  const row = await page.evaluate(state => {
    window.__observer.disconnect();
    return { ...window.__timing.snapshot()[state], moves: window.__moves };
  }, paused ? 'paused' : 'playing');
  const mediaMs = Math.round((end.time - start.time) * 1000);
  const videoFrames = end.frames - start.frames;
  const valid = row.keys === count && row.frames > 0 && row.timers > 0 &&
    row.moves === count - row.stale - row.coalesced && row.moves > 0 &&
    start.paused === paused && end.paused === paused &&
    (paused ? mediaMs === 0 : mediaMs > 0 && videoFrames > 0) && await focus.isVisible();
  return { ...row, mediaMs, videoFrames, dropped: end.dropped - start.dropped, valid };
}

async function sample(browser, bvid) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const result = { bvid, pageErrors: 0 };
  page.on('pageerror', () => result.pageErrors++);
  let stage = 'startup';
  try {
    await page.addInitScript(() => localStorage.setItem('bili_settings', JSON.stringify({
      quality: 32, qualityMode: 'manual', danmaku: false, subtitle: false,
    })));
    await page.goto('http://127.0.0.1:5193/');
    await page.waitForFunction(() => window.__openVideo);
    stage = 'bridge';
    await page.waitForFunction(async () => (await import('/src/api/client.js')).devBridgeState(), null, { timeout: 6000 });
    stage = 'playback';
    await page.evaluate(id => window.__openVideo({ bvid: id, resumeMode: 'none' }), bvid);
    await page.waitForFunction(() => {
      const v = document.querySelector('video');
      return v && v.videoWidth && !v.paused && v.currentTime > 1 && v.readyState >= 2;
    });
    stage = 'track';
    result.track = await page.evaluate(async () => {
      window.__timing = (await import('/src/player/controlTiming.js')).controlTiming;
      const v = document.querySelector('video');
      const active = window.__shakaPlayer.getVariantTracks().find(track => track.active);
      const mpd = new DOMParser().parseFromString(window.__lastMpd, 'application/xml');
      const codec = name => /^(avc1|hvc1|hev1|av01|mp4a)(\.[a-z0-9]+)*$/i.test(name) ? name : null;
      return {
        width: v.videoWidth, height: v.videoHeight, rate: v.playbackRate,
        qn: Number(mpd.querySelector('Representation[mimeType="video/mp4"]').getAttribute('id')),
        fps: Number(active.frameRate), video: codec(active.videoCodec), audio: codec(active.audioCodec),
      };
    });
    if (result.track.qn !== 32 || result.track.rate !== 1 || !result.track.fps || !result.track.video || !result.track.audio) {
      throw new Error('Unexpected playback conditions');
    }
    for (const state of ['playing', 'paused']) {
      if (state === 'paused') await page.evaluate(() => document.querySelector('video').pause());
      for (const action of ['tap', 'hold']) {
        stage = state + '-' + action;
        result[stage] = await measure(page, state === 'paused', action === 'hold');
        if (!result[stage].valid) process.exitCode = 1;
      }
    }
    if (result.pageErrors) process.exitCode = 1;
  } catch {
    result.error = stage;
    process.exitCode = 1;
  } finally {
    await page.close();
  }
  return result;
}

// Require readiness from our own processes. A successful /ping could instead
// belong to another dev session with the developer's account.
function ready(child, pattern) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(reject, 15000);
    const done = callback => {
      clearTimeout(timeout);
      child.stdout.off('data', check);
      child.stdout.resume();
      callback();
    };
    const check = chunk => { if (pattern.test(String(chunk))) done(resolve); };
    child.stdout.on('data', check);
    child.once('error', () => done(reject));
    child.once('exit', () => done(reject));
  });
}

async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
  const exited = once(child, 'exit');
  child.kill();
  await exited;
}

export async function runPlayback(cases) {
  const state = await mkdtemp(join(tmpdir(), 'bili-c9-'));
  const stdio = ['ignore', 'pipe', 'ignore'];
  const bridge = spawn(process.execPath, ['tools/dev-service.mjs'], {
    env: { ...process.env, BILI_DEV_STATE_DIR: state }, stdio,
  });
  const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5193', '--strictPort'], {
    cwd: 'app', stdio,
  });
  let browser;
  try {
    await Promise.all([ready(bridge, /bridge ready/), ready(vite, /Local:/)]);
    browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
    console.log(JSON.stringify({ at: new Date().toISOString(), chrome: browser.version() }));
    for (const [bvid] of cases) {
      if (bridge.exitCode !== null || vite.exitCode !== null || bridge.signalCode || vite.signalCode) throw new Error();
      console.log(JSON.stringify(await sample(browser, bvid)));
    }
  } finally {
    await browser?.close().catch(() => {});
    await Promise.all([stop(vite), stop(bridge)]);
    await rm(state, { recursive: true });
  }
}
