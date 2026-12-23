// Focus/scroll/playback checks on the installed development TV. No account writes
// beyond ordinary playback history; all timing-sensitive assertions share one CDP session.
import { Client } from 'ssh2';
import { WebSocket } from 'ws';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import assert from 'node:assert/strict';
import { tvPassphrase } from './_tvpass.mjs';

const output = process.env.UX_OUTPUT || '/tmp/bili-tv-ux';
const navigationOnly = process.argv.includes('--navigation-only');
mkdirSync(output, { recursive: true });
const conn = new Client();
const results = [];
let server, ws;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const overall = setTimeout(() => { console.error('TV UX check timed out'); process.exit(1); }, 180000);
try {
  await new Promise((resolve, reject) => {
    conn.on('ready', resolve).on('error', reject);
    conn.connect({ host: '192.168.50.94', port: 9922, username: 'prisoner',
      privateKey: readFileSync(process.env.HOME + '/.ssh/tv_webos'), passphrase: tvPassphrase(),
      algorithms: { serverHostKey: ['ssh-rsa'] }, readyTimeout: 10000 });
  });
  server = net.createServer(socket => conn.forwardOut('127.0.0.1', 0, '127.0.0.1', 9998, (error, remote) => {
    if (error) { socket.end(); return; } socket.pipe(remote).pipe(socket);
  }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const pages = await new Promise((resolve, reject) => http.get(`http://127.0.0.1:${port}/json`, response => {
    let body = ''; response.on('data', part => body += part); response.on('end', () => { try { resolve(JSON.parse(body)); } catch (error) { reject(error); } });
  }).on('error', reject));
  const app = pages.find(p => p.url?.includes('biliwebos'));
  assert.ok(app, 'BiliTV must be running');
  ws = new WebSocket(app.webSocketDebuggerUrl.replace(/127\.0\.0\.1:\d+/, `127.0.0.1:${port}`));
  await new Promise(resolve => ws.on('open', resolve));
  let seq = 0;
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => { ws.off('message', handler); reject(new Error(`CDP timeout: ${method}`)); }, 12000);
    const handler = raw => { const message = JSON.parse(raw); if (message.id !== id) return;
      ws.off('message', handler); clearTimeout(timer);
      message.error ? reject(new Error(message.error.message)) : resolve(message.result);
    };
    ws.on('message', handler); ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result?.value;
  };
  const key = async (name, settleMs = 280) => {
    const vk = { ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Enter: 13, GoBack: 461 }[name];
    for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key: name, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    if (settleMs) await sleep(settleMs);
  };
  const state = () => evaluate(`(() => {
    const grid = document.querySelector('.browse-page .video-grid');
    const focus = document.querySelector('[data-focus-id].focused');
    const card = grid?.querySelector('.video-card.focused');
    const box = card && card.getBoundingClientRect();
    const viewport = grid?.closest('.video-grid-viewport');
    const vp = viewport && viewport.getBoundingClientRect();
    const v = document.querySelector('video');
    return { focus: focus && focus.getAttribute('data-focus-id'), scroll: grid && grid.style.transform,
      cards: grid?.querySelectorAll('.video-card').length || 0, modern: !!document.querySelector('.browse-header'),
      visible: !!box && !!vp && box.top >= vp.top && box.bottom <= vp.bottom + 1,
      video: v ? { t: v.currentTime, ready: v.readyState, paused: v.paused, ended: v.ended, width: v.videoWidth } : null,
      fresh: !window.__uxBeforeReload && document.readyState === 'complete',
      search: !!document.querySelector('.search-input') && document.querySelectorAll('.search-discovery .search-recs').length === 2,
      config: !!document.querySelector('.config-intro') && !!document.querySelector('.config-options'),
      primary: document.querySelector('.player-controls-vod:not(.hidden) .player-control.focused')?.dataset.control,
      settingsAction: document.querySelector('.player-more-panel:not(.ctrl-popup) .player-more-action.focused')?.dataset.control,
      endPanel: !!document.querySelector('.panel-tab-row') && !!document.querySelector('.related-card'),
      player: !!document.querySelector('.player-container, .player-placeholder'),
      redesigned: !!document.querySelector('.sidebar .tv-icon'),
      expanded: document.querySelector('.sidebar')?.dataset.expanded,
      mainX: document.querySelector('.main-content')?.getBoundingClientRect().x,
      broken: Array.from(document.querySelectorAll('.video-card-thumb img')).filter(i => i.complete && !i.naturalWidth).length };
  })()`);
  const wait = async (predicate, timeout = 20000) => {
    const end = Date.now() + timeout; let current;
    do { current = await state(); if (predicate(current)) return current; await sleep(400); } while (Date.now() < end);
    throw new Error('State timeout: ' + JSON.stringify(current));
  };
  const shot = async name => { const image = await call('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${output}/${name}.png`, Buffer.from(image.data, 'base64')); };
  const check = (name, condition, detail) => { results.push({ name, pass: !!condition, detail }); console.log(condition ? 'PASS' : 'FAIL', name, detail || ''); assert.ok(condition, name); };

  // The primary strip wraps and may skip unavailable controls. Only press
  // OK after verifying the actual action, never on a nearby account button.
  const focusPrimary = async id => {
    const count = await evaluate("document.querySelectorAll('.player-btns .player-control').length");
    for (let n = 0; n < count; n++) {
      if ((await state()).primary === id) return;
      await key('ArrowRight');
    }
    throw new Error('Primary control unreachable: ' + id);
  };
  await evaluate('window.__uxBeforeReload = true');
  await call('Page.reload');
  let current = await wait(s => s.fresh && s.modern && s.cards > 5 && s.focus);
  if (current.focus?.startsWith('sidebar-')) await key('ArrowRight');
  await wait(s => s.focus === 'content-0-0' && s.visible);
  await sleep(1200); await shot('tv-home');
  current = await state(); check('new TV build renders with visible focus', current.modern && current.visible, current.focus);
  check('gallery rail renders vector icons and collapses while browsing', current.redesigned && current.expanded === 'false');
  for (let i = 0; i < 3; i++) await key('ArrowDown');
  await key('ArrowRight');
  const before = await state();
  await key('GoBack');
  current = await state(); check('Back to sidebar preserves exact scroll offset', current.scroll === before.scroll && current.focus?.startsWith('sidebar-'), `${before.scroll} -> ${current.scroll}`);
  check('expanded drawer does not move the content surface', current.expanded === 'true' && current.mainX === before.mainX);
  await shot('tv-drawer');
  await key('ArrowRight'); current = await wait(s => s.focus === before.focus && s.scroll === before.scroll);
  check('Right restores the exact card', current.focus === before.focus && current.scroll === before.scroll, current.focus);
  await key('GoBack'); await key('Enter');
  current = await wait(s => s.focus === 'content-0-0' && s.visible && s.scroll === 'translateY(0px)' && s.cards > 5);
  check('OK explicitly refreshes and resets to row zero', true, current.focus);
  for (let i = 0; i < 10; i++) await key('ArrowDown');
  await sleep(600); current = await state();
  check('deep grid card stays fully inside its real viewport', current.visible, current.focus);
  await shot('tv-deep-grid');
  if (!navigationOnly) {
    const playbackOrigin = await state();
    await key('Enter');
    current = await wait(s => s.video && s.video.t > 0.5 && s.video.ready >= 2, 35000);
    check('real video starts', true, `t=${current.video.t.toFixed(1)}s ready=${current.video.ready}`);
    await key('Enter');
    check('OK pauses actual playback', (await state()).video?.paused);
    await key('Enter');
    await wait(s => s.video && !s.video.paused);
    check('OK resumes actual playback', true);
    const seekOrigin = (await state()).video.t;
    const seekKey = seekOrigin > 20 ? 'ArrowLeft' : 'ArrowRight';
    // Observe on the TV itself. A state round trip between keys can consume
    // the whole 1s auto-commit window; a late Back is no longer cancellation.
    await evaluate(`(() => {
      window.__scrubCheck=[];
      window.__scrubInput=e=>window.__scrubCheck.push({key:e.key,at:performance.now(),t:document.querySelector('video')?.currentTime});
      document.addEventListener('keydown',window.__scrubInput,true);
    })()`);
    await key(seekKey, 0);
    await key('GoBack', 0);
    const scrub = await evaluate(`(() => {
      document.removeEventListener('keydown',window.__scrubInput,true);
      const events=window.__scrubCheck;delete window.__scrubInput;delete window.__scrubCheck;
      return {events,t:document.querySelector('video')?.currentTime};
    })()`);
    const scrubStart=scrub.events.find(e=>e.key===seekKey), scrubBack=scrub.events.find(e=>e.key==='GoBack');
    check('scrub keeps playback near the original position before confirmation', scrubBack && Math.abs(scrubBack.t-seekOrigin)<3, JSON.stringify(scrub));
    check('Back cancels pending scrub without leaving playback', scrubStart && scrubBack && scrubBack.at-scrubStart.at<1000 && Math.abs(scrub.t-seekOrigin)<4, JSON.stringify(scrub));
    const commitOrigin = (await state()).video.t;
    await key(seekKey); await key('Enter'); await sleep(1000);
    const committed = (await state()).video.t;
    check('OK commits scrub to its new position', seekKey === 'ArrowLeft' ? committed < commitOrigin - 5 : committed > commitOrigin + 5, `${commitOrigin.toFixed(1)} -> ${committed.toFixed(1)}`);
    // Screenshot encoding on the TV can exceed scrub's 1s commit window.
    // Capture a separate preview after timing-sensitive cancel/OK assertions.
    await key(seekKey); await shot('tv-scrub');
    await key('ArrowUp'); await shot('tv-player');
    check('player uses the shared icon control shelf', await evaluate('document.querySelectorAll(".player-control .tv-icon").length > 3'));
    await focusPrimary('settings');
    await key('Enter');
    await wait(s => !!s.settingsAction, 5000);
    const popup = async name => {
      const actions = await evaluate("Array.from(document.querySelectorAll('.player-more-panel:not(.ctrl-popup) .player-more-action'), el => el.dataset.control)");
      const start = actions.indexOf((await state()).settingsAction);
      const target = actions.indexOf(name);
      assert.ok(start >= 0 && target >= 0, name + ' available in playback settings');
      for (let i = 0; i < Math.abs(target - start); i++) await key(target > start ? 'ArrowDown' : 'ArrowUp');
      assert.equal((await state()).settingsAction, name, name + ' control reachable');
      await key('Enter');
      check(name + ' popup opens on the selected option', await evaluate(`document.querySelectorAll('.ctrl-popup.${name}-popup .quality-option.focused.active[aria-pressed=true]').length === 1`));
      await shot('tv-' + name);
      await key('GoBack');
      check(name + ' Back closes only its popup and restores the control',
        (await state()).settingsAction === name && await evaluate("!document.querySelector('.ctrl-popup') && !!document.querySelector('.player-controls-vod:not(.hidden)')"));
    };
    await popup('speed');
    await popup('quality');
    await key('GoBack');
    check('Back from playback settings restores the primary settings button', (await state()).primary === 'settings');
    for (let i = 0; i < 6 && (await state()).video; i++) await key('GoBack');
    // The video can detach before the grid restores its focus ring.
    current = await wait(s => !s.video && !s.player && s.focus, 4000);
    check('leaving playback restores card and scroll', !current.video && current.focus === playbackOrigin.focus && current.scroll === playbackOrigin.scroll, current.focus);
    await shot('tv-return');
  }
  // Leave a clean home screen ready for the owner to inspect.
  await key('GoBack'); await key('Enter');
  await wait(s => s.focus === 'content-0-0' && s.cards > 5);
  await sleep(1200); await shot('tv-home');
  const hasResume = await evaluate('document.querySelectorAll(".resume-card").length > 0');
  if (hasResume) {
    await key('ArrowUp'); current = await state();
    check('resume shelf is reachable directly above the first feed row', current.focus === 'content--1-0');
    await shot('tv-resume');
    if (!navigationOnly) {
      const position = await evaluate('Number(document.querySelector(".resume-card.focused").dataset.resumeAt)');
      await key('Enter');
      current = await wait(s => s.video && s.video.ready >= 2 && s.video.t >= position - 1, 35000);
      check('continue watching starts at the displayed saved position', current.video.t < position + 20, `saved=${position}s actual=${current.video.t.toFixed(1)}s`);
      for (let i = 0; i < 6 && (await state()).video; i++) await key('GoBack');
      current = await wait(s => !s.video && !s.player && s.focus, 4000);
      check('leaving a resumed video restores the resume card', !current.video && current.focus === 'content--1-0', current.focus);
    }
    await key('ArrowDown');
  }
  if (!navigationOnly) {
    await evaluate("window.__openVideo({bvid:'BV1xx411c7Xg',resumeMode:'none'})");
    await wait(s => s.video && s.video.t > 0.5 && s.video.ready >= 2, 35000);
    await evaluate('document.querySelector("video").currentTime = document.querySelector("video").duration - 0.25');
    await wait(s => s.video?.ended && s.video.paused && s.endPanel, 15000);
    await sleep(500);
    check('ended video exposes replay and the navigable related panel', await evaluate('!!document.querySelector(".panel-tab-row") && !!document.querySelector(".related-card") && /重播|Replay|Repetir/.test(document.querySelector(".player-control[data-control=play]")?.getAttribute("aria-label") || "")'));
    await key('ArrowUp'); // cancels up-next, then goes to the tabs
    const originalScale = await evaluate('document.documentElement.style.getPropertyValue("--ui-scale")');
    try {
      for (const scale of [1, 1.25]) {
        await evaluate(`document.documentElement.style.setProperty('--ui-scale','${scale}');document.querySelector('.player-controls').scrollTop=0`);
        await sleep(350);
        const boxes = await evaluate(`(() => {
          const box = selector => {const r=document.querySelector(selector).getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height}};
          return {progress:box('.player-progress-bar'),buttons:box('.player-btns'),tabs:box('.panel-tab-row')};
        })()`);
        check('recommendations keep progress and controls separated at scale '+scale,
          boxes.progress.height>=6 && boxes.buttons.top>=boxes.progress.bottom+8 && boxes.tabs.top>=boxes.buttons.bottom+8, JSON.stringify(boxes));
        await shot('tv-player-shelf-'+scale);
      }
    } finally {
      await evaluate(`document.documentElement.style.setProperty('--ui-scale',${JSON.stringify(originalScale)})`);
    }
    await shot('tv-ended');
    await key('ArrowUp');
    await focusPrimary('play');
    await key('Enter');
    current = await wait(s => s.video && !s.video.paused && s.video.t < 8 && s.video.ready >= 2, 15000);
    check('replay remains reachable with the remote after playback ends', true, `t=${current.video.t.toFixed(1)}`);
    for (let i = 0; i < 6 && (await state()).video; i++) await key('GoBack');
  }
  await key('GoBack');
  await wait(s => s.focus === 'sidebar-1-0');
  await key('ArrowUp'); await key('ArrowRight');
  await wait(s => s.search && s.focus === 'content-0-0');
  check('search presents its native input and two discovery columns', await evaluate('!!document.querySelector(".search-input") && document.querySelectorAll(".search-discovery .search-recs").length === 2'));
  await shot('tv-search');
  await key('GoBack');
  await wait(s => s.focus === 'sidebar-0-0');
  await key('ArrowUp'); await key('ArrowRight');
  await wait(s => s.config && s.focus === 'content-0-0');
  check('preferences use the two-column layout', await evaluate('!!document.querySelector(".config-intro") && !!document.querySelector(".config-options")'));
  await shot('tv-settings');
  const settingLabel = () => evaluate('document.querySelector(".config-options .settings-row.focused > span")?.textContent');
  const order = ['0-0', '1-0', '2-0', '3-0', '3-1', '4-0', '5-0', '6-0', '7-0'].map(n => 'content-' + n);
  const rows = await evaluate("Array.from(document.querySelectorAll('.config-options > .settings-row'), el => ({ id: el.dataset.focusId, label: el.firstElementChild.textContent }))");
  assert.deepEqual(rows.slice(0,order.length).map(row => row.id), order);
  const walk = async (ids, direction) => {
    for (const [index, id] of ids.entries()) {
      if (index) await key(direction);
      assert.equal((await state()).focus, id, direction + ' follows visible settings order');
      assert.equal(await settingLabel(), rows.find(row => row.id === id).label);
    }
  };
  await walk(order, 'ArrowDown');
  await walk(order.slice().reverse(), 'ArrowUp');
  check('settings move in the same order as the screen in both directions', true, rows.slice(0, order.length).map(row=>row.label).join(' -> '));
  const previousSettings = await evaluate('localStorage.getItem("bili_settings")');
  await walk(order.slice(0,order.indexOf('content-4-0') + 1), 'ArrowDown');
  for (const id of ['content-4-0', 'content-5-0', 'content-6-0']) {
    const origin = await settingLabel();
    assert.equal((await state()).focus, id);
    assert.equal(origin, rows.find(row => row.id === id).label);
    await key('Enter');
    const danmaku = id === 'content-4-0';
    let expected = origin;
    if (danmaku) {
      assert.equal(await evaluate("document.querySelector('.dm-settings h2')?.textContent"), origin);
      expected = await evaluate("document.querySelector('.dm-setting-row.selected span')?.textContent");
      assert.ok(expected && await evaluate("document.querySelector('.dm-setting-row:first-child')?.classList.contains('selected')"));
      await key('Enter');
    }
    const picker = await evaluate(`(() => {
      const menu = document.querySelector('.settings-picker');
      const options = menu && Array.from(menu.children).slice(1);
      return menu && { title: menu.firstElementChild.textContent, count: options.length, active: options.findIndex(el => el.textContent.includes('✓')) };
    })()`);
    assert.equal(picker?.title, expected);
    assert.ok(picker.count > 1 && picker.active >= 0);
    await key(picker.active === picker.count - 1 ? 'ArrowUp' : 'ArrowDown');
    await key('GoBack');
    assert.ok(await evaluate("!document.querySelector('.settings-picker')"));
    if (danmaku) {
      assert.equal(await evaluate("document.querySelector('.dm-setting-row.selected span')?.textContent"), expected);
      await key('GoBack');
      assert.ok(await evaluate("!document.querySelector('.dm-settings')"));
    }
    assert.equal((await state()).focus, id);
    assert.equal(await settingLabel(), origin);
    assert.ok(previousSettings === await evaluate('localStorage.getItem("bili_settings")'), 'Back preserves settings: '+origin);
    await key('ArrowDown');
  }
  check('all font pickers open for the selected row and cancel without changing settings', (await state()).focus === 'content-7-0');

  await key('GoBack');
  check('bottom navigation focus remains visible when the drawer opens', await evaluate(`(() => {
    const e = document.querySelector('.sidebar-item.focused'), n = e.closest('nav');
    return e.getBoundingClientRect().bottom <= n.getBoundingClientRect().bottom + 1;
  })()`));
  await key('ArrowDown'); await key('ArrowDown'); await key('ArrowRight');
  await wait(s => s.focus?.startsWith('content-') && s.cards > 5);
  await sleep(500); await shot('tv-home');
} catch (error) { console.error(error.message); results.push({ name: 'completion', pass: false, detail: error.message }); process.exitCode = 1; }
finally {
  writeFileSync(`${output}/device.json`, JSON.stringify(results, null, 2));
  clearTimeout(overall); ws?.close(); server?.close(); conn.end();
}
