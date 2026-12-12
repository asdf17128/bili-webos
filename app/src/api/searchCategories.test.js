import test from 'node:test';
import assert from 'node:assert/strict';
import { SEARCH_CATEGORIES, searchParams, parseSearchPage } from './searchCategories.js';
import { pgcIdentity } from '../utils/pgcIdentity.js';

const response = (result, extra = {}) => ({ code: 0, data: { result, ...extra } });

test('registered search types are unique and only accept their own filters', () => {
  assert.equal(new Set(SEARCH_CATEGORIES.map(d => d.type)).size, SEARCH_CATEGORIES.length);
  for (const { type, label, empty, normalize, key } of SEARCH_CATEGORIES) {
    assert.ok(label && empty && normalize && key);
    const q = searchParams({ type, keyword: ' 猫 ', page: 2, order: 'click' });
    assert.deepEqual(q, { search_type: type, keyword: '猫', page: 2, page_size: 20,
      ...(type === 'video' ? { order: 'click', duration: 0, tids: 0 } : {}) });
  }
  assert.equal(searchParams({ type: 'video', keyword: '猫', order: 'bogus' }).order, '');
  assert.throws(() => searchParams({ type: 'unknown', keyword: '猫' }), RangeError);
});

test('season, episode and history identities have one interpretation across entry points', () => {
  for (const item of [{ isBangumi: true, url: '/bangumi/play/ss111?from=search' },
    { goto_url: 'https://www.bilibili.com/bangumi/play/ss111' },
    { history: { business: 'pgc', oid: '111' } }, { business: 'pgc', oid: 111 }]) {
    assert.deepEqual(pgcIdentity(item), { epid: null, seasonId: 111, cid: null });
  }
  assert.deepEqual(pgcIdentity({ ep_id: 22, uri: '/play/ep23', eps: [{id: 24}] }), { epid: 22, seasonId: null, cid: null });
  assert.deepEqual(pgcIdentity({ history: { business: 'pgc', oid: 111, cid: 33 }, eps: [{id: 22}] }),
    { epid: null, seasonId: 111, cid: 33 });
  assert.deepEqual(pgcIdentity({ goto: 'bangumi', redirect_url: '/bangumi/play/ep42#part' }),
    { epid: 42, seasonId: null, cid: null });
  for (const item of [{ isBangumi: true, media_id: 111 }, { isBangumi: true, ep_id: '0', season_id: -1 },
    { ep_id: '22z' }, { ep_id: true }, { season_id: 7, bvid: 'BVcollection' }, { url: '/av123?from=ss111' },
    { url: 'https://example.invalid/step222' }, { history: { business: 'live', epid: 123 } }]) {
    assert.equal(pgcIdentity(item), null);
  }
});

test('series cards retain playable IDs and deduplicate seasons within and across pages', () => {
  const query = { type: 'media_bangumi' };
  const first = parseSearchPage(response([
    { title: '<em>节目</em>', season_id: '45', eps: [{ id: '33' }], index_show: '全12话' },
    { title: '重复', url: '/play/ss45' },
  ], { numPages: '2' }), query);
  assert.equal(first.nextPage, 2);
  assert.equal(first.items.length, 1);
  assert.equal(first.items[0].epid, 33);
  assert.equal(first.items[0].duration, '全12话');
  const page = parseSearchPage(response([{ season_id: 45 }, { ep_id: 45, title: '第二部' }], { numPages: 2 }),
    { ...query, page: 2 }, first.items);
  assert.deepEqual(page.items.map(x => x.title), ['节目', '第二部']);
  assert.equal(first.items.length, 1);
  assert.equal(page.nextPage, null);
  const movie = parseSearchPage(response([{ pgc_season_id: 45 }]), { type: 'media_ft' });
  assert.equal(movie.items[0].seasonId, 45);
  assert.notEqual(movie.items[0].searchKey, first.items[0].searchKey);
});

test('live rooms and creators cannot collide with video and series cards', () => {
  const live = parseSearchPage(response([{ room_id: '33', uname: '<em>主播</em>', title: '现场' },
    { roomid: 33 }, { roomid: -1 }]), { type: 'live_room' }).items;
  assert.equal(live.length, 1);
  assert.deepEqual([live[0].roomid, live[0].owner.name, live[0].isLive], [33, '主播', true]);
  const creators = parseSearchPage(response([{ mid: '33', uname: '<em>创作</em>者',
    res: [{ bvid: 'BVdemo', title: '<em>投稿</em>' }, {}] }, { mid: 33 }, null, {}]), { type: 'bili_user' }).items;
  assert.equal(creators.length, 1);
  assert.notEqual(creators[0].searchKey, live[0].searchKey);
  assert.equal(creators[0].previews.length, 1);
  assert.deepEqual(creators[0].previews[0].owner, { mid: 33, name: '创作者' });
  assert.equal(creators[0].previews[0].title, '投稿');
});

test('malformed and denied searches stay errors, empty and repeated pages stop', () => {
  const query = { type: 'video', pageSize: 1 };
  for (const code of [-412, -352]) {
    assert.throws(() => parseSearchPage({ code, data: { result: [] } }, query), { code });
  }
  assert.throws(() => parseSearchPage(response({ bad: true }), query));
  assert.deepEqual(parseSearchPage(response(null, { numResults: 0 }), query), { items: [], nextPage: null });
  const row = response([{ bvid: 'BVabc' }]);
  const first = parseSearchPage(row, query);
  assert.equal(first.nextPage, 2);
  assert.equal(parseSearchPage(row, { ...query, page: 2 }, first.items).nextPage, null);
  assert.equal(parseSearchPage(response([], { numPages: 22 }), query, first.items).nextPage, null);
});
