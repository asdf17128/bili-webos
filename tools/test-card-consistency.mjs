// Start Vite, then run node tools/test-card-consistency.mjs. Set UX_BROWSER=chrome for installed Chrome.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL(process.env.UX_URL || 'http://127.0.0.1:5173');
const cover = 'https://i0.hdslb.com/bfs/archive/card.jpg';
const owner = { name: '这是一个超长的创作者名称'.repeat(4) };
const title = '跨页面卡片布局检查'.repeat(10);
const videos = [
  { bvid: 'BVone', title, pic: cover, owner, duration: 560, stat: { view: 12345678 }, pubdate: 1700000000 },
  { bvid: 'BVtwo', title: '短标题' }, // Missing image and metadata cannot shift the text tracks.
];
const results = {
  video: videos,
  media_bangumi: [{ season_id: 1, cover, title: '番剧' + title, season_type_name: '番剧', index_show: '全12话' }, { season_id: 2, title: '短标题' }],
  media_ft: [{ season_id: 3, cover, title: '影视' + title, season_type_name: '纪录片', areas: '中国大陆' }, { season_id: 4, title: '短标题' }],
  live_room: [{ roomid: 1, cover, title: '直播' + title, uname: owner.name, online: 123456 }, { roomid: 2, title: '短标题' }],
  bili_user: [{ mid: 1, uname: owner.name, res: videos }],
};

async function fixture(route) {
  const { origin, port, pathname, searchParams } = new URL(route.request().url());
  // Match test-tv-ux's legacy mode without editing the served files.
  if (origin === url.origin && process.env.UX_LEGACY_LAYOUT && pathname.endsWith('/tv-design.css')) {
    const response = await route.fetch();
    const body = (await response.text()).replace('@supports not (display: grid)', '@supports (display: grid)');
    return route.fulfill({ response, body });
  }
  if (origin === url.origin) return route.continue();
  if (port === '9528') return route.abort();
  if (route.request().resourceType() === 'image') {
    return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"/>' });
  }
  let data = {};
  if (pathname.endsWith('/nav')) {
    const key = 'https://example.com/abcdefghijklmnopqrstuvwxyz123456.png';
    data = { isLogin: false, wbi_img: { img_url: key, sub_url: key } };
  }
  if (pathname.endsWith('/getInfoByRoom')) data = { room_info: { live_status: Number(searchParams.get('room_id')) % 3 } };
  if (pathname.endsWith('/top/feed/rcmd')) data = { item: videos };
  if (pathname.endsWith('/search/type')) data = { result: results[searchParams.get('search_type')] };
  return route.fulfill({ json: { code: 0, data }, headers: { 'access-control-allow-origin': '*' } });
}

async function measure(page, root, gridCols, tab = '视频') {
  const prefix = tab === '视频' || tab === 'UP 主' ? '' : tab;
  const grid = page.locator(root);
  const cards = grid.locator('.video-card');
  const focused = grid.locator('.video-card.focused');
  await cards.first().locator('.video-card-title').filter({ hasText: prefix + title }).waitFor();
  await cards.first().locator('img.image-ready').waitFor();
  const { columns, gap, display } = await grid.evaluate(node => {
    const css = getComputedStyle(node);
    const cell = node.querySelector('.video-card');
    const { marginRight, marginBottom } = getComputedStyle(cell);
    const gap = css.display === 'flex' ? [marginRight, marginBottom] : [css.columnGap, css.rowGap];
    const width = node.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
    const dx = parseFloat(gap[0]);
    const columns = Math.round((width + dx) / (cell.offsetWidth + dx));
    return { columns, gap, display: css.display };
  });
  assert.equal(display, process.env.UX_LEGACY_LAYOUT ? 'flex' : 'grid');
  assert.equal(columns, gridCols);
  await cards.first().hover();
  await page.keyboard.press('ArrowRight');
  await focused.filter({ hasText: '短标题' }).waitFor();
  await page.keyboard.press('ArrowLeft');
  await focused.filter({ hasText: title }).waitFor();

  assert.equal(await focused.count(), 1, 'Only one card should be focused');
  const [long, short] = await cards.evaluateAll(nodes => nodes.slice(0, 2).map(card => {
    const part = name => card.querySelector('.video-card-' + name);
    const thumb = part('thumb'), info = part('info'), title = part('title'), meta = part('meta');
    const text = el => {
      const css = getComputedStyle(el);
      return [el.offsetHeight, css.fontSize, css.fontWeight, css.lineHeight];
    };
    const ring = getComputedStyle(card, '::after');
    return {
      hasMeta: !!meta.textContent.trim(),
      ratio: thumb.offsetWidth / thumb.offsetHeight,
      overflow: info.scrollHeight > info.clientHeight + 1 || info.scrollWidth > info.clientWidth + 1 ||
        title.offsetTop + title.offsetHeight > meta.offsetTop + 1 || card.scrollWidth > card.clientWidth + 1,
      tracks: { title: text(title), meta: text(meta), padding: getComputedStyle(info).padding, height: info.offsetHeight },
      focus: [ring.borderWidth, ring.borderColor, ring.borderRadius],
    };
  }));
  for (const card of [long, short]) {
    assert.ok(Math.abs(card.ratio - 16 / 9) < .01, JSON.stringify(card));
    assert.ok(!card.overflow, JSON.stringify(card));
  }
  assert.ok(long.hasMeta, 'Expected a creator name or programme details');
  assert.deepEqual(long.tracks, short.tracks, 'Long and sparse cards must align');
  assert.ok(parseFloat(long.focus[0]) > 0, 'Focused card must show a ring');
  return { gap, tracks: long.tracks, focus: long.focus };
}

const browser = await chromium.launch({ channel: process.env.UX_BROWSER });
try {
  for (const [gridCols, uiScale] of [[3, 1], [2, 1.4], [4, 1.4]]) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    page.setDefaultTimeout(6500);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.routeWebSocket('**/*', socket => socket.close());
    await page.route('**/*', fixture);
    await page.addInitScript(settings => {
      delete window.webOS;
      localStorage.setItem('bili_settings', JSON.stringify(settings));
      localStorage.setItem('bili_proxyUrl', JSON.stringify('http://127.0.0.1:9527'));
    }, { gridCols, uiScale, language: 'zh' });
    await page.goto(url.href);
    const home = await measure(page, '.video-grid', gridCols);
    await page.locator('.sidebar-item').filter({ hasText: '搜索' }).click();
    await page.locator('.search-input').fill('卡片');
    await page.keyboard.press('Enter');
    for (const tab of ['视频', '番剧', '影视', '直播', 'UP 主']) {
      if (tab !== '视频') await page.locator('.search-type').filter({ hasText: tab }).click();
      if (tab === 'UP 主') await page.locator('.search-creator').first().click();
      const metrics = await measure(page, '.search-results-grid', gridCols, tab);
      assert.deepEqual(metrics, home, tab + ' should match the home card in ' + gridCols + ' columns');
    }
    // Local live history is available for guests too. Status replaces the live
    // badge, so an offline room cannot also be marked as broadcasting.
    await page.evaluate(() => localStorage.setItem('bili_recentLive', JSON.stringify([
      { roomid: 1, title: '当前直播', ts: 3 }, { roomid: 2, title: '轮播中', ts: 2 }, { roomid: 3, title: '离线', ts: 1 },
    ])));
    await page.locator('.sidebar-item').filter({ hasText: '我的' }).click();
    await page.locator('.library-header').waitFor();
    await page.locator('.video-card-live').first().waitFor();
    assert.deepEqual(await page.locator('.video-card-live').allTextContents(), ['直播', '轮播', '未开播']);
    assert.equal(await page.locator('.video-card-duration').count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS', gridCols, 'columns at', uiScale, 'scale');
    await page.close();
  }
} finally {
  await browser.close();
}
