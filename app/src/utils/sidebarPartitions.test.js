import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARTITION_IDS, PARTITIONS, hasPartitionRanking, normalizePartitionFeed, normalizePartitionIds,
} from './sidebarPartitions.js';

test('the six original shortcuts retain their IDs, labels, icons and order', () => {
  assert.deepEqual(DEFAULT_PARTITION_IDS, [1008, 1005, 1003, 1010, 1002, 1007]);
  const defaults = DEFAULT_PARTITION_IDS.map(id => PARTITIONS.find(p => p.rid === id));
  assert.deepEqual(defaults.map(p => p.label), ['游戏', '动画', '音乐', '知识', '娱乐', '鬼畜']);
  assert.deepEqual(defaults.map(p => p.icon), ['game', 'tv', 'music', 'book', 'smile', 'remix']);
  assert.ok(DEFAULT_PARTITION_IDS.every(hasPartitionRanking));
});

test('each channel is unique and only active ranking tabs use ranking/v2', () => {
  for (const key of ['rid', 'label', 'icon']) {
    assert.equal(new Set(PARTITIONS.map(p => p[key])).size, PARTITIONS.length);
  }
  assert.deepEqual(PARTITIONS.filter(p => hasPartitionRanking(p.rid)).map(p => p.rid).sort(),
    [1001, 1002, 1003, 1004, 1005, 1007, 1008, 1010, 1012, 1013, 1014, 1018, 1020, 1024]);
  assert.deepEqual(PARTITIONS.filter(p => !hasPartitionRanking(p.rid)).map(p => p.rid).sort(),
    [1006, 1009, 1011, 1015, 1016, 1017, 1019, 1021, 1022, 1023, 1025, 1026, 1027, 1028, 1029, 1030, 1031]);
});

test('valid selections preserve order and return an independent copy', () => {
  const ids = [1012, 1030, 1031, 1020, 1001, 1011];
  const selected = normalizePartitionIds(ids);
  assert.deepEqual(selected, ids);
  assert.notEqual(selected, ids);
  assert.deepEqual(selected.map(id => PARTITIONS.find(p => p.rid === id).label),
    ['科技数码', '生活兴趣', '生活经验', '美食', '影视', '人工智能']);
});

test('show none, a single channel, arbitrary subsets or all channels, in saved order', () => {
  const ids = PARTITIONS.map(p => p.rid).reverse();
  for (let size = 0; size <= ids.length; size++) {
    const saved = ids.slice(0, size);
    const selected = normalizePartitionIds(saved);
    assert.deepEqual(selected, saved);
    assert.notEqual(selected, saved);
  }
});

test('malformed, duplicate and obsolete saved IDs restore independent defaults', () => {
  const five = DEFAULT_PARTITION_IDS.slice(0, 5);
  const sparse = five.slice();
  sparse.length = 6;
  for (const value of [null, undefined, {}, 'bad', [1031, 1031], [1001, 160], sparse,
    ...[1008, 160, -1, 9999, '1007', NaN, null, {}].map(id => [...five, id])]) {
    const result = normalizePartitionIds(value);
    assert.deepEqual(result, DEFAULT_PARTITION_IDS);
    assert.notEqual(result, DEFAULT_PARTITION_IDS);
  }
});

test('channel feed maps video, card and author fields without leaking tracking data', () => {
  const video = {
    aid: 42, bvid: 'BV1xx411c7mD', cid: 7, title: '演示', cover: '//i0.hdslb.com/demo.jpg',
    duration: 23, pubdate: 1798000000, stat: { view: 123 }, author: { mid: 12, name: '作者' },
    goto: 'av', trackid: 'omit',
  };
  const items = normalizePartitionFeed({ archives: [null, {}, { ...video, bvid: '' },
    { ...video, goto: 'live' }, { ...video, title: ' ' }, video] });
  assert.deepEqual(items, [{
    aid: 42, bvid: 'BV1xx411c7mD', cid: 7, title: '演示', pic: video.cover, duration: 23,
    pubdate: video.pubdate, stat: video.stat, owner: video.author,
  }]);
  for (const data of [null, {}, { archives: {} }, { archives: [] }]) assert.deepEqual(normalizePartitionFeed(data), []);
});
