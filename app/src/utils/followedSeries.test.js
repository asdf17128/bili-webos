import test from 'node:test';
import { storage } from './storage.js';
import assert from 'node:assert/strict';
import { followedSeriesParams, parseFollowedSeriesPage, resolveFollowedEpisode, seriesPositionKey } from './followedSeries.js';

const card = id => ({ season_id: id, title: 'Series ' + id });
const page = (list, total, ps = 2) => ({ code: 0, data: { list, total, ps } });

test('follow requests include the signed-in account and all statuses for that tab', () => {
  assert.deepEqual(followedSeriesParams('123', 1), { vmid: 123, type: 1, follow_status: 0, pn: 1, ps: 20 });
  assert.deepEqual(followedSeriesParams(123, 2, 3, 15), { vmid: 123, type: 2, follow_status: 0, pn: 3, ps: 15 });
  for (const args of [[null, 1], [0, 2], ['-1', 2], [true, 2], [2, 0], [2, 3], [2, 1, 0], [2, 1, 1, 0]]) {
    assert.throws(() => followedSeriesParams(...args), RangeError);
  }
});

test('a catalogue entry keeps the season identity and separates update and progress text', () => {
  const raw = {
    ...card('9'), season_title: '第一季', season_type_name: '国创', media_id: 1111,
    cover: 'portrait', horizontal_cover_16_9: 'wide', horizontal_cover_16_10: 'other',
    first_ep: 66, url: '/bangumi/play/ep66', new_ep: { id: 88, index_show: '更新至第8话' },
    progress: '看到第3话 03:45', is_new: 1,
  };
  const result = parseFollowedSeriesPage(page([raw], 1));
  assert.deepEqual(result.items, [{
    isBangumi: true, followedSeries: true, seasonId: 9, title: 'Series 9', pic: 'wide',
    cardBadge: '国创', progressText: '看到第3话 03:45', updateText: '更新至第8话', isNew: true,
  }]);
  assert.equal(result.hasMore, false);
});

test('a trailer-only season displays the published availability message without selecting the trailer', () => {
  const raw = {
    ...card(12), is_started: 1, first_ep: 12, first_ep_info: { title: 'PV2' },
    new_ep: {}, publish: { pub_time_show: '敬请期待' },
  };
  const [item] = parseFollowedSeriesPage(page([raw], 1)).items;
  assert.equal(item.updateText, '敬请期待');
  assert.equal(item.epid, undefined);
  assert.deepEqual(resolveFollowedEpisode({ episodes: [] }), { episode: null, progress: 0 });
});

test('pagination uses raw service offsets, removes duplicate seasons and stops on a stalled page', () => {
  const { items, hasMore } = parseFollowedSeriesPage(page([card(1), card('1')], 5));
  assert.equal(hasMore, true);
  const second = parseFollowedSeriesPage(page([card(1), card(2)], 5), 2, items);
  assert.equal(second.hasMore, true);
  assert.equal(second.total, 5);
  const final = parseFollowedSeriesPage(page([card(3)], 5), 3, second.items);
  assert.equal(final.hasMore, false);
  assert.deepEqual(final.items.map(item => item.seasonId), [1, 2, 3]);
  assert.equal(items.length, 1);
  assert.equal(parseFollowedSeriesPage(page([card(1), card(1)], 20), 2, items).hasMore, false);
  assert.equal(parseFollowedSeriesPage(page([], 20), 2, items).hasMore, false);
  assert.equal(parseFollowedSeriesPage(page([card(2), card(3)]), 2, items).hasMore, true);
});

test('empty, malformed and unauthenticated responses are distinct', () => {
  for (const list of [[], null]) {
    assert.deepEqual(parseFollowedSeriesPage(page(list, 0)), { items: [], total: 0, hasMore: false });
  }
  assert.throws(() => parseFollowedSeriesPage({ code: -101, data: null }), { code: -101 });
  for (const res of [null, {}, { code: 0 }, page({}, 0), page(null, 2)]) {
    assert.throws(() => parseFollowedSeriesPage(res));
  }
  const { items } = parseFollowedSeriesPage(page([
    null, card(0), card('not-an-id'), { media_id: 4, title: 'Missing season' }, { season_id: 2, title: '  ' },
    { season_id: 4, season_title: '节目', cover: 'poster', progress: -1, new_ep: {} },
  ], 6));
  assert.equal(items.length, 1);
  assert.equal(items[0].pic, 'poster');
  assert.equal(items[0].progressText, '');
  assert.equal(items[0].updateText, '');
});

const first = { id: 101, cid: 10, duration: 800000 };
const second = { ep_id: 102, cid: 20, duration: 900000 };
const third = { id: 103, cid: 30, duration: 1000000 };
const season = { episodes: [null, first, second, { id: -1 }, third], new_ep: { id: 103 } };
const status = (id, time) => ({ progress: { last_ep_id: id, last_time: time } });

test('account progress selects the exact episode and valid seconds, including a separate status response', () => {
  const saved = { ...season, user_status: status('102', 899) };
  assert.deepEqual(resolveFollowedEpisode(saved), { episode: second, progress: 899 });
  assert.deepEqual(resolveFollowedEpisode(saved, status(101, '30')), { episode: first, progress: 30 });
  for (const seconds of [0, -33, 900, 991123, null, 'foo', true]) {
    assert.deepEqual(resolveFollowedEpisode(season, status(102, seconds)), { episode: second, progress: 0 });
  }
});

test('only the finished flag advances to a valid next episode, and a completed finale replays itself', () => {
  assert.deepEqual(resolveFollowedEpisode(season, status(102, -1)), { episode: third, progress: 0 });
  assert.deepEqual(resolveFollowedEpisode(season, status(103, '-1')), { episode: third, progress: 0 });
});

test('missing or obsolete progress never transfers an offset to the first or newest episode', () => {
  for (const user_status of [undefined, {}, status(999, 600), status(false, -1), status(null, 23)]) {
    assert.deepEqual(resolveFollowedEpisode({ ...season, user_status }), { episode: first, progress: 0 });
  }
  assert.deepEqual(resolveFollowedEpisode({ episodes: [null, { id: -1 }] }), { episode: null, progress: 0 });
});

test('device checkpoints belong to one account and stay valid only while the server position is unchanged', () => {
  const store = { ...storage, _progressCache: {}, set() {} };
  const card = parseFollowedSeriesPage(page([{ season_id: 9, title: 'A', progress: '看到第2话' }], 1), 1, [], 7).items[0];
  const account = status(102, 42);
  const ep = { epid: 102, episodeLabel: '2', remote: seriesPositionKey(account) };
  store.setSeriesProgress(card, ep, 55.1, 900);
  const local = store.getSeriesProgress(card);
  assert.equal(local.label, '2');
  assert.deepEqual(resolveFollowedEpisode(season, account, local), { episode: second, progress: 55 });
  assert.deepEqual(resolveFollowedEpisode(season, undefined, local), { episode: second, progress: 55 });
  assert.deepEqual(resolveFollowedEpisode(season, status(102, 60), local), { episode: second, progress: 60 });
  assert.deepEqual(resolveFollowedEpisode(season, account, { ...local, last_ep_id: 999 }), { episode: second, progress: 42 });
  for (const change of [{ followMid: 8 }, { followMid: null }, { seasonId: 10 }, { progressText: '看到第3话' }]) {
    assert.equal(store.getSeriesProgress({ ...card, ...change }), null);
  }
  store.setSeriesProgress(card, ep, 900, 900);
  assert.deepEqual(resolveFollowedEpisode(season, account, store.getSeriesProgress(card)), { episode: third, progress: 0 });
});

test('invalid playback cannot replace a saved checkpoint and the shared progress cache stays bounded', () => {
  const store = { ...storage, _progressCache: {}, set() {} };
  const item = { seasonId: 9, followMid: 77 };
  for (let i = 0; i < 300; ++i) store._progressCache['BV' + i] = [1, 5, i];
  for (const [position, duration] of [[0, 10], [NaN, 10], [12, Infinity], [5, 0]]) {
    store.setSeriesProgress(item, { epid: 123 }, position, duration);
  }
  assert.equal(store.getSeriesProgress(item), null);
  store.setSeriesProgress(item, { epid: 123 }, 2, 10);
  assert.equal(Object.keys(store.getProgressMap()).length, 300);
  assert.equal(store.getProgress('BV0'), null);
  assert.deepEqual(store.getProgress('BV1'), { progress: 1, duration: 5 });
  assert.equal(store.getSeriesProgress(item).fraction, 0.2);
});
