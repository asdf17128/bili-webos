// Deterministic TV interaction regressions. Real Chromium input; no account or TV needed.
// Start Vite first, then: node tools/test-tv-ux.mjs [--baseline]
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { decodeQr } from './_decode-qr.mjs';
import { PNG } from 'pngjs';

const baseline = process.argv.includes('--baseline');
const baseUrl = process.env.UX_URL || 'http://127.0.0.1:5173';
const output = process.env.UX_OUTPUT || '/tmp/bili-tv-ux';
// Optional old stylesheet is served only inside isolated sidebar fixtures.
// It never replaces production source while another verification is running.
const sidebarBaselineCss = process.env.UX_SIDEBAR_BASELINE_CSS
  ? await readFile(process.env.UX_SIDEBAR_BASELINE_CSS, 'utf8') : null;
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
let failed = 0;
const reports = [];
const items = (prefix, count = 30) => Array.from({ length: count }, (_, i) => ({
  bvid: `BV${prefix}${i}`, title: `${prefix} · ${['山海之间，寻找生活的另一种可能', '周末放映室：值得慢慢看的故事', '把平凡的日子拍成电影'][i % 3]}`,
  pic: `https://i0.hdslb.com/bfs/archive/ux-${i}.jpg`, duration: 680 + i * 17,
  owner: { name: '生活记录者', mid: i + 1 }, stat: { view: 18700 + i * 300 },
}));

async function fixture(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: options.outputScale || 1, serviceWorkers: 'block' });
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.addInitScript(options => {
    // Keep Chromium's real geometry/scroll callbacks; remove only the API
    // absent from Chromium 51–57 (webOS 4.x uses 53).
    if (options.legacyIntersection) delete IntersectionObserverEntry.prototype.isIntersecting;
    if (options.noIntersection) delete window.IntersectionObserver;
    delete window.webOS;
    localStorage.setItem('bili_proxyUrl', JSON.stringify('http://127.0.0.1:9527'));
    localStorage.setItem('bili_perfopt', JSON.stringify({ prefetchPage: !!options.prefetch, warmPlayer: false }));
    if (!localStorage.getItem('bili_settings')) localStorage.setItem('bili_settings', JSON.stringify({ language: options.language || 'zh', uiScale: options.scale || 1, gridCols: options.cols || 3 }));
    if (options.auth) localStorage.setItem('bili_auth', JSON.stringify({ SESSDATA: 'ux-test-only', DedeUserID: '123', bili_jct: 'test-csrf' }));
    if (options.searchHistory) localStorage.setItem('bili_searchHistory', JSON.stringify(['电影配乐', '山野徒步', '周末厨房']));
  }, options);
  const page = await context.newPage();
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const calls = { feed: 0, qr: 0, popular: 0, folders: [], follows: [], following: false };
  const delayedAnime = options.delayAnime && new Promise(resolve => { calls.releaseAnime = resolve; });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(baseUrl).origin) {
      if (sidebarBaselineCss && options.sidebarGeometry && url.pathname.endsWith('/tv-design.css')) {
        return route.fulfill({ contentType: 'application/javascript', body:
          `const css=${JSON.stringify(sidebarBaselineCss)};const style=document.createElement('style');style.textContent=css;document.head.appendChild(style);export default css;` });
      }
      if (options.immediateFeed && url.pathname === '/src/api/client.js') {
        const response = await route.fetch();
        const source = await response.text();
        assert.ok(source.includes('export async function getRecommend(freshType, ps) {'));
        return route.fulfill({ response, body: source.replace('export async function getRecommend(freshType, ps) {', 'export async function getRecommend(freshType, ps) { if (window.__instantFeed) return window.__instantFeed;') });
      }
      if (process.env.UX_LEGACY_LAYOUT && url.pathname.endsWith('/tv-design.css')) {
        const response = await route.fetch();
        return route.fulfill({ response, body: (await response.text()).replace('@supports not (display: grid)', '@supports (display: grid)') });
      }
      return route.continue();
    }
    if (url.pathname.includes('ux-')) {
      const n = Number((url.pathname.match(/ux-(\d+)/) || [0, 0])[1]);
      const colors = ['#254958', '#6d4e3e', '#365148', '#454563', '#4a5a66', '#695460'];
      return route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="672" height="378"><rect width="672" height="378" fill="${colors[n % 6]}"/><circle cx="470" cy="115" r="55" fill="#e6d4b1" opacity=".7"/><path d="M0 340L220 120L420 350L550 180L672 300V378H0" fill="#14222a" opacity=".7"/></svg>` });
    }
    if (url.port === '9528') return route.abort();
    let body = { code: 0, data: {} };
    if (url.pathname.endsWith('/nav')) body.data = { isLogin: !!options.auth, mid: 123, uname: options.accountName || 'UX Test', ...(options.premium ? {vip:{status:1,type:2}} : {}), wbi_img: { img_url: 'https://example.com/abcdefghijklmnopqrstuvwxyz123456.png', sub_url: 'https://example.com/abcdefghijklmnopqrstuvwxyz123456.png' } };
    if (url.pathname.endsWith('/x/relation')) {
      if (options.relationError) return route.abort();
      body.data = { attribute: calls.following ? 2 : 0 };
    }
    if (url.pathname.endsWith('/x/relation/modify')) {
      const form = Object.fromEntries(new URLSearchParams(route.request().postData()));
      assert.equal(form.csrf, 'test-csrf'); assert.equal(form.fid, '1');
      calls.follows.push(form);
      if (options.followDelay) await new Promise(r => setTimeout(r, options.followDelay));
      if (options.followError) body = {code:-352};
      else calls.following = form.act === '1';
    }
    if (url.pathname.endsWith('/view')) body.data = {aid:100,cid:2,owner:{mid:1,name:'测试UP'}};
    if (url.pathname.endsWith('/followings')) body.data = {list:[]};
    if (url.pathname.includes('/top/feed/rcmd')) {
      calls.feed++;
      if (options.feedDelay) await new Promise(r => setTimeout(r, options.feedDelay));
      if (options.feedError) return route.abort();
      body.data = { item: items('推荐') };
    }
    if (url.pathname.endsWith('/popular')) { calls.popular++; body.data = { list: items('热门'), no_more: true }; }
    if (url.pathname.endsWith('/space/bangumi/follow/list')) {
      const params = url.searchParams;
      const type = Number(params.get('type')), pn = Number(params.get('pn')), ps = Number(params.get('ps'));
      (calls.series ||= []).push({ type, pn, ps, vmid: params.get('vmid') });
      if (delayedAnime && type === 1) await delayedAnime;
      if (options.failSeriesPage === pn && calls.series.length === pn) return route.abort();
      const total = options.emptyAnime && type === 1 ? 0 : options.moreSeries ? ps + 4 : 4;
      const list = Array.from({ length: Math.min(ps, total - (pn - 1) * ps) }, (_, i) => {
        const n = (pn - 1) * ps + i - (pn > 1 ? 1 : 0); // Page two repeats the last season.
        const name = type === 1 ? '番剧' : '电视剧';
        return { season_id: type * 1000 + n, title: name + n, season_type_name: name,
          cover: 'https://i0.hdslb.com/bfs/archive/ux-' + n + '.jpg',
          progress: n ? '' : '看到第3话', is_new: n ? 0 : 1,
          new_ep: { id: 508, title: '8', index_show: '更新至第8话' } };
      });
      body.data = { list, total, pn, ps };
    }
    if (url.pathname.endsWith('/history/cursor')) {
      if (options.historyDelay) await new Promise(r => setTimeout(r, options.historyDelay));
      if (options.historyError) return route.abort();
      body.data = { list: options.resume ? items('续播', 5).map((v, i) => ({
        history: { bvid: v.bvid, cid: 101 + i, business: 'archive' }, title: v.title,
        cover: v.pic, author_name: v.owner.name, duration: 700,
        progress: i === 3 ? -1 : i === 4 ? 695 : 125 + i * 75,
      })) : [] };
      if (calls.reorderHistory) body.data.list.unshift(body.data.list.splice(1,1)[0]);
      if (calls.withoutFirst) body.data.list.shift();
      if (calls.emptyHistory) body.data.list = [];
    }
    if (url.pathname.endsWith('/folder/created/list-all')) {
      if (options.folderError) return route.abort();
      body.data = { list: options.emptyFolders ? [] : [{ id: 1, title: '音乐收藏', media_count: 30 }, { id: 2, title: '旅行收藏', media_count: 30 }] };
    }
    if (url.pathname.endsWith('/folder/collected/list')) {
      if (options.subscriptionError) return route.abort();
      const pn = Number(url.searchParams.get('pn'));
      assert.equal(url.searchParams.get('platform'), 'web');
      body.data = { list: options.emptySubscriptions ? [] : pn === 1
        ? [{ id: 11, type: 11, title: '订阅收藏夹', media_count: 30 }, { id: 12, type: 21, title: '订阅合集', mid: 123, media_count: 30 }]
        : [{ id: 13, type: 11, title: '下一页订阅', media_count: 30 }], has_more: pn === 1 && !options.emptySubscriptions };
    }
    if (url.pathname.endsWith('/seasons_archives_list')) {
      assert.equal(url.searchParams.get('season_id'), '12');
      body.data = { archives: items('合集'), page: { total: 30 } };
    }
    if (url.pathname.endsWith('/resource/list')) {
      const folder = Number(url.searchParams.get('media_id')), pn = Number(url.searchParams.get('pn'));
      calls.folders.push({ folder, pn });
      if (options.slowFolder === folder) await new Promise(r => setTimeout(r, 1000));
      body.data = { medias: items(`收藏${folder}`).map(v => ({ ...v, cover: v.pic, upper: v.owner })), has_more: false };
    }
    if (url.pathname.endsWith('/ranking/v2')) {
      calls.ranking = url.searchParams.get('rid');
      body.data = { list: items('分区') };
    }
    if (url.pathname.endsWith('/region/feed/rcmd')) {
      const rid = url.searchParams.get('from_region'), pn = url.searchParams.get('display_id');
      (calls.regions ||= []).push([rid, pn]);
      if (pn === '3') body = { code: 62013 };
      else body.data = { archives: items('频道' + pn, 15).map(({ owner, pic, ...video }) =>
        ({ ...video, goto: 'av', author: owner, cover: pic })) };
    }
    if (url.pathname.endsWith('/search/square')) body.data = { trending: { list: [{ keyword: '风景' }, { keyword: '音乐' }] } };
    if (url.pathname.endsWith('/search/type')) {
      const q = url.searchParams.get('keyword');
      if (q === '旧搜索') await new Promise(r => setTimeout(r, 1200));
      if (q === '网络失败') return route.abort();
      body.data = { result: items(q, 12), numResults: 12 };
    }
    if (url.pathname.endsWith('/qrcode/generate')) { calls.qr++; body = { code: -1 }; }
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body), headers: { 'access-control-allow-origin': '*' } });
  });
  await page.goto(baseUrl);
  return { context, page, calls, errors, options };
}
async function test(name, fn, options) {
  if (process.env.UX_FILTER && !new RegExp(process.env.UX_FILTER).test(name)) return;
  const f = await fixture(options);
  try { await fn(f); assert.deepEqual(f.errors, [], 'uncaught browser errors'); reports.push({ name, pass: true }); console.log('PASS', name); }
  catch (e) { failed++; reports.push({ name, pass: false, error: e.message }); console.log('FAIL', name, e.message.split('\n')[0]); await f.page.screenshot({ path: `${output}/${baseline ? 'before' : 'after'}-${reports.length}.png` }); }
  finally { await f.context.close(); }
}
const focused = page => page.evaluate(() => document.querySelector('[data-focus-id].focused')?.getAttribute('data-focus-id'));
const ready = page => page.waitForSelector('.video-card');

const sidebarNames = page => page.locator('.sidebar-label').allTextContents().then(names => names.slice(6, -2));
const defaultNames = ['游戏', '动画', '音乐', '知识', '娱乐', '鬼畜'];
const partitionDialog = page => page.locator('.partition-editor');
const openPartitions = async page => {
  await ready(page);
  await page.locator('.sidebar-item').last().click();
  await page.locator('.settings-partitions').click();
  await partitionDialog(page).waitFor();
};

await test('issue 74: remote toggles, sorts, saves, restores focus and the correct ranking', async ({ page, calls }) => {
  await ready(page);
  assert.deepEqual(await sidebarNames(page), defaultNames);
  const press = async (...keys) => { for (const key of keys) await page.keyboard.press(key); };
  await press('Escape', 'ArrowUp', 'ArrowUp', 'ArrowRight');
  await page.waitForSelector('.config-page .settings-row.focused');
  await press('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter');
  const panel = partitionDialog(page);
  await panel.waitFor();
  assert.equal(await panel.locator('.partition-list').count(), 2);
  assert.equal(await panel.locator('.is-current .partition-name').innerText(), '游戏');
  const current = () => panel.locator('[data-list="shown"] .partition-name').allTextContents();
  assert.deepEqual(await current(), defaultNames);
  assert.ok(await panel.locator('[data-list="hidden"] .partition-scroll').evaluate(el => el.scrollHeight <= el.clientHeight));
  await page.screenshot({ path: output + '/partitions.png' });
  await press('Enter', 'ArrowDown');
  assert.equal((await current())[1], '游戏');
  await press('Escape');
  assert.deepEqual(await current(), defaultNames, 'back during a move cancels just that move');
  await press('Enter', 'ArrowRight');
  assert.deepEqual(await current(), defaultNames.slice(1));
  await press('ArrowLeft', 'Enter'); // Undo the hide.
  assert.deepEqual(await current(), defaultNames);
  await press('ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter'); // Add Tech
  assert.deepEqual(await current(), [...defaultNames, '科技数码']);
  await press('ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'Enter', 'ArrowLeft'); // Return to the new item and pin.
  await page.screenshot({ path: output + '/partitions-sorting.png' });
  const names = ['科技数码', ...defaultNames];
  assert.deepEqual(await current(), names);
  assert.deepEqual(await sidebarNames(page), defaultNames, 'changes remain staged');
  await press('Enter', 'Escape');
  assert.equal(await panel.locator('footer .is-current').innerText(),'保存');
  await press('Escape');
  assert.equal(await panel.locator('.is-current .partition-name').innerText(), '科技数码');
  await press('Escape', 'Enter');
  await panel.waitFor({ state: 'detached' });
  assert.deepEqual(await sidebarNames(page), names);
  assert.equal(await focused(page), 'content-3-1');
  await press('Escape');
  assert.equal(await page.locator('.sidebar-item.focused').innerText(), '设置');
  await press('ArrowDown');
  assert.equal(await focused(page), 'sidebar-0-0');
  await page.reload(); await ready(page);
  assert.deepEqual(await sidebarNames(page), names);
  await page.locator('.sidebar-item').filter({ hasText: '科技数码' }).click();
  await page.locator('.browse-header h1').filter({ hasText: '科技数码' }).waitFor();
  await page.waitForSelector('.browse-page .video-card.focused');
  assert.equal(calls.ranking, '1012');
  await press('Escape');
  assert.equal(await focused(page), 'sidebar-6-0');
});

await test('issue 74: pointer hides everything, cancels edits, saves empty, then restores defaults', async ({ page }) => {
  await openPartitions(page);
  const panel = partitionDialog(page);
  const click = name => panel.getByRole('button', { name, exact: true }).click();
  await click('隐藏游戏');
  await page.keyboard.press('Backspace');
  assert.equal(await panel.locator('footer .is-current').innerText(),'保存');
  await click('取消');
  await page.waitForTimeout(180);
  assert.equal(await focused(page),'content-3-1');
  assert.deepEqual(await sidebarNames(page), defaultNames);
  await page.keyboard.press('Enter');
  for (const name of defaultNames) await click('隐藏' + name);
  await click('保存');
  assert.deepEqual(await sidebarNames(page), []);
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
  assert.equal(await focused(page), 'sidebar-7-0');
  await page.reload();
  await openPartitions(page);
  assert.deepEqual(await sidebarNames(page), []);
  await click('恢复默认');
  await panel.getByRole('button', { name:'移动音乐' }).hover();
  await click('上移音乐');
  assert.equal(await panel.locator('[data-list="shown"] .partition-name').nth(1).innerText(), '音乐');
  await click('下移音乐');
  await click('保存');
  assert.deepEqual(await sidebarNames(page), defaultNames);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.bili_settings).gridCols), 4);
}, { cols: 4, scale: 1.25 });

await test('issue 74: drag to insert, rearrange, cancel or hide without extra clicks', async ({page}) => {
  await openPartitions(page);
  const dialog = partitionDialog(page);
  const cell = id => dialog.locator('[data-partition-id="' + id + '"]');
  const current = () => dialog.locator('[data-list="shown"] .partition-name').allTextContents();
  const drag = async (from, to, offset, cancel = false) => {
    const a = await cell(from).boundingBox(), b = await cell(to).boundingBox();
    await page.mouse.move(a.x+90,a.y+36);
    await page.mouse.down();
    await page.mouse.move(b.x+90,b.y+offset,{steps:8});
    await dialog.locator('.partition-ghost').waitFor();
    if (cancel) await page.keyboard.press('Escape');
    else if (from === 1012) await page.screenshot({path:output+'/partitions-drag.png'});
    await page.mouse.up();
    assert.equal(await dialog.locator('[data-sorting]').count(),0);
  };
  await drag(1012,1008,12);
  assert.deepEqual(await current(), ['科技数码', ...defaultNames]);
  await drag(1008,1003,64);
  const order=['科技数码','动画','音乐','游戏','知识','娱乐','鬼畜'];
  assert.deepEqual(await current(),order);
  await drag(1008,1004,30,true);
  assert.deepEqual(await current(),order);
  await drag(1008,1004,30);
  assert.deepEqual(await current(),order.filter(n => n!=='游戏'));
  await dialog.getByRole('button',{name:'撤销'}).click();
  assert.deepEqual(await current(),order);
  await dialog.getByRole('button',{name:'保存'}).click();
  assert.deepEqual(await sidebarNames(page),order);
  // Allow layout and hover events on the newly uncovered settings row.
  await page.waitForTimeout(180);
  assert.equal(await focused(page),'content-3-1');
  await page.locator('[data-focus-id="content-3-0"]').hover();
  assert.equal(await focused(page),'content-3-0');
});

await test('issue 74: wheel reaches the editor, scrolls only the pointed list and returns to D-pad', async ({page}) => {
  await ready(page);
  await page.locator('.sidebar-item').last().click();
  await page.waitForSelector('.config-page .settings-row.focused');
  for (let n=0;n<3;n++) await page.keyboard.press('ArrowDown');
  await page.locator('.settings-row.focused').hover();
  await page.mouse.wheel(0,120);
  await page.waitForSelector('.settings-partitions.focused');
  await page.keyboard.press('Enter');
  const dialog=partitionDialog(page);
  await page.keyboard.press('ArrowRight');
  for (let n=0;n<13;n++) await page.keyboard.press('Enter');
  const list=dialog.locator('[data-list="shown"] .partition-scroll');
  assert.ok(await list.evaluate(el=>el.scrollTop>0));
  const box=await list.boundingBox();
  await page.mouse.move(box.x+90,box.y+80);
  await page.mouse.wheel(0,-1300);
  await page.waitForFunction(()=>document.querySelector('[data-list="shown"] .partition-scroll').scrollTop===0);
  await page.mouse.move(box.x+95,box.y+30);
  await page.keyboard.press('ArrowDown');
  assert.equal(await list.locator('.is-current .partition-name').innerText(),'动画');
  assert.equal(await focused(page),'content-3-1');
});

await test('issue 74: non-ranked channel uses current paged feed and stops at end', async ({page,calls}) => {
  await openPartitions(page);
  await page.getByRole('button', { name:'展示生活兴趣' }).click();
  await page.getByRole('button', { name:'保存' }).click();
  await page.locator('.sidebar-item').filter({hasText:'生活兴趣'}).click();
  await page.waitForSelector('.browse-page .video-card.focused');
  assert.equal(calls.ranking, undefined);
  assert.match(await page.locator('.video-card.focused').innerText(), /生活记录者/);
  for (let i=0; i<4; i++) await page.keyboard.press('ArrowDown');
  await page.getByText(/频道2/).first().waitFor();
  for (let i=0; i<6; i++) await page.keyboard.press('ArrowDown');
  await page.getByText('已显示全部内容', {exact:true}).waitFor();
  assert.deepEqual(calls.regions, [['1030','1'],['1030','2'],['1030','3']]);
});

for (const language of ['zh', 'en', 'es']) {
  await test('issue 74: large text, all categories, deep focus and storage error ('+language+')', async ({page}) => {
    await openPartitions(page);
    const panel = partitionDialog(page);
    const labels = await panel.locator('.partition-name').allTextContents();
    assert.equal(new Set(labels).size, 31);
    if (language !== 'zh') assert.doesNotMatch(await panel.innerText(), /[一-龥]/);
    const clipped = await panel.locator('button, .partition-name').evaluateAll(nodes =>
      nodes.filter(el => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1).map(el => el.textContent));
    assert.deepEqual(clipped, []);
    await page.screenshot({path:output+'/partitions-'+language+'-large.png'});
    await page.keyboard.press('ArrowRight');
    for (let i=0; i<25; i++) await page.keyboard.press('Enter');
    assert.equal(await panel.locator('[data-list="shown"] .partition-name').count(), 31);
    const last = panel.locator('.is-current');
    assert.equal(await last.locator('.partition-order').innerText(), '31');
    const r = await last.boundingBox();
    assert.ok(r.y + r.height < 930);
    await page.keyboard.press('Enter'); await page.keyboard.press('ArrowLeft');
    assert.equal(await last.locator('.partition-order').innerText(), '1');
    await page.keyboard.press('Escape');
    const save = panel.locator('footer button').last();
    await page.evaluate(() => {
      window.realSet = Storage.prototype.setItem;
      Storage.prototype.setItem = () => { throw new Error('quota'); };
    });
    await save.click();
    assert.equal((await sidebarNames(page)).length, 6);
    await page.evaluate(() => { Storage.prototype.setItem = window.realSet; });
    await save.click();
    assert.equal((await sidebarNames(page)).length, 31);
    await page.keyboard.press('Escape');
    assert.equal(await focused(page), 'sidebar-38-0');
    const box = await page.locator('.sidebar-item.focused').boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= 1080);
    await page.keyboard.press('ArrowDown');
    assert.equal(await focused(page), 'sidebar-0-0');
  }, { language, scale: 1.25 });
}

await test('creator follow completes after menu closes',async({page,calls})=>{
 await ready(page);await page.locator('.video-card').first().hover();
 await page.keyboard.down('Enter');await page.waitForTimeout(1100);await page.keyboard.up('Enter');
 await page.getByText('关注 UP 主',{exact:true}).click();await page.keyboard.press('Escape');
 await page.locator('.video-card').first().locator('.followed-badge').waitFor();
 assert.equal(calls.follows.length,1);assert.equal(await page.locator('.cardmenu').count(),0);
},{auth:true,followDelay:600});

for (const scenario of ['success', 'failure', 'read-failure', 'guest']) await test('creator follow menu: '+scenario, async ({page,calls,options}) => {
 await ready(page);
 const card=page.locator('.video-card').first();
 await card.hover();
 await page.keyboard.down('Enter');await page.waitForTimeout(1100);await page.keyboard.up('Enter');
 await page.getByText('关注 UP 主',{exact:true}).waitFor();
 if(scenario==='read-failure') {
  await page.getByText('关注状态读取失败，请重试',{exact:true}).waitFor();
  options.relationError=false;
  await page.getByText('关注 UP 主',{exact:true}).click();await page.waitForTimeout(300);
  assert.equal(calls.follows.length,0,'unknown relationship is read before any write');
 }
 await page.getByText('关注 UP 主',{exact:true}).hover();
 await page.keyboard.press('Enter');
 if(scenario==='guest') {
  await page.getByText('请先登录后关注 UP 主',{exact:true}).waitFor();assert.equal(calls.follows.length,0);return;
 }
 if(scenario==='failure') {
  await page.getByText('关注操作失败，请重试',{exact:true}).waitFor();
  assert.equal(await page.getByText('关注 UP 主',{exact:true}).count(),1);
  assert.equal(await card.locator('.followed-badge').count(),0);
  options.followError=false;
  await page.getByText('关注 UP 主',{exact:true}).click();
 }
 // Repeat while the first request is pending must not submit a second toggle.
 await page.keyboard.down('Enter');await page.waitForTimeout(120);await page.keyboard.up('Enter');
 await page.getByText('取消关注 UP 主',{exact:true}).waitFor();
 assert.equal(calls.follows.length,scenario==='failure'?2:1);
 assert.equal(await card.locator('.followed-badge').count(),1);
 await page.screenshot({path:output+'/follow-'+scenario+'.png'});
 await page.getByText('取消关注 UP 主',{exact:true}).click();
 await page.getByText('已取消关注',{exact:true}).waitFor();
 assert.equal(await card.locator('.followed-badge').count(),0);
 await page.keyboard.press('Escape');assert.equal(await page.locator('.cardmenu').count(),0);
 await page.keyboard.press('ArrowRight');assert.notEqual(await focused(page),'content-0-0');
}, {auth:scenario!=='guest',followDelay:500,followError:scenario==='failure',relationError:scenario==='read-failure'});

await test('long-press menu requires release then a new confirmation and can reopen', async ({ page }) => {
  await ready(page); await page.waitForTimeout(700);
  await page.keyboard.press('ArrowRight');
  const origin = await focused(page);
  for (let round = 0; round < 2; round++) {
    await page.keyboard.down('Enter');
    for (let i = 0; i < 22; i++) {
      await page.waitForTimeout(50); await page.keyboard.down('Enter');
    }
    assert.equal(await page.locator('.cardmenu').count(), 1);
    assert.equal(await page.locator('.cardmenu-msg').count(), 0);
    await page.keyboard.up('Enter');
    assert.equal(await page.locator('.cardmenu').count(), 1);
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    assert.equal(await page.locator('.cardmenu').count(), 0);
    assert.equal(await focused(page), origin);
  }
});

await test('loading retains a usable sidebar focus', async ({ page }) => {
  await page.waitForTimeout(700);
  assert.match(await focused(page) || '', /^sidebar-/);
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(page), 'sidebar-2-0');
}, { feedDelay: 1700 });
await test('pointer hover does not scroll the grid', async ({ page }) => {
  await ready(page); await page.waitForTimeout(700);
  const before = await page.locator('.video-grid').evaluate(el => el.style.transform);
  await page.mouse.move(470, 980); await page.waitForTimeout(800);
  assert.equal(await page.locator('.video-grid').evaluate(el => el.style.transform), before);
});
await test('wheel still moves a row that the pointer already highlights', async ({ page }) => {
  await ready(page); await page.waitForTimeout(400);
  const card = await page.locator('[data-focus-id="content-1-0"]').boundingBox();
  await page.mouse.move(card.x + 80, card.y + 80);
  await page.waitForTimeout(150);
  assert.equal(await focused(page), 'content-1-0');
  const before = await page.locator('.video-grid').evaluate(el => el.style.transform);
  await page.mouse.wheel(0, 200); await page.waitForTimeout(350);
  const after = await page.locator('.video-grid').evaluate(el => el.style.transform);
  assert.notEqual(after, before, 'wheel must anchor the highlighted row');
  await page.mouse.move(500, 980); await page.mouse.wheel(0, -200); await page.waitForTimeout(350);
  assert.equal(await page.locator('.video-grid').evaluate(el => el.style.transform), 'translateY(0px)');
});
await test('sidebar keeps scroll; Right restores the same card', async ({ page, calls }) => {
  await ready(page); await page.waitForTimeout(700);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight');
  const before = await focused(page);
  const scroll = await page.locator('.video-grid').evaluate(el => el.style.transform);
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(250);
  assert.equal(await page.locator('.video-grid').evaluate(el => el.style.transform), scroll, 'sidebar must preserve scroll');
  const requests = calls.feed;
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(450);
  assert.equal(calls.feed, requests, 'Right must not refresh');
  assert.equal(await focused(page), before, 'return to last card');
});
await test('OK intentionally refreshes the current sidebar section', async ({ page, calls }) => {
  await ready(page); await page.waitForTimeout(700);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Backspace');
  const requests = calls.feed;
  await page.keyboard.press('Enter'); await page.waitForTimeout(650);
  assert.equal(calls.feed, requests + 1);
  assert.equal(await focused(page), 'content-0-0');
  assert.equal(await page.locator('.video-grid').evaluate(el => el.style.transform), 'translateY(0px)');
});
await test('passing follow in sidebar never opens login', async ({ page }) => {
  await ready(page); await page.waitForTimeout(700);
  await page.keyboard.press('Backspace');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(400);
  assert.equal(await page.locator('.login-page').count(), 0);
});
await test('native search editing keeps Backspace and caret arrows', async ({ page }) => {
  await ready(page); await page.locator('.sidebar-item').filter({ hasText: '搜索' }).click();
  await page.locator('.search-input').click(); await page.keyboard.type('abc');
  await page.keyboard.press('Backspace');
  assert.equal(await page.locator('.search-input').inputValue(), 'ab');
  await page.keyboard.press('ArrowLeft'); await page.keyboard.type('X');
  assert.equal(await page.locator('.search-input').inputValue(), 'aXb');
});
await test('committed Chinese search shows results without Enter or losing the keyboard', async ({ page }) => {
  await ready(page); await page.locator('.sidebar-item').filter({ hasText: '搜索' }).click();
  const input = page.locator('.search-input');
  await input.click(); await input.dispatchEvent('compositionstart');
  await input.fill('电影'); await page.waitForTimeout(1100);
  assert.equal(await page.locator('.search-results-grid').count(), 0);
  await input.dispatchEvent('compositionend', { data: '电影' });
  await page.locator('.search-results-grid .video-card').first().waitFor();
  assert.ok(await input.evaluate(el => el === document.activeElement));
  await page.locator('.search-submit').click();
  await page.waitForFunction(() => JSON.parse(localStorage.bili_searchHistory || '[]').includes('电影'));
});
await test('feed failure offers a focusable retry', async ({ page }) => {
  await page.waitForTimeout(1100);
  assert.equal(await page.getByText('重试', { exact: true }).count(), 1);
  await page.keyboard.press('ArrowRight');
  assert.ok(await page.getByText('重试', { exact: true }).evaluate(el => el.classList.contains('focused')));
}, { feedError: true });

await test('retry recovers a failed feed', async ({ page, options }) => {
  await page.getByText('重试', { exact: true }).waitFor();
  options.feedError = false;
  await page.getByText('重试', { exact: true }).click();
  await ready(page);
  assert.equal(await page.locator('.video-card').count(), 30);
  await page.waitForFunction(() => !!document.querySelector('.video-card.focused'), undefined, { timeout: 2000 });
  assert.match(await focused(page) || '', /^content-/);
}, { feedError: true });
for (const delay of ['immediate', 0, 300]) await test(`remote retry restores first card (${delay === 'immediate' ? delay : delay + 'ms'} response)`, async ({ page, options }) => {
  await page.getByText('重试', { exact: true }).waitFor();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.tv-action.focused'));
  options.feedError = false; options.feedDelay = Number(delay) || 0;
  if (delay === 'immediate') await page.evaluate(item => { window.__instantFeed = { code: 0, data: { item } }; }, items('立即重试'));
  await page.keyboard.press('Enter');
  await ready(page);
  await page.waitForFunction(() => document.querySelector('.video-card.focused')?.dataset.focusId === 'content-0-0', undefined, { timeout: 2000 });
  assert.equal(await page.evaluate(() => window.__focusState().current), 'content-0-0');
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(page), 'content-1-0');
  assert.equal(await page.locator('[data-focus-id].focused').count(), 1);
}, { feedError: true, immediateFeed: delay === 'immediate' });

await test('retry does not steal focus after the user returns to sidebar', async ({ page, options }) => {
  await page.getByText('重试', { exact: true }).waitFor();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.tv-action.focused'));
  options.feedError = false; options.feedDelay = 500;
  await page.keyboard.press('Enter');
  await page.locator('.grid-skeleton').waitFor();
  await page.keyboard.press('ArrowLeft');
  await ready(page);
  assert.match(await focused(page), /^sidebar-/);
}, { feedError: true });

await test('immediate short-feed retry remains navigable with resume shelf and prefetch', async ({ page, options }) => {
  await page.getByText('重试', { exact: true }).waitFor();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.tv-action.focused'));
  options.feedError = false;
  await page.evaluate(item => { window.__instantFeed = { code: 0, data: { item } }; }, items('立即重试', 6));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.video-card.focused'));
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.querySelector('.video-card.focused')?.dataset.focusId === 'content-1-0');
  assert.equal(await page.locator('[data-focus-id].focused').count(), 1);
  await page.screenshot({path:`${output}/retry-navigable.png`});
}, { feedError: true, immediateFeed: true, auth: true, resume: true, cols: 4, prefetch: true });

await test('failed retry remains reachable and a later retry recovers', async ({ page, options }) => {
  await page.getByText('重试', { exact: true }).waitFor();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.tv-action.focused'));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.tv-action.focused'));
  options.feedError = false;
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.video-card.focused'));
}, { feedError: true, feedDelay: 100 });

await test('rapid sidebar traversal commits only the settled section', async ({ page, calls }) => {
  await ready(page); await page.waitForTimeout(400);
  await page.keyboard.press('Backspace');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(350);
  assert.equal(calls.popular, 0);
  assert.equal(await focused(page), 'sidebar-4-0');
  assert.equal(await page.locator('.login-page').count(), 0);
});
await test('switching sections restores the cached feed and scroll', async ({ page, calls }) => {
  await ready(page); await page.waitForTimeout(400);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  const previous = await focused(page);
  const scroll = await page.locator('.video-grid').evaluate(el => el.style.transform);
  await page.keyboard.press('Backspace'); await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(350);
  await page.keyboard.press('ArrowUp'); await page.waitForTimeout(350);
  assert.equal(calls.feed, 1);
  assert.equal(await page.locator('.video-grid').evaluate(el => el.style.transform), scroll);
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(100);
  assert.equal(await focused(page), previous);
});
await test('slow content never steals focus after navigating away', async ({ page }) => {
  await page.waitForTimeout(250);
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(400);
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(1600);
  assert.ok((await page.locator('.video-card').first().innerText()).includes('热门'));
  assert.equal(await focused(page), 'content-0-0');
}, { feedDelay: 1600 });
await test('sort focus searches immediately and ignores a late previous order', async ({ page }) => {
  const orders = [];
  await page.route('**/search/type?**', async route => {
    const order = new URL(route.request().url()).searchParams.get('order');
    orders.push(order);
    if (order === 'click') await new Promise(resolve => setTimeout(resolve, 650));
    await route.fulfill({ json: { code: 0, data: { result: items(order || '综合', 12) } } });
  });
  await ready(page); await page.locator('.sidebar-item').filter({ hasText: '搜索' }).click();
  await page.locator('.search-input').fill('电影'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.search-results-grid .focused'));
  for (const key of ['ArrowUp', 'ArrowRight', 'ArrowRight']) await page.keyboard.press(key);
  await page.waitForFunction(() => document.querySelector('.video-card-title')?.textContent.startsWith('pubdate'));
  await page.waitForTimeout(750);
  assert.deepEqual(orders, ['', 'click', 'pubdate']);
  assert.ok((await page.locator('.video-card-title').first().innerText()).startsWith('pubdate'));
  assert.equal(await focused(page), 'content-2-2');
});

await test('search type filter switches between video bangumi and ft without losing focus or sorting state', async ({ page }) => {
  const requests = [];
  await page.route('**/search/type?**', async route => {
    const u = new URL(route.request().url());
    const type = u.searchParams.get('search_type') || 'video';
    const pn = Number(u.searchParams.get('page') || 1);
    requests.push({ type, pn });
    if (type === 'media_bangumi' && pn === 1) await new Promise(resolve => setTimeout(resolve, 450));
    if (type === 'video') {
      return route.fulfill({ json: { code: 0, data: { numPages: 1, result: items('普通视频', 6) } } });
    }
    const base = pn === 1 ? 0 : 12;
    const count = pn === 1 ? 12 : 4;
    const prefix = type === 'media_bangumi' ? '番剧条目' : '影视条目';
    const pgcItems = Array.from({ length: count }, (_, idx) => {
      const i = base + idx;
      return {
        media_id: 9000 + i, season_id: 30000 + i,
        title: `<em class="keyword">${prefix}</em> 第${i + 1}部`,
        cover: `https://i0.hdslb.com/bfs/bangumi/pgc-${i}.jpg`,
        season_type_name: type === 'media_bangumi' ? '番剧' : '电影',
        areas: '日本', pubtime: 1700000000,
        index_show: type === 'media_bangumi' ? `全${12 + i}话` : '',
        url: `https://www.bilibili.com/bangumi/play/ss${30000 + i}`,
        eps: [{ id: 500000 + i, title: '1' }],
      };
    });
    return route.fulfill({ json: { code: 0, data: { numPages: type === 'media_bangumi' ? 2 : 1, result: pgcItems } } });
  });
  await page.route('**/pgc/view/web/season?**', route => {
    const sp = new URL(route.request().url()).searchParams;
    const ep = sp.get('ep_id'), ss = sp.get('season_id');
    requests.push({ pgcSeason: ss || ep });
    return route.fulfill({ json: { code: 0, result: { season_id: Number(ss || 30000), season_title: '番剧详情', episodes: [{ id: 500000, cid: 600000, title: '1', cover: 'https://i0.hdslb.com/bfs/bangumi/pgc-0.jpg' }] } } });
  });
  await page.route('**/pgc/player/web/v2/playurl?**', route => {
    requests.push({ pgcPlay: new URL(route.request().url()).searchParams.get('ep_id') });
    return route.fulfill({ json: { code: -10403, result: {} } });
  });
  await ready(page); await page.locator('.sidebar-item').filter({ hasText: '搜索' }).click();
  await page.locator('.search-input').fill('柯南'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.search-results-grid .focused'));
  assert.equal(await page.locator('.search-sorts').count(), 1);
  await page.keyboard.press('ArrowUp');
  assert.equal(await focused(page), 'content-2-0');
  await page.keyboard.press('ArrowUp');
  assert.equal(await focused(page), 'content-1-0');
  // Rapidly move across 番剧 -> 影视: delayed 番剧 response must not overwrite 影视
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.video-card-title')?.textContent.startsWith('影视条目'));
  assert.equal(await page.locator('.search-sorts').count(), 0);
  await page.waitForTimeout(550);
  assert.ok((await page.locator('.video-card-title').first().innerText()).startsWith('影视条目'));
  // Switch back to 番剧 and verify card badge, duration, pagination & ArrowDown/ArrowUp
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => document.querySelector('.video-card-title')?.textContent.startsWith('番剧条目'));
  assert.equal(await page.locator('.video-card-live').first().innerText(), '番剧');
  assert.equal(await page.locator('.video-card-duration').first().innerText(), '全12话');
  await page.screenshot({ path: `${output}/search-bangumi.png` });
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(page), 'content-2-1');
  await page.keyboard.press('ArrowUp');
  assert.equal(await focused(page), 'content-1-1');
  // Scroll down to trigger page-2 loadMore and assert no season_id dedup collision
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.querySelectorAll('.search-results-grid .video-card').length === 16);
  assert.equal(await focused(page), 'content-5-1');
  // Open first bangumi card (row 2 col 0) -> triggers PGC playback API
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
  assert.equal(await focused(page), 'content-2-1');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await focused(page), 'content-2-0');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.player-error');
  assert.ok(requests.some(r => r.pgcPlay === '500000' && requests.some(s => s.pgcSeason === '500000')), JSON.stringify(requests));
});

async function enterSearch(page, keyword = '分类测试') {
  await ready(page);
  await page.locator('.sidebar-item').filter({ hasText: '搜索' }).click();
  await page.locator('.search-input').fill(keyword);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.search-results-grid .focused');
}

await test('search return restores sorting, loaded pages, scroll and focus after sidebar preview', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const requests = [];
  let append;
  const holdPageTwo = new Promise(resolve => { append = resolve; });
  await page.route('**/search/type?**', async route => {
    const params = new URL(route.request().url()).searchParams;
    const pn = Number(params.get('page'));
    const prefix = (params.get('order') || 'default') + pn;
    requests.push(prefix);
    if (pn === 2) await holdPageTwo;
    return route.fulfill({ json: { code: 0, data: { numPages: 3, result: items(prefix, 20) } } });
  });
  await enterSearch(page, '柯南');
  await page.locator('.search-sort').nth(1).click();
  await page.getByText(/^click1/).first().waitFor();
  // The last row of page one stays near the bottom after page two arrives.
  // Re-entering must not suddenly center this already visible result.
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
  append();
  await page.getByText(/^click2/).first().waitFor();
  const top = () => page.locator('.search-container').evaluate(el => el.scrollTop);
  const position = await top(), card = await focused(page);
  assert.ok(position > 0);
  assert.equal(card, 'content-7-1');
  const box = await page.locator('.search-results-grid .focused').boundingBox();
  assert.ok(box.y > 540 && box.y + box.height <= 1080, JSON.stringify(box));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('.video-grid-viewport').waitFor();
  assert.equal(await page.locator('.search-container').count(), 0);
  await page.keyboard.press('ArrowUp');
  await page.locator('.search-input').waitFor();
  assert.equal(await focused(page), 'sidebar-0-0');
  assert.equal(await page.locator('.search-input').inputValue(), '柯南');
  assert.equal(await page.locator('.search-sort[aria-pressed=true]').innerText(), '最多播放');
  assert.equal(await page.locator('.search-results-grid .video-card').count(), 40);
  assert.equal(await top(), position);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.search-results-grid .focused');
  assert.equal(await focused(page), card);
  assert.equal(await top(), position);
  assert.deepEqual(requests, ['default1', 'click1', 'click2']);
  // A clipped saved card still needs to be brought back into view.
  await page.locator('.search-container').evaluate(el => { el.scrollTop -= 200; });
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowRight');
  await page.waitForSelector('.search-results-grid .focused');
  const restored = await page.locator('.search-results-grid .focused').boundingBox();
  assert.ok(restored.y + restored.height <= 1080, JSON.stringify(restored));
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
  await page.getByText(/^click3/).first().waitFor();
  assert.equal(await page.locator('.search-results-grid .video-card').count(), 60);
  assert.deepEqual(requests, ['default1', 'click1', 'click2', 'click3']);
}, { cols: 4 });

await test('search return accepts a late response without focusing the other page', async ({ page }) => {
  await ready(page);
  await page.locator('.sidebar-item').first().click();
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route('**/search/type?**', async route => {
    await held;
    await route.fulfill({ json: { code: 0, data: { result: items('暂离', 12) } } });
  });
  const pending = page.waitForRequest('**/search/type?**');
  await page.locator('.search-input').fill('暂离');
  await page.keyboard.press('Enter');
  const request = await pending;
  await page.locator('.sidebar-item').nth(1).click();
  await page.waitForSelector('.video-grid-viewport .video-card.focused');
  const finished = page.waitForEvent('requestfinished', r => r === request);
  release();
  await finished;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await focused(page), 'content-0-0');
  assert.equal(await page.locator('.search-input').count(), 0);
  await page.locator('.sidebar-item').first().click();
  await page.locator('.search-input').waitFor();
  assert.equal(await page.locator('.search-input').inputValue(), '暂离');
  assert.equal(await page.locator('.search-results-grid .video-card').count(), 12);
});

await test('search return clears session results on logout', async ({ page }) => {
  await page.route('**/cookies/clear', route => route.fulfill({ json: { ok: true } }));
  await enterSearch(page);
  await page.locator('.sidebar-item').filter({ hasText: '设置' }).click();
  await page.getByText('退出登录', { exact: true }).click();
  await page.getByText('已退出登录', { exact: true }).waitFor();
  await page.locator('.sidebar-item').first().click();
  await page.locator('.search-input').waitFor();
  assert.equal(await page.locator('.search-input').inputValue(), '');
  assert.equal(await page.locator('.search-results-grid').count(), 0);
}, { auth: true });

await test('search return keeps the same card when column count changes', async ({ page }) => {
  await enterSearch(page);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  assert.equal(await focused(page), 'content-4-2'); // Sixth card in three columns.
  await page.locator('.sidebar-item').filter({ hasText: '设置' }).click();
  await page.getByText('每行视频', { exact: true }).click();
  await page.getByText('4 个', { exact: true }).click();
  await page.locator('.sidebar-item').first().click();
  await page.locator('.search-input').waitFor();
  assert.equal(await page.locator('.search-input').inputValue(), '分类测试');
  await page.waitForSelector('.search-results-grid.cols-4 .focused');
  assert.equal(await focused(page), 'content-4-1');
});

await test('search category restriction stays on the chosen tab and retries only on OK', async ({ page }) => {
  const queries = [];
  await page.route('**/search/type?**', route => {
    const params = new URL(route.request().url()).searchParams;
    const type = params.get('search_type');
    queries.push({ type, keyword: params.get('keyword'), videoFilters: ['tids', 'order', 'duration'].some(k => params.has(k)) });
    return route.fulfill({ json: type === 'video' ? { code: 0, data: { result: items('视频', 4) } }
      : queries.length === 2 ? { code: -412 } : { code: 0, data: { result: [{ ep_id: 101, title: '恢复的节目' }] } } });
  });
  await enterSearch(page);
  await page.locator('.search-type').filter({ hasText: '影视' }).click();
  await page.getByText('当前搜索请求受限，请稍后重试').waitFor();
  assert.equal(queries.length, 2);
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(page), 'content-2-0');
  await page.keyboard.press('ArrowUp');
  assert.equal(await focused(page), 'content-1-2');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.getByText('恢复的节目').waitFor();
  assert.deepEqual(queries, ['video','media_ft','media_ft'].map(type => ({ type, keyword: '分类测试', videoFilters: type === 'video' })));
  assert.equal(await page.locator('.search-type[aria-pressed=true]').innerText(), '影视');
});

await test('search creator previews survive rejected uploads and Back restores the same creator', async ({ page }) => {
  let uploads = 0;
  await page.route('**/search/type?**', route => {
    const type = new URL(route.request().url()).searchParams.get('search_type');
    const result = type === 'video' ? items('视频', 4) : [1, 2, 3, 4].map(mid => ({
      mid, uname: '<em>创作者</em>' + mid, fans: mid * 100, videos: mid + 1,
      res: [{ bvid: 'BVpreview' + mid, title: '预览投稿' + mid, duration: 60 }],
    }));
    return route.fulfill({ json: { code: 0, data: { result } } });
  });
  await page.route('**/space/wbi/arc/search?**', route => {
    assert.equal(new URL(route.request().url()).searchParams.get('mid'), '2');
    return route.fulfill({ json: ++uploads === 1 ? { code: -352 } : { code: 0, data: {
      page: { count: 2 }, list: { vlist: [{ bvid: 'BVpreview2', title: '重复' }, { bvid: 'BVupload', title: '更多投稿', length: '4:03' }] },
    } } });
  });
  await enterSearch(page);
  await page.locator('.search-type').filter({ hasText: 'UP 主' }).click();
  await page.getByText('创作者2', { exact: true }).waitFor();
  await page.locator('.search-creator').nth(1).click();
  await page.getByText('预览投稿2').waitFor();
  assert.equal(uploads, 0);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.getByText('暂时只能显示部分投稿').waitFor();
  assert.equal(await page.locator('.creator-videos .video-card').count(), 1);
  await page.keyboard.press('Enter');
  await page.getByText('更多投稿').waitFor();
  assert.equal(await page.locator('.creator-videos .video-card').count(), 2);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowDown');
  await page.locator('.video-grid-viewport').waitFor();
  await page.keyboard.press('ArrowUp');
  await page.locator('.search-container').waitFor();
  assert.equal(await focused(page), 'sidebar-0-0');
  assert.equal(await page.locator('.creator-videos .video-card').count(), 2);
  await page.keyboard.press('ArrowRight');
  await page.locator('.creator-videos .video-card.focused').waitFor();
  assert.equal(await focused(page), 'content-1-0');
  assert.equal(uploads, 2);
  await page.keyboard.press('Escape');
  await page.locator('.search-creator.focused').waitFor();
  assert.equal(await focused(page), 'content-2-1');
  assert.equal(await page.locator('.search-creator.focused .video-card-title').innerText(), '创作者2');
  await page.keyboard.press('ArrowUp');
  assert.equal(await focused(page), 'content-1-4');
  await page.keyboard.press('Escape');
  assert.ok((await focused(page)).startsWith('sidebar-'));
});

await test('search live rooms open the live player, preserve video sort and skip empty categories', async ({ page }) => {
  const orders = [];
  await page.route('**/search/type?**', route => {
    const p = new URL(route.request().url()).searchParams;
    const type = p.get('search_type');
    if (type === 'video') orders.push(p.get('order'));
    const result = type === 'live_room' ? [{ roomid: 4567, title: '<em>音乐</em>现场', uname: '主播', online: 19 }]
      : type === 'video' ? items('视频', 4) : [];
    return route.fulfill({ json: { code: 0, data: { result } } });
  });
  await enterSearch(page);
  await page.locator('.search-sort').nth(2).click();
  await page.locator('.search-type').nth(1).click();
  await page.getByText('未找到相关番剧').waitFor();
  assert.equal(await page.locator('.search-sorts').count(), 0);
  await page.locator('.search-type').nth(0).click();
  await page.locator('.search-sort[aria-pressed=true]').filter({ hasText: '最新发布' }).waitFor();
  assert.deepEqual(orders, ['', 'pubdate', 'pubdate']);
  await page.locator('.search-type').nth(3).click();
  await page.getByText('音乐现场').waitFor();
  const live = page.waitForRequest(r => new URL(r.url()).searchParams.get('room_id') === '4567');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await live;
  await page.locator('.player-page').waitFor();
});

for (const [language,cols,scale] of [['zh',3,1],['es',2,1.4],['en',4,1.4]]) {
  await test('search first row keeps heading and categories visible ' + language, async ({ page }) => {
    await ready(page);
    await page.locator('.sidebar-item').first().click();
    await page.locator('.search-input').fill('电影');
    await page.keyboard.press('Enter');
    await page.locator('.search-results-grid .video-card.focused').waitFor();
    await page.waitForFunction(() => !document.querySelector('.search-results-grid .focused').getAnimations?.().length);
    await page.waitForTimeout(500); // wait for smooth scrollIntoView to settle
    const layout = await page.evaluate(() => {
      const root = document.querySelector('.search-container').getBoundingClientRect();
      const tabs = [...document.querySelectorAll('.search-type')].map(e => e.getBoundingClientRect());
      return {
        heading: document.querySelector('.search-container h1').getBoundingClientRect().top - root.top,
        bottom: document.querySelector('.search-results-grid .focused').getBoundingClientRect().bottom - root.bottom,
        overflow: tabs.some(r => r.right > root.right || r.left < root.left),
      };
    });
    await page.screenshot({ path: output + '/search-video-' + language + '.png' });
    assert.ok(layout.heading >= 0 && layout.bottom <= 0 && !layout.overflow, JSON.stringify(layout));
  }, { language, cols, scale });
}

await test('latest search wins even if an older response arrives last', async ({ page }) => {
  await ready(page); await page.locator('.sidebar-item').filter({ hasText: '搜索' }).click();
  const input = page.locator('.search-input');
  await input.fill('旧搜索'); await input.press('Enter');
  await page.waitForTimeout(100);
  await input.fill('新搜索'); await input.press('Enter');
  await ready(page); await page.waitForTimeout(1400);
  assert.ok((await page.locator('.video-card-title').first().innerText()).startsWith('新搜索'));
});
await test('search network failures have their own retry state', async ({ page }) => {
  await ready(page); await page.locator('.sidebar-item').filter({ hasText: '搜索' }).click();
  await page.locator('.search-input').fill('网络失败'); await page.keyboard.press('Enter');
  await page.getByText('搜索暂时不可用', { exact: true }).waitFor();
  assert.equal(await focused(page), 'content-3-0');
  assert.equal(await page.getByText('未找到相关视频').count(), 0);
});
const loginTrace = page => page.evaluate(async () => {
  const entry = performance.getEntriesByType('resource').find(e => new URL(e.name).pathname === '/src/utils/loginTrace.js');
  return (await import(entry.name)).getLoginTrace();
});

async function enterLogin(page, poll, url = n => 'https://example.invalid/test-qr-' + n) {
  const requests = { generated: 0, keys: [] };
  await page.route('**/qrcode/generate**', route => {
    const n = ++requests.generated;
    return route.fulfill({ json: { code: 0, data: { url: url(n), qrcode_key: 'test-' + n } } });
  });
  await page.route('**/qrcode/poll**', route => {
    requests.keys.push(new URL(route.request().url()).searchParams.get('qrcode_key'));
    return poll(route, requests.keys.length);
  });
  await ready(page);
  await page.locator('.sidebar-item').filter({ hasText: '关注' }).click();
  return requests;
}
const retryLogin = page => page.locator('.login-page button.focused').filter({ hasText: '重试' });
const confirmedQr = route => route.fulfill({
  headers: { 'Access-Control-Expose-Headers': 'X-Set-Cookie', 'X-Set-Cookie': JSON.stringify({ SESSDATA: 'qr-fixture', DedeUserID: '3' }) },
  json: { code: 0, data: { code: 0, refresh_token: 'fixture' } },
});

for (const mode of ['outer-error', 'missing-after-scan', 'unknown']) {
  await test('QR poll failure offers a remote retry: ' + mode, async ({ page }) => {
    const requests = await enterLogin(page, (route, n) => {
      const json = mode === 'outer-error' ? { code: -1, data: { code: 0 } }
        : mode === 'unknown' ? { code: 0, data: { code: 9999 } }
        : { code: 0, data: n === 1 ? { code: 86090 } : {} };
      return route.fulfill({ json });
    });
    await page.locator('.login-page canvas').waitFor();
    if (mode === 'missing-after-scan') await page.locator('.login-tip').filter({ hasText: '已扫描' }).waitFor();
    await retryLogin(page).waitFor({ timeout: 9000 });
    assert.equal(requests.keys.length, mode === 'missing-after-scan' ? 3 : 2);
    const trace = await loginTrace(page);
    assert.equal(trace.stage, mode === 'missing-after-scan' ? 'scanned' : 'poll');
    assert.match(await page.locator('.login-tip').innerText(), mode === 'missing-after-scan' ? /已扫码/ : /扫码状态/);
    assert.equal(trace.reason, mode === 'missing-after-scan' ? 'invalid_response' : 'api_error');
    assert.equal(trace.code, mode === 'missing-after-scan' ? undefined : mode === 'unknown' ? 9999 : -1);
    assert.ok(trace.ms > 0);
    await page.keyboard.press('Enter');
    await page.locator('.login-page canvas').waitFor();
    assert.equal(requests.generated, 2);
    assert.equal(await loginTrace(page), null);
  });
}

await test('login render failure never starts a poll', async ({ page }) => {
  const requests = await enterLogin(page, route => route.abort(), () => 'https://example.invalid/' + 'x'.repeat(4000));
  await retryLogin(page).waitFor();
  assert.equal((await loginTrace(page)).stage, 'render');
  assert.match(await page.locator('.login-tip').innerText(), /显示二维码/);
  await page.waitForTimeout(2200);
  assert.deepEqual(requests.keys, []);
});

await test('login expiry replaces old QR and only a confirmed account can finish sign-in', async ({ page }) => {
  const requests = await enterLogin(page, (route, n) => {
    const code = [86090, 86038, 86101, 86090, 0][n - 1];
    return code === 0 ? confirmedQr(route) : route.fulfill({ json: { code: 0, data: { code } } });
  });
  const qr = page.locator('.login-page canvas');
  await page.locator('.login-tip').filter({ hasText: '已过期' }).waitFor();
  const expiry = await loginTrace(page);
  assert.deepEqual(expiry, { stage: 'scanned', reason: 'expired', code: 86038, ms: expiry?.ms });
  assert.ok(expiry.ms > 0);
  await qr.waitFor();
  assert.equal(decodeQr(PNG.sync.read(await qr.screenshot()))?.data, 'https://example.invalid/test-qr-2');
  await page.locator('.login-tip').filter({ hasText: '已扫描' }).waitFor();
  await page.route('**/nav', route => route.fulfill({ json: { code: 0, data: { isLogin: true, mid: 3, uname: 'Test member' } } }));
  await page.locator('.sidebar-user-label').filter({ hasText: 'Test member' }).waitFor({ state: 'attached' });
  assert.equal(await page.locator('.login-page').count(), 0);
  assert.deepEqual(requests.keys, ['test-1', 'test-1', 'test-2', 'test-2', 'test-2']);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.bili_auth).refresh_token), 'fixture');
  assert.equal(await loginTrace(page), null);
});

for (const mode of ['guest', 'network']) {
  await test('login rechecks a confirmed session once without another scan: ' + mode, async ({ page }) => {
    const requests = await enterLogin(page, confirmedQr);
    let navs = 0;
    await page.route('**/nav', async route => {
      // HomePage fetches the followed creators after the dialog closes.
      if (!await page.locator('.login-page').count()) return route.fallback();
      if (++navs === 1) return mode === 'network' ? route.abort() : route.fulfill({ json: { code: -101 } });
      return route.fulfill({ json: { code: 0, data: { isLogin: true, mid: 3, uname: 'Verified member' } } });
    });
    await page.locator('.login-tip').filter({ hasText: '正在确认' }).waitFor();
    await page.locator('.sidebar-user-label').filter({ hasText: 'Verified member' }).waitFor({ state: 'attached' });
    assert.equal(navs, 2);
    assert.deepEqual(requests, { generated: 1, keys: ['test-1'] });
    assert.equal(await loginTrace(page), null);
  });
}

await test('login confirmation still reporting guest offers retry without a success toast', async ({ page }) => {
  await enterLogin(page, confirmedQr);
  let navs = 0;
  await page.route('**/nav', route => { navs++; return route.fulfill({ json: { code: 0, data: { isLogin: false } } }); });
  await retryLogin(page).waitFor();
  assert.equal(navs, 2);
  assert.equal((await loginTrace(page)).stage, 'confirm');
  assert.match(await page.locator('.login-tip').innerText(), /电视未能确认登录/);
  assert.equal(await page.locator('.toast,.sidebar-user-label').count(), 0);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.bili_auth || '{}').refresh_token), undefined);
});

for (const mode of ['cancel', 'changed', 'wrong-profile', 'no-cookie', 'old-cookie']) {
  await test('login stops confirmation when the session is not valid: ' + mode, async ({ page }) => {
    const noSession = mode === 'no-cookie' || mode === 'old-cookie';
    if (mode === 'old-cookie') {
      await ready(page);
      await page.evaluate(() => localStorage.setItem('bili_auth', JSON.stringify({ SESSDATA: 'previous', DedeUserID: '4' })));
    }
    await enterLogin(page, noSession
      ? route => route.fulfill({ json: { code: 0, data: { code: 0, refresh_token: 'fixture' } } })
      : confirmedQr);
    let navs = 0;
    await page.route('**/nav', route => {
      navs++;
      return route.fulfill({ json: mode === 'wrong-profile'
        ? { code: 0, data: { isLogin: true, mid: 99, uname: 'Other account' } } : { code: -101 } });
    });
    if (mode === 'cancel' || mode === 'changed') {
      await page.waitForResponse('**/nav');
      if (mode === 'cancel') {
        await page.keyboard.press('Escape');
        await page.locator('.login-page').waitFor({ state: 'detached' });
        await page.waitForTimeout(1500);
      } else {
        await page.evaluate(() => localStorage.setItem('bili_auth', JSON.stringify({ SESSDATA: 'different', DedeUserID: '3' })));
      }
    }
    if (mode !== 'cancel') await retryLogin(page).waitFor();
    assert.equal(navs, noSession ? 0 : 1);
    const trace = await loginTrace(page);
    if (mode === 'cancel') assert.equal(trace, null);
    else assert.equal(trace.reason, noSession ? 'missing_session' : 'session_changed');
    assert.equal(await page.locator('.toast,.sidebar-user-label').count(), 0);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.bili_auth || '{}').refresh_token), undefined);
  });
}

await test('login Back ignores a late poll response and stops subsequent polls', async ({ page }) => {
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  const requests = await enterLogin(page, async route => {
    await blocked;
    await confirmedQr(route);
  });
  await page.waitForRequest('**/qrcode/poll**');
  await page.keyboard.press('Escape');
  await page.locator('.login-page').waitFor({ state: 'detached' });
  const done = page.waitForResponse('**/qrcode/poll**');
  release();
  await done;
  await page.waitForTimeout(2200);
  assert.deepEqual(requests.keys, ['test-1']);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.bili_auth || '{}').SESSDATA), undefined);
  assert.equal(await loginTrace(page), null);
});

await test('login isolates navigation and provides retry / cancel', async ({ page, calls }) => {
  await ready(page); await page.locator('.sidebar-item').filter({ hasText: '关注' }).click();
  await page.locator('.login-page').waitFor(); await page.getByText('无法获取二维码，请重试', { exact: true }).waitFor();
  const before = await focused(page), requests = calls.feed;
  await page.keyboard.press('ArrowDown'); await page.mouse.wheel(0, 200); await page.waitForTimeout(200);
  assert.equal(await focused(page), before);
  assert.equal(calls.feed, requests);
  await page.keyboard.press('Backspace');
  assert.equal(await page.locator('.login-page').count(), 0);
});
await test('favorites empty response resolves loading', async ({ page }) => {
  await ready(page); await page.locator('.sidebar-item').filter({ hasText: '收藏' }).click();
  await page.getByText('暂无收藏夹', { exact: true }).waitFor();
  assert.equal(await page.locator('.loading-spinner, .grid-skeleton').count(), 0);
}, { auth: true, emptyFolders: true });
await test('favorites failures can be retried', async ({ page }) => {
  await ready(page); await page.locator('.sidebar-item').filter({ hasText: '收藏' }).click();
  await page.getByText('重试', { exact: true }).waitFor();
}, { auth: true, folderError: true });
await test('favorites return to the selected folder and fit the viewport', async ({ page }) => {
  await ready(page); await page.locator('.sidebar-item').filter({ hasText: '收藏' }).click();
  await page.locator('.folder-selector .fav-chip').nth(1).click(); await ready(page); await page.waitForTimeout(300);
  await page.keyboard.press('ArrowLeft'); // first col -> sidebar; enter resumes
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150);
  if ((await focused(page))?.startsWith('content-1-')) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  assert.equal(await focused(page), 'content-1-1');
  await page.keyboard.press('ArrowDown');
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  const bounds = await page.locator('.video-card.focused').boundingBox();
  assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= 1080, JSON.stringify(bounds));
}, { auth: true, cols: 4, scale: 1.25 });
await test('late favorite-folder responses never replace the current folder', async ({ page }) => {
  await ready(page); await page.locator('.sidebar-item').filter({ hasText: '收藏' }).click();
  await page.locator('.folder-selector .fav-chip').nth(1).click();
  await ready(page); await page.waitForTimeout(1300);
  const titles = await page.locator('.video-card-title').allTextContents();
  assert.ok(titles.length && titles.every(title => title.startsWith('收藏2')));
}, { auth: true, slowFolder: 1, prefetch: true });
await test('favorites last row accounts for the folder header height', async ({ page }) => {
  await ready(page); await page.locator('.sidebar-item').filter({ hasText: '收藏' }).click();
  await ready(page); await page.waitForTimeout(350);
  for (let i = 0; i < 14; i++) await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(350);
  const bounds = await page.locator('.video-card.focused').boundingBox();
  assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= 1080, JSON.stringify(bounds));
}, { auth: true, cols: 4, scale: 1.25 });
await test('subscriptions show folders and collections, paginate and keep remote focus', async ({ page, calls }) => {
  await ready(page); await page.locator('.sidebar-item').filter({ hasText: '收藏' }).click();
  await page.getByRole('tab', { name: '订阅', exact: true }).click();
  await page.locator('.folder-selector .fav-chip').nth(0).waitFor();
  await page.keyboard.press('ArrowDown');
  await ready(page); await page.waitForTimeout(300);
  assert.ok((await page.locator('.video-card-title').allTextContents()).every(t => t.startsWith('合集')));
  await page.keyboard.press('Enter'); await page.keyboard.press('ArrowUp');
  assert.equal(await focused(page), 'content-1-1');
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
  await page.getByText('下一页订阅', { exact: false }).waitFor();
  await page.waitForTimeout(300);
  assert.equal(await focused(page), 'content-1-2');
  await page.keyboard.press('ArrowUp');
  assert.equal(await focused(page), 'content-0-1');
  await page.getByRole('tab', { name: '我的收藏' }).click();
  await page.locator('.folder-selector .fav-chip').first().waitFor();
  assert.equal(await page.getByText('下一页订阅', { exact: false }).count(), 0);
  await page.screenshot({ path: `${output}/library.png` });
}, { auth: true });
await test('empty subscriptions stop loading and keep tabs reachable', async ({ page }) => {
  await ready(page); await page.locator('.sidebar-item').filter({ hasText: '收藏' }).click();
  await page.getByRole('tab', { name: '订阅', exact: true }).click();
  await page.getByText('暂无订阅，可先在 B 站订阅收藏夹或合集').waitFor();
  assert.equal(await page.locator('.grid-skeleton').count(), 0);
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Enter');
  await page.locator('.folder-selector .fav-chip').first().waitFor();
}, { auth: true, emptySubscriptions: true });
await test('subscription request failure exposes retry and preserves the mode', async ({ page }) => {
  await ready(page); await page.locator('.sidebar-item').filter({ hasText: '收藏' }).click();
  await page.getByRole('tab', { name: '订阅', exact: true }).click();
  await page.getByText('重试', { exact: true }).waitFor();
  await page.getByText('重试', { exact: true }).click();
  await page.getByText('重试', { exact: true }).waitFor();
  assert.equal(await page.getByRole('tab', { name: '订阅', exact: true }).getAttribute('aria-selected'), 'true');
}, { auth: true, subscriptionError: true });
await test('loading player can be cancelled without moving background focus', async ({ page }) => {
  await ready(page); await page.waitForTimeout(350);
  await page.route('**/player/PlayerPage.jsx', async route => { await new Promise(r => setTimeout(r, 1600)); await route.continue(); });
  const before = await focused(page);
  await page.keyboard.press('Enter');
  await page.locator('.player-placeholder').waitFor();
  await page.keyboard.press('ArrowRight');
  assert.equal(await focused(page), before);
  await page.keyboard.press('Backspace');
  assert.equal(await page.locator('.player-placeholder').count(), 0);
  assert.equal(await focused(page), before);
});
for (const language of ['zh', 'en', 'es']) {
  await test(`visual / deep scrolling / large text (${language})`, async ({ page }) => {
    await ready(page); await page.waitForTimeout(500);
    await page.screenshot({ path: `${output}/home-${language}.png` });
    for (let i = 0; i < 14; i++) await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(350);
    const bounds = await page.locator('.video-card.focused').boundingBox();
    const viewport = await page.locator('.video-grid').evaluate(el => {
      const rect = el.parentElement.getBoundingClientRect();
      return { y: rect.y, height: rect.height };
    });
    assert.ok(bounds && bounds.y >= viewport.y && bounds.y + bounds.height <= viewport.y + viewport.height, JSON.stringify({ bounds, viewport }));
    await page.screenshot({ path: `${output}/last-row-${language}.png` });
  }, { language, scale: 1.25, cols: language === 'en' ? 2 : language === 'es' ? 4 : 3 });
}

await test('design: drawer overlays without shifting content or losing the card', async ({ page }) => {
  await ready(page); await page.waitForTimeout(400);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  const origin = await page.locator('.video-card.focused').boundingBox();
  const id = await focused(page);
  assert.equal(await page.locator('.sidebar').getAttribute('data-expanded'), 'false');
  await page.keyboard.press('Backspace'); await page.waitForTimeout(220);
  assert.equal(await page.locator('.sidebar').getAttribute('data-expanded'), 'true');
  const still = await page.locator(`[data-focus-id="${id}"]`).boundingBox();
  assert.ok(Math.abs(still.x + still.width / 2 - origin.x - origin.width / 2) < 1);
  assert.ok(Math.abs(still.y + still.height / 2 - origin.y - origin.height / 2) < 1);
  await page.screenshot({ path: `${output}/design-drawer.png` });
  await page.keyboard.press('ArrowRight');
  assert.equal(await focused(page), id);
});
await test('design: reopening navigation keeps the bottom item visible', async ({ page }) => {
  await ready(page); await page.waitForTimeout(400); await page.keyboard.press('Backspace');
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(300); await page.keyboard.press('ArrowRight');
  await page.locator('.config-page').waitFor(); await page.waitForTimeout(300);
  await page.keyboard.press('Backspace'); await page.waitForTimeout(250);
  const geometry = await page.locator('.sidebar-item.focused').evaluate(el => {
    const rect = el.getBoundingClientRect(), vp = el.closest('nav').getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom, start: vp.top, end: vp.bottom };
  });
  assert.ok(geometry.top >= geometry.start && geometry.bottom <= geometry.end, JSON.stringify(geometry));
}, { language: 'en', scale: 1.25 });

// webOS declares a 1920x1080 logical canvas. A 2/3 device scale produces a
// 1280x720 screenshot of that canvas; it is not a desktop responsive viewport.
for (const outputScale of [1, 2 / 3]) for (const scale of [1, 1.12, 1.25]) for (const auth of [false, true]) {
  const label = `${Math.round(1080 * outputScale)}p-${scale}-${auth ? 'member' : 'guest'}`;
  await test(`design: sidebar help never covers focused Settings ${label}`, async ({ page }) => {
    await ready(page); await page.waitForTimeout(400);
    if (auth) await page.locator('.sidebar-user .membership-badge').waitFor({state:'attached'});
    const geometry = () => page.evaluate(() => {
      const box = selector => { const e=document.querySelector(selector),r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,height:r.height,width:r.width,display:getComputedStyle(e).display}; };
      const nav=document.querySelector('.sidebar-nav'),last=nav.querySelector('.sidebar-item:last-child');
      return {expanded:document.querySelector('.sidebar').dataset.expanded,focused:last.classList.contains('focused'),last:box('.sidebar-nav .sidebar-item:last-child'),nav:box('.sidebar-nav'),help:box('.sidebar-help'),footer:box('.sidebar-user'),avatar:box('.sidebar-user-avatar'),label:box('.sidebar-user-name, .sidebar-user-login')};
    });
    // Start from a real remote focus, then traverse to the final navigation item.
    await page.keyboard.press('Backspace');
    for (let i=0;i<20;i++) {
      if (await page.locator('.sidebar-item').last().evaluate(e=>e.classList.contains('focused'))) break;
      await page.keyboard.press('ArrowDown');
    }
    await page.waitForTimeout(350);
    const expanded=await geometry();
    await page.screenshot({path:`${output}/sidebar-${label}.png`});
    await writeFile(`${output}/sidebar-${label}.json`,JSON.stringify({baseline:!!sidebarBaselineCss,logicalViewport:{width:1920,height:1080},outputScale,scale,auth,expanded},null,2));
    assert.equal(expanded.expanded,'true');assert.ok(expanded.focused,'remote reaches Settings');
    assert.ok(expanded.last.top>=expanded.nav.top-1&&expanded.last.bottom<=expanded.nav.bottom+1,'Settings is inside the scrolled navigation viewport');
    assert.ok(expanded.last.bottom<=expanded.help.top+1,'hint does not cover the focused Settings row');
    assert.ok(expanded.help.bottom<=expanded.avatar.top+1,'hint stays above the account row');
    assert.ok(expanded.label.top<expanded.avatar.bottom&&expanded.avatar.top<expanded.label.bottom,'account name remains alongside the avatar');
    assert.ok(expanded.footer.bottom<=1080&&expanded.avatar.bottom<=expanded.footer.bottom,'account row stays on screen');
    // Moving into Settings collapses the rail; returning must preserve the
    // bottom focus, and the account avatar must not wrap onto a hidden row.
    await page.keyboard.press('ArrowRight');await page.locator('.config-page').waitFor();await page.waitForTimeout(250);
    const collapsed=await geometry();
    await writeFile(`${output}/sidebar-${label}.json`,JSON.stringify({baseline:!!sidebarBaselineCss,logicalViewport:{width:1920,height:1080},outputScale,scale,auth,expanded,collapsed},null,2));
    assert.equal(collapsed.expanded,'false');assert.equal(collapsed.help.display,'none');
    assert.ok(collapsed.avatar.top>=collapsed.footer.top&&collapsed.avatar.bottom<=collapsed.footer.bottom,'collapsed avatar remains inside footer');
    assert.ok(collapsed.footer.height<=90,'hidden account label must not make the collapsed footer grow');
    await page.keyboard.press('Backspace');await page.waitForTimeout(250);
    const reopened=await geometry();
    assert.ok(reopened.focused&&reopened.last.bottom<=reopened.help.top+1,'reopened Settings remains visible above hint');
    await writeFile(`${output}/sidebar-${label}.json`,JSON.stringify({baseline:!!sidebarBaselineCss,logicalViewport:{width:1920,height:1080},outputScale,scale,auth,expanded,collapsed,reopened},null,2));
  },{sidebarGeometry:true,outputScale,scale,auth,premium:auth,accountName:'合成测试账号的很长昵称用于验证侧栏布局'});
}
await test('design: resume shelf uses unfinished history and supports remote navigation', async ({ page }) => {
  await ready(page); await page.locator('.resume-card').first().waitFor(); await page.waitForTimeout(400);
  assert.equal(await page.locator('.resume-card').count(), 3);
  await page.keyboard.press('ArrowUp');
  assert.equal(await focused(page), 'content--1-0');
  await page.keyboard.press('ArrowRight');
  assert.equal(await focused(page), 'content--1-1');
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(page), 'content-0-1');
  await page.screenshot({ path: `${output}/design-home.png` });
}, { auth: true, resume: true, cols: 4 });
await test('design: resume focus follows the video after a history refresh', async ({page,calls}) => {
  await ready(page);
  await page.locator('.resume-card').first().waitFor();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowRight');
  assert.equal(await focused(page), 'content--1-1');
  const refresh = () => page.evaluate(async () => (await import('/src/utils/storage.js')).storage.notifyProgressChange());
  calls.reorderHistory = true;
  await refresh();
  await page.waitForFunction(() => document.querySelector('.resume-card')?.dataset.resumeAt === '200');
  await page.waitForTimeout(400);
  assert.equal(await focused(page), 'content--1-0');
  assert.equal(await page.locator('.resume-card.focused').getAttribute('data-resume-at'), '200');
  calls.withoutFirst = true;
  await refresh();
  await page.waitForFunction(() => document.querySelector('.resume-card')?.dataset.resumeAt === '125');
  assert.equal(await focused(page), 'content--1-0');
  calls.emptyHistory = true;
  await refresh();
  await page.waitForFunction(() => !document.querySelector('.resume-card'));
  assert.equal(await focused(page), 'content-0-0');
  await page.keyboard.press('ArrowRight');
  assert.equal(await focused(page), 'content-0-1');
}, { auth:true, resume:true });
await test('design: resume and a two-column large-text feed share a safe viewport', async ({ page }) => {
  await ready(page); await page.locator('.resume-card').first().waitFor(); await page.waitForTimeout(400);
  const checkCard = async () => {
    const card = await page.locator('.video-card.focused').boundingBox();
    const vp = await page.locator('.video-grid-viewport').boundingBox();
    assert.ok(card.y >= vp.y && card.y + card.height <= vp.y + vp.height, JSON.stringify({ card, vp }));
  };
  await checkCard(); await page.keyboard.press('ArrowUp'); await page.waitForTimeout(300);
  assert.equal(await focused(page), 'content--1-0');
  const scroll = await page.locator('.video-grid').evaluate(el => el.style.transform);
  await page.keyboard.press('Backspace'); await page.keyboard.press('ArrowRight');
  await page.waitForSelector('[data-focus-id="content--1-0"].focused');
  assert.equal(await focused(page), 'content--1-0');
  assert.equal(await page.locator('.video-grid').evaluate(el => el.style.transform), scroll);
  await page.keyboard.press('ArrowDown');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(350); await checkCard();
}, { auth: true, resume: true, cols: 2, scale: 1.25 });
await test('design: late history preserves a deep card position', async ({ page }) => {
  await ready(page); await page.waitForTimeout(350);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  const id = await focused(page), before = await page.locator('.video-card.focused').boundingBox();
  await page.locator('.resume-card').first().waitFor(); await page.waitForTimeout(350);
  assert.equal(await focused(page), id);
  const after = await page.locator('.video-card.focused').boundingBox();
  assert.ok(Math.abs(before.y - after.y) < 2, JSON.stringify({ before, after }));
}, { auth: true, resume: true, historyDelay: 1800 });
await test('design: history failure leaves discovery usable', async ({ page }) => {
  await ready(page); await page.waitForTimeout(450);
  assert.equal(await page.locator('.resume-card').count(), 0);
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(page), 'content-1-0');
}, { auth: true, historyError: true });
await test('design: search has connected trending and recent columns', async ({ page }) => {
  await ready(page); await page.locator('.sidebar-item').filter({ hasText: '搜索' }).click();
  await page.waitForTimeout(350);
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(page), 'content-1-0');
  await page.keyboard.press('ArrowRight');
  assert.equal(await focused(page), 'content-1-1');
  await page.screenshot({ path: `${output}/design-search.png` });
  await page.keyboard.press('Enter');
  await ready(page);
  assert.ok((await page.locator('.video-card-title').first().innerText()).includes('电影配乐'));
}, { searchHistory: true });
await test('late title height changes keep a deep focused card in place', async ({ page }) => {
  await ready(page); await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  const before = await page.locator('.video-card.focused').boundingBox();
  const beforeLayout = await page.locator('.video-card.focused').evaluate(el => ({ offset: el.offsetTop, gridHeight: el.parentElement.offsetHeight, transform: el.parentElement.style.transform }));
  // Model delayed translated titles becoming longer above the current row.
  // DOM text changes only; navigation still goes through real remote input.
  await page.locator('.video-card-title').evaluateAll(nodes => nodes.slice(0, 9).forEach(el => {
    el.textContent = '更长的翻译标题，需要两行展示，内容更新后当前阅读位置应当保持稳定。';
  }));
  await page.waitForTimeout(350);
  const after = await page.locator('.video-card.focused').boundingBox();
  const afterLayout = await page.locator('.video-card.focused').evaluate(el => ({ offset: el.offsetTop, gridHeight: el.parentElement.offsetHeight, transform: el.parentElement.style.transform }));
  assert.equal(afterLayout.offset, beforeLayout.offset, 'translated titles must retain their reserved tracks');
  assert.ok(Math.abs(before.y - after.y) < 2, JSON.stringify({ before, after, beforeLayout, afterLayout }));
});
await test('design: mixed title lengths keep card and resume metadata aligned', async ({ page }) => {
  await ready(page); await page.locator('.resume-card').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  const titles = ['短标题', '这是一条需要两行展示的长标题，长短不同也应该整齐对齐', '另一条短标题'];
  await page.locator('.video-card-title, .resume-title').evaluateAll((nodes, titles) => {
    nodes.forEach((el, i) => { el.textContent = titles[i % titles.length]; });
  }, titles);
  await page.keyboard.press('Backspace'); await page.waitForTimeout(300);
  for (const [card, title, meta] of [
    ['.video-card', '.video-card-title', '.video-card-meta'],
    ['.resume-card', '.resume-title', '.resume-position'],
  ]) {
    const positions = await page.locator(card).evaluateAll((nodes, { title, meta }) => nodes.map(el => {
      const origin = el.getBoundingClientRect();
      return { title: el.querySelector(title).getBoundingClientRect().top - origin.top,
        meta: el.querySelector(meta).getBoundingClientRect().top - origin.top, height: origin.height };
    }), { title, meta });
    for (const key of ['title', 'meta', 'height']) {
      assert.ok(Math.max(...positions.map(p => p[key])) - Math.min(...positions.map(p => p[key])) < 1, `${card} ${key}: ${JSON.stringify(positions)}`);
    }
  }
  await page.screenshot({ path: `${output}/aligned-cards.png` });
}, { auth: true, resume: true, cols: 4 });
await test('design: card metadata stays inside compact cards', async ({ page }) => {
  await ready(page); await page.waitForTimeout(400);
  const slots = await page.locator('.video-card-info').evaluateAll(nodes => nodes.map(el => ({
    height: el.offsetHeight, clipped: el.scrollHeight > el.clientHeight,
    stats: el.querySelector('.video-card-stats')?.getBoundingClientRect().bottom,
    bottom: el.getBoundingClientRect().bottom,
  })));
  assert.ok(slots.every(x => !x.clipped && x.stats <= x.bottom));
}, { scale: 1.25, cols: 4 });
for (const language of ['zh', 'en', 'es']) {
  await test(`design: settings remain readable with large text (${language})`, async ({ page }) => {
    await ready(page); await page.waitForTimeout(400); await page.keyboard.press('Backspace');
    // Sidebar wraps upward: recommend -> search -> config.
    await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(300); await page.keyboard.press('ArrowRight');
    await page.locator('.config-page').waitFor();
    const overflow = await page.locator('.config-page').evaluate(el => el.scrollWidth > el.clientWidth);
    assert.equal(overflow, false);
    const rows = await page.locator('.config-options .settings-row').evaluateAll(nodes => nodes.map(el => ({
      clipped: el.scrollWidth > el.clientWidth, text: el.innerText,
    })));
    assert.ok(rows.every(x => !x.clipped), JSON.stringify(rows));
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowDown');
    const box = await page.locator('.settings-row.focused').boundingBox();
    assert.ok(box && box.y >= 0 && box.y + box.height <= 1080);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${output}/design-settings-${language}.png` });
  }, { language, scale: 1.25 });
}

await test('leaving search preserves the next page first focus cell', async ({ page }) => {
  await ready(page);
  await page.keyboard.press('Backspace'); await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(350); await page.keyboard.press('ArrowRight');
  await page.locator('.search-input').waitFor();
  await page.keyboard.press('Backspace'); await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(350); await page.keyboard.press('ArrowRight');
  await page.waitForSelector('.config-options .settings-row.focused');
  assert.equal(await focused(page), 'content-0-0');
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(page), 'content-1-0');
  await page.keyboard.press('ArrowUp');
  assert.equal(await focused(page), 'content-0-0');
  assert.equal(await page.locator('[data-focus-id].focused').count(), 1);
});

await test('settings font rows follow visual order in both directions', async ({ page }) => {
  await ready(page); await page.waitForTimeout(400);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(300); await page.keyboard.press('ArrowRight');
  await page.waitForSelector('.config-options .settings-row.focused');
  const label = () => page.locator('.config-options .settings-row.focused > span').first().innerText();
  const order = ['弹幕', '看完移出稍后再看', '播放结束后', '每行视频', '侧栏分区', '弹幕设置', '字幕字号', '界面字号', 'CDN 线路'];
  for (let i = 0; i < order.length; i++) {
    assert.equal(await label(), order[i], 'Down follows the displayed setting order');
    if (i < order.length - 1) await page.keyboard.press('ArrowDown');
  }
  for (let i = order.length - 2; i >= 0; i--) {
    await page.keyboard.press('ArrowUp');
    assert.equal(await label(), order[i], 'Up reverses the same setting order');
  }
});
async function openDanmakuSettings(page) {
  await ready(page);
  await page.waitForTimeout(400);
  await page.locator('.sidebar-item').filter({hasText:'设置'}).click();
  await page.locator('.settings-row').filter({hasText:'弹幕设置'}).click();
  await page.locator('.dm-settings').waitFor();
}
await test('issue 73 danmaku merge is opt-in, updates the preview and survives reload', async ({page}) => {
  const toggle = page.locator('.dm-setting-row').filter({hasText:'合并重复弹幕'});
  const preview = page.locator('.dm-preview .danmaku-item');
  const merged = preview.filter({hasText:/高能弹幕 ×([2-9]|[1-9]\d+)$/});
  await openDanmakuSettings(page);
  assert.equal(await toggle.locator('strong').innerText(), '关');
  await preview.nth(3).waitFor();
  assert.equal(await preview.filter({hasText:/×\d+/}).count(), 0);
  const rows = page.locator('.dm-setting-row');
  for (let i = await rows.count(); i && !(await toggle.evaluate(el => el.classList.contains('selected'))); i--) {
    await page.keyboard.press('ArrowDown');
  }
  await page.keyboard.press('Enter');
  await merged.first().waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.bili_settings).danmakuMerge), true);
  await page.screenshot({path:output+'/issue73-danmaku-merge.png'});
  await page.reload();
  await openDanmakuSettings(page);
  assert.equal(await toggle.locator('strong').innerText(), '开');
  await merged.first().waitFor();
  await toggle.click();
  await preview.nth(3).waitFor();
  assert.equal(await preview.filter({hasText:/×\d+/}).count(), 0);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.bili_settings).danmakuMerge), false);
});
await test('issue 66 all danmaku option steps save and survive reload', async ({page})=>{
 await openDanmakuSettings(page);
 const fields=[['弹幕字号','danmakuScale',[.8,1,1.3,1.6]],['弹幕不透明度','danmakuOpacity',[.25,.5,.75,1]],['弹幕粗细','danmakuWeight',[400,600,700]],['弹幕描边','danmakuOutline',[0,1,2]],['弹幕显示区域','danmakuArea',[.25,.5,.75,1]],['弹幕密度','danmakuDensity',[12,24,48]],['弹幕速度','danmakuSpeed',[.75,1,1.5]]];
 const expected={};
 for(const [label,key,values] of fields){
  for(let i=0;i<values.length;i++){
   await page.locator('.dm-setting-row').filter({hasText:label}).click();await page.locator('.dm-choice button').nth(i).click();
   assert.equal(await page.evaluate(key=>JSON.parse(localStorage.bili_settings)[key],key),values[i]);
  }
  expected[key]=values.at(-1);
 }
 for(const [label,key] of [['滚动弹幕','danmakuScroll'],['顶部固定弹幕','danmakuTop'],['底部固定弹幕','danmakuBottom'],['彩色弹幕','danmakuColor']]){
  for(const value of [false,true]){await page.locator('.dm-setting-row').filter({hasText:label}).click();assert.equal(await page.evaluate(key=>JSON.parse(localStorage.bili_settings)[key],key),value);}
  expected[key]=true;
 }
 await page.reload();await openDanmakuSettings(page);
 const saved=await page.evaluate(()=>JSON.parse(localStorage.bili_settings));for(const [key,value] of Object.entries(expected))assert.equal(saved[key],value);
 for(const [label,,values] of fields){await page.locator('.dm-setting-row').filter({hasText:label}).click();assert.match(await page.locator('.dm-choice button').nth(values.length-1).innerText(),/✓/);await page.keyboard.press('Escape');}
 await page.screenshot({path:output+'/issue66-all-options.png'});
});
await test('danmaku settings remote navigation saves, cancels and restores focus', async ({ page }) => {
  await openDanmakuSettings(page);
  await page.keyboard.press('Enter');
  await page.locator('.dm-choice').waitFor();
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.bili_settings).danmakuScale),1.3);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.bili_settings).danmakuOpacity),1);
  await page.keyboard.press('Enter'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.bili_settings).danmakuOpacity),.75);
  for(let i=0;i<20 && !/彩色弹幕/.test(await page.locator('.dm-setting-row.selected').innerText());i++) await page.keyboard.press('ArrowDown');
  assert.match(await page.locator('.dm-setting-row.selected').innerText(),/彩色弹幕/);
  const bounds=await page.locator('.dm-setting-row.selected').evaluate(el=>{const r=el.getBoundingClientRect(),p=el.parentNode.getBoundingClientRect();return {top:r.top,bottom:r.bottom,pt:p.top,pb:p.bottom};});
  assert.ok(bounds.top>=bounds.pt && bounds.bottom<=bounds.pb+1,JSON.stringify(bounds));
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.bili_settings).danmakuColor),false);
  await page.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',repeat:true,bubbles:true})));
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.bili_settings).danmakuColor),false,'held OK does not toggle again');
  await page.keyboard.press('ArrowUp');assert.match(await page.locator('.dm-setting-row.selected').innerText(),/智能防挡人物/);
  await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>JSON.parse(localStorage.bili_settings).danmakuMask),true);
  await page.screenshot({path:output+'/danmaku-settings.png'});
  await page.keyboard.press('Escape'); await page.locator('.dm-settings').waitFor({state:'detached'});
  assert.equal(await focused(page),'content-4-0');
  await page.keyboard.press('ArrowDown');assert.equal(await focused(page),'content-5-0');
  await page.keyboard.press('ArrowUp');await page.keyboard.press('Enter');
  assert.match(await page.locator('.dm-setting-row').first().innerText(),/大/);
  await page.keyboard.press('Escape');
});
for(const language of ['zh','en','es']) {
 await test(`danmaku panel fits large text (${language})`,async({page})=>{
  await ready(page);await page.keyboard.press('Backspace');await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(300);await page.keyboard.press('ArrowRight');
  for(let i=0;i<5;i++)await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
  await page.locator('.dm-settings').waitFor();
  const sizes=await page.locator('.dm-setting-row').evaluateAll(es=>es.map(e=>({w:e.clientWidth,sw:e.scrollWidth})));
  assert.ok(sizes.every(e=>e.sw<=e.w),JSON.stringify(sizes));
  const r=await page.locator('.dm-settings').boundingBox();assert.ok(r.x>=0&&r.y>=0&&r.y+r.height<=1080);
  await page.screenshot({path:output+'/danmaku-'+language+'-large.png'});
  await page.keyboard.press('Escape');assert.equal(await focused(page),'content-4-0');
 },{language,scale:1.25});
}
await test('font pickers update their own setting and resume at the same row', async ({ page }) => {
  await ready(page); await page.waitForTimeout(400);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(300); await page.keyboard.press('ArrowRight');
  await page.waitForSelector('.config-options .settings-row.focused');
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown');
  for (const [name, key, value] of [ ['字幕字号', 'subtitleScale', 1.2], ['界面字号', 'uiScale', 1.12]]) {
    assert.equal(await page.locator('.settings-row.focused > span').first().innerText(), name);
    await page.keyboard.press('Enter'); await page.locator('.settings-picker').waitFor();
    assert.equal(await page.locator('.settings-picker > div').first().innerText(), name);
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
    await page.locator('.settings-picker').waitFor({ state: 'detached' });
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem('bili_settings'))[key], key);
    assert.equal(saved, value);
    assert.equal(await page.locator('.settings-row.focused > span').first().innerText(), name);
    assert.equal(await page.locator('.settings-row.focused .settings-row-value').innerText(), '大');
    await page.keyboard.press('Enter'); await page.locator('.settings-picker').waitFor();
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Backspace');
    await page.locator('.settings-picker').waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem('bili_settings'))[key], key), value, 'Back cancels the pending size');
    await page.keyboard.press('ArrowDown');
  }
  assert.equal(await page.locator('.settings-row.focused > span').first().innerText(), 'CDN 线路');
});



async function enterLibrary(page) {
  await ready(page);
  await page.locator('.sidebar-item').nth(-2).click();
  await page.locator('.library-page [data-focus-id="content-0-0"].focused').waitFor();
}
async function focusAnime(page) {
  await enterLibrary(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  assert.equal(await focused(page), 'content-0-2');
}
await test('followed series: guests keep the login action and never request private lists', async ({ page, calls }) => {
  await enterLibrary(page);
  assert.match(await page.locator('.library-page .focused').innerText(), /扫码登录/);
  assert.equal(await page.locator('.library-page .fav-chip').count(), 0);
  assert.equal(calls.series, undefined);
});
await test('followed series: remote opens the saved episode, not the latest, and returns to its card', async ({ page, calls }) => {
  const seasons = [], episodes = [];
  await page.route('**/pgc/view/web/season?**', route => {
    const id = Number(new URL(route.request().url()).searchParams.get('season_id'));
    seasons.push(id);
    return route.fulfill({ json: { code: 0, result: { season_id: id, season_title: '番剧0',
      user_status: { progress: { last_ep_id: 503, last_time: 42 } },
      episodes: Array.from({length: 8}, (_, i) => ({ id: 501+i, cid: 601+i, title: String(i+1), duration: 1440000 })) } } });
  });
  await page.route('**/pgc/player/web/v2/playurl?**', route => {
    const params = new URL(route.request().url()).searchParams;
    episodes.push([params.get('ep_id'), params.get('cid')]);
    return route.fulfill({ json: { code: -10403 } });
  });
  await focusAnime(page);
  const card = page.locator('.library-page .video-card').first();
  await card.waitFor();
  const text = await card.innerText();
  assert.match(text, /看到第3话/);
  assert.match(text, /更新至第8话/);
  assert.deepEqual(calls.series.map(q => [q.type, q.pn, q.vmid]), [[1, 1, '123']]);
  assert.deepEqual(seasons, [], 'no per-card season requests when browsing');
  await page.keyboard.press('Enter');
  assert.equal(await focused(page), 'content-1-0');
  await page.keyboard.press('Enter');
  await page.locator('.player-error').waitFor();
  assert.equal(seasons[0], 1000);
  assert.deepEqual(episodes[0], ['503', '603']);
  await page.keyboard.press('Backspace');
  await page.locator('.player-error').waitFor({ state: 'detached' });
  await page.locator('.library-page .video-card.focused').waitFor();
  assert.equal(await focused(page), 'content-1-0');
  await page.keyboard.press('ArrowUp');
  assert.equal(await focused(page), 'content-0-2');
}, { auth: true });
await test('followed series: pointer switches to drama and a late anime response cannot replace it', async ({ page, calls }) => {
  const started = page.waitForRequest('**/space/bangumi/follow/list?**');
  await focusAnime(page);
  const request = await started;
  await page.keyboard.press('Enter'); // A pending entry must not steal focus after switching.
  await page.locator('.library-page .fav-chip').nth(3).click();
  await page.getByText('电视剧0', { exact:true }).waitFor();
  const dramaFocus = await focused(page);
  const finished = page.waitForEvent('requestfinished', r => r === request);
  calls.releaseAnime();
  await finished;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await focused(page), dramaFocus);
  assert.deepEqual(calls.series.map(q => q.type), [1, 2]);
  assert.equal(await page.locator('.library-page .video-card-title').first().innerText(), '电视剧0');
  assert.match(await page.locator('.library-page .fav-chip-active').innerText(), /追剧/);
}, { auth: true, delayAnime: true });
for (const key of ['Enter', 'ArrowDown']) {
  await test('followed series: ' + key + ' during a slow first load enters the first card on arrival', async ({ page, calls }) => {
    const started = page.waitForRequest('**/space/bangumi/follow/list?**');
    await focusAnime(page);
    await started;
    await page.keyboard.press(key);
    calls.releaseAnime();
    await page.locator('.library-page .video-card.focused').waitFor();
    assert.equal(await focused(page), 'content-1-0');
  }, { auth: true, delayAnime: true });
}
await test('followed series: pending Down ends on retry after a failed first page', async ({ page, calls }) => {
  const started = page.waitForRequest('**/space/bangumi/follow/list?**');
  await focusAnime(page);
  await started;
  await page.keyboard.press('ArrowDown');
  calls.releaseAnime();
  await page.locator('.library-page .tv-action.focused').waitFor();
  assert.equal(calls.series.length, 1);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowRight');
  await page.getByText('电视剧0', { exact: true }).waitFor();
  assert.equal(await focused(page), 'content-0-3');
}, { auth: true, delayAnime: true, failSeriesPage: 1 });
await test('followed series: empty anime list keeps drama one key away', async ({ page }) => {
  await focusAnime(page);
  await page.locator('.library-page').getByText(/暂无.*追番|还没.*追番/).first().waitFor();
  assert.equal(await page.locator('.library-page .video-card').count(), 0);
  await page.keyboard.press('ArrowRight');
  await page.getByText('电视剧0', { exact:true }).waitFor();
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(page), 'content-1-0');
  await page.keyboard.press('ArrowUp');
  assert.equal(await focused(page), 'content-0-3');
}, { auth: true, emptyAnime: true });
await test('followed series: network failures offer a retry in the selected tab', async ({ page, calls }) => {
  await focusAnime(page);
  await page.locator('.library-page').getByText('重试', { exact:true }).click();
  await page.getByText('番剧0', { exact:true }).waitFor();
  assert.deepEqual(calls.series.map(q => [q.type, q.pn]), [[1,1],[1,1]]);
  assert.match(await page.locator('.library-page .fav-chip-active').innerText(), /追番/);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await focused(page), 'content-1-0');
  await page.locator('.library-page .video-card').nth(1).hover();
  assert.equal(await focused(page), 'content-1-1');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await focused(page), 'content-1-0');
}, { auth: true, failSeriesPage: 1 });
await test('followed series: a failed second page keeps existing cards and retries the same page by remote', async ({ page, calls }) => {
  await focusAnime(page);
  const cards = page.locator('.library-page .video-card');
  await cards.first().waitFor();
  const { ps } = calls.series[0], rows = Math.ceil(ps / 4);
  for (let i = 0; i < rows; i++) await page.keyboard.press('ArrowDown');
  await page.locator('.library-next').getByText(/重试/).waitFor();
  assert.equal(await cards.count(), ps);
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(page), 'content-' + (rows + 1) + '-0');
  await page.keyboard.press('Enter');
  await cards.nth(ps).waitFor();
  assert.equal(await focused(page), 'content-' + rows + '-0');
  assert.deepEqual(calls.series.map(q => q.pn), [1, 2, 2]);
}, { auth: true, cols: 4, moreSeries: true, failSeriesPage: 2 });
await test('followed series: pointer hovers Load more without losing focus and clicks to append once', async ({ page, calls }) => {
  await focusAnime(page);
  const more = page.locator('.library-next button');
  await more.hover();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const { ps } = calls.series[0], rows = Math.ceil(ps / 4);
  assert.equal(await focused(page), 'content-' + (rows + 1) + '-0');
  assert.equal(calls.series.length, 1, 'only card rows trigger prefetch');
  await more.click();
  await page.locator('.library-page .video-card').nth(ps).waitFor();
  assert.deepEqual(calls.series.map(q => q.pn), [1, 2]);
  assert.equal(await focused(page), 'content-' + rows + '-0');
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(page), 'content-' + (rows + 1) + '-0');
}, { auth: true, cols: 4, moreSeries: true });
await test('followed series: paging appends once, deduplicates adjacent pages and stops at the total', async ({ page, calls }) => {
  await focusAnime(page);
  const cards = page.locator('.library-page .video-card');
  await cards.first().waitFor();
  const { ps } = calls.series[0];
  await page.keyboard.press('Enter');
  for (let i = 0; i < Math.ceil(ps / 4); i++) await page.keyboard.press('ArrowDown');
  await page.waitForFunction(n => document.querySelectorAll('.library-page .video-card').length === n, ps + 3);
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(250);
  const titles = await page.locator('.library-page .video-card-title').allTextContents();
  assert.equal(new Set(titles).size, ps + 3);
  assert.deepEqual(calls.series.map(q => q.pn), [1, 2]);
  const end = await page.locator('.library-page .video-card.focused').boundingBox();
  assert.ok(end && end.y >= 0 && end.y + end.height <= 1081);
}, { auth: true, cols: 4, moreSeries: true });
for (const language of ['zh', 'en', 'es']) {
  await test('followed series: four tabs and card metadata fit the largest text (' + language + ')', async ({ page }) => {
    await enterLibrary(page);
    const tabs = page.locator('.library-page .fav-chip');
    assert.equal(await tabs.count(), 4);
    await tabs.nth(2).click();
    await page.waitForFunction(() => {
      const cards = Array.from(document.querySelectorAll('.library-page .video-card'));
      return cards.length === 4 && cards.every(card =>
        card.querySelector('img')?.naturalWidth && card.querySelector('.video-card-title').textContent.trim());
    });
    const fits = await tabs.evaluateAll(els => els.every(el => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && el.scrollWidth <= el.clientWidth + 1;
    }));
    assert.ok(fits);
    const info = page.locator('.library-page .video-card-info');
    assert.equal(await info.count(), 4);
    assert.ok(await info.evaluateAll(els => els.every(el => el.scrollHeight <= el.clientHeight + 1)));
    await page.screenshot({ path: output + '/followed-series-' + language + '.png', animations: 'disabled' });
  }, { auth: true, language, cols: 4, scale: 1.25 });
}

await test('library native scrolling keeps the last large card visible', async ({ page }) => {
  await ready(page); await page.waitForTimeout(400);
  await page.locator('.sidebar-item').filter({ hasText: '我的' }).click();
  await page.locator('.library-page .video-card').first().waitFor();
  for(let i=0;i<6;i++)await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  const card=await page.locator('.video-card.focused').boundingBox();
  assert.ok(card&&card.y>=0&&card.y+card.height<=1080,JSON.stringify(card));
}, {auth:true,resume:true,cols:2,scale:1.25});

for (const cols of [2, 3, 4]) for (const [sizeIndex, scale] of [1, 1.12, 1.25].entries()) {
  await test(`settings matrix: ${cols} columns, scale ${scale}, applies and persists`, async ({ page }) => {
    await ready(page); await page.waitForTimeout(400);
    await page.locator('.sidebar-item').filter({ hasText: '设置' }).click();
    await page.waitForSelector('.settings-row.focused');
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
    const choose = async index => {
      await page.keyboard.press('Enter'); await page.locator('.settings-picker').waitFor();
      for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp');
      for (let i = 0; i < index; i++) await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter'); await page.locator('.settings-picker').waitFor({ state: 'detached' });
    };
    await choose(cols - 2);
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
    await choose(sizeIndex);
    const checkGrid = async selector => {
      await page.locator(`${selector} .video-card`).first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      const metrics = await page.locator(selector).evaluate(el => {
        const cards = Array.from(el.querySelectorAll('.video-card'));
        return { columns: cards.filter(card => card.offsetTop === cards[0].offsetTop).length,
          title: parseFloat(getComputedStyle(cards[0].querySelector('.video-card-title')).fontSize),
          meta: parseFloat(getComputedStyle(cards[0].querySelector('.video-card-meta')).fontSize),
          clipped: cards.some(c => c.querySelector('.video-card-info').scrollHeight > c.querySelector('.video-card-info').clientHeight) };
      });
      assert.equal(metrics.columns, cols, `${selector}: columns`);
      assert.ok(Math.abs(metrics.meta - 18 * scale) < .1, JSON.stringify(metrics));
      assert.equal(metrics.clipped, false, `${selector}: metadata clipped`);
      return metrics;
    };
    await page.locator('.sidebar-item').filter({ hasText: '推荐' }).click();
    const metrics = await checkGrid('.video-grid');
    assert.ok(Math.abs(metrics.title - (cols === 4 ? 22 : 23) * scale) < .1, JSON.stringify(metrics));
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${output}/matrix-${cols}-${scale}.png` });
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(300);
    const rect = await page.locator('.video-card.focused').boundingBox();
    const vp = await page.locator('.video-grid-viewport').boundingBox();
    assert.ok(rect && rect.y >= vp.y && rect.y + rect.height <= vp.y + vp.height + 1, JSON.stringify({rect,vp, layout: await page.locator('.video-card.focused').evaluate(el => { const ancestors=[];let p=el.parentElement;while(p){ancestors.push({class:p.className,scroll:p.scrollTop});p=p.parentElement}return {id:el.dataset.focusId,top:el.offsetTop,transform:el.closest('.video-grid').style.transform,ancestors};})}));
    await page.reload(); await ready(page); await page.waitForTimeout(300);
    await checkGrid('.video-grid');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bili_settings')));
    assert.equal(saved.gridCols, cols); assert.equal(saved.uiScale, scale);
    await page.locator('.sidebar-item').filter({ hasText: '收藏' }).click();
    await checkGrid('.video-grid');
    await page.locator('.sidebar-item').filter({ hasText: '我的' }).click();
    await checkGrid('.video-grid');
    await page.locator('.sidebar-item').filter({ hasText: '搜索' }).click();
    await page.locator('.search-input').fill('电影'); await page.keyboard.press('Enter');
    await checkGrid('.search-results-grid');
  }, { auth: true, resume: true });
}

for (const response of [{code:-351}, {code:0,data:{v_voucher:'PRIVATE_VOUCHER_DO_NOT_EXPORT'}}]) {
  await test('diagnostic preserves risk code and voucher flag '+response.code, async ({page}) => {
    await page.route('**/src/api/client.js*', async route => {
      const res = await route.fetch();
      const source = await res.text();
      const evidence = {loggedIn:true, nodeVersion:'v0.12.2', uptimeSec:1200, playback:{lastFailure:{kind:'wbi',at:Date.now(),bvid:'BV1xx411c7mD',cid:1234567890,qn:127,fnval:4048,recovery:'retried',outcome:'failed',attempts:[{http:200,code:-352,voucher:true,stream:false,ms:8000},{http:200,code:-352,voucher:true,stream:false,ms:9000}]}},identity:{pending:false,cooldownSec:299}};
      assert.ok(source.includes('export async function getServiceDiagnostics() {'));
      return route.fulfill({response:res,body:source.replace('export async function getServiceDiagnostics() {', 'export async function getServiceDiagnostics() { return '+JSON.stringify(evidence)+';')});
    });
    await page.reload();
    await ready(page);
    await page.route('**/x/web-interface/view?**', route => route.fulfill({json:{code:0,data:{cid:42}}}));
    await page.route('**/playurl?**', route => route.fulfill({json:response}));
    await page.locator('.sidebar-item').filter({hasText:'设置'}).click();
    await page.getByText('网络诊断',{exact:true}).click();
    const panel=page.locator('.diagnostic-panel');await panel.locator('.diagnostic-preview').waitFor();
    await panel.locator('.diagnostic-export').click();await panel.locator('svg').waitFor();
    const detail=await panel.innerText();
    assert.match(detail,/reason=no_stream/);
    assert.match(detail,new RegExp('code='+response.code+' hasStream=no voucher='+(response.code===0?'yes':'no')));
    const png=PNG.sync.read(await panel.locator('.diagnostic-report svg').screenshot({path:`${output}/risk-${response.code}.png`}));
    const qr=decodeQr(png);assert(qr,'QR decodes');
    const report=new URL(qr.data).searchParams.get('body');
    assert.match(report,new RegExp('\\[fail\\] playurl code='+response.code));
    assert.match(report,/\[skip\] cdn reason=no_stream/);assert(!report.includes('PRIVATE_VOUCHER'));
    assert.match(report,/attempt1: http=200 code=-352/);
    assert.match(report,/recovery=retried final=failed/);
  });
}

await test('diagnostic network failures finish visibly and remain scannable', async ({ page }) => {
  await ready(page);
  await page.locator('.sidebar-item').filter({ hasText: '设置' }).click();
  await page.route('http://127.0.0.1:9527/**', route => route.abort());
  await page.getByText('网络诊断', { exact: true }).click();
  const panel = page.locator('.diagnostic-panel');
  await panel.locator('.diagnostic-preview').waitFor();
  await panel.locator('.diagnostic-export').click();
  await panel.locator('svg').waitFor();
  const detail = await panel.innerText();
  assert.equal((detail.match(/❌/g) || []).length, 5, detail);
  assert.equal((detail.match(/⏭️/g) || []).length, 2, detail);
  assert.ok(!detail.includes('⏳'), 'all probes must settle');
  const png = PNG.sync.read(await panel.locator('.diagnostic-report svg').screenshot({ path: `${output}/diagnostics-offline.png` }));
  const qr = decodeQr(png);
  assert.ok(qr, 'failure report QR must decode from rendered pixels');
  const url = new URL(qr.data);
  assert.equal(url.origin, 'https://github.com');
  const body = url.searchParams.get('body');
  for (const step of ['svc', 'api', 'rcmd', 'view', 'imgproxy']) assert.ok(body.includes('[fail] ' + step), body);
  assert.match(body, /route=auto/);
  assert.match(body, /\[skip\] playurl reason=no_cid/);
  assert.match(body, /\[skip\] cdn reason=no_stream/);
  assert.ok(!/[^\x00-\x7f]/.test(body), 'report stays ASCII');
});

for (const compatibility of ['legacyIntersection', 'noIntersection']) {
  await test(`cover compatibility: ${compatibility} loads visible and scrolled cards`, async ({ page }) => {
    await ready(page);
    await page.waitForFunction(() => {
      const img = document.querySelector('.video-card img');
      return img && img.complete && img.naturalWidth > 0;
    }, null, { timeout: 4000 });
    for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowDown');
    await page.waitForFunction(() => {
      const card = document.querySelector('.video-card.focused');
      const img = card && card.querySelector('img');
      return img && img.complete && img.naturalWidth > 0;
    }, null, { timeout: 4000 });
    await page.screenshot({ path: `${output}/covers-${compatibility}.png` });
  }, { [compatibility]: true });
}

await writeFile(`${output}/${baseline ? 'before' : 'after'}.json`, JSON.stringify(reports, null, 2));
await browser.close();
console.log(`${reports.length - failed}/${reports.length} passed; evidence: ${output}`);
process.exitCode = baseline ? 0 : failed ? 1 : 0;
