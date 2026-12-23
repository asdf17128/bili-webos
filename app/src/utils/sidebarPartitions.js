// Use Bilibili's current top-level channel IDs (pid_v2). Only the channels in
// channel_list.popular_page_sort have live rankings. Other IDs may return a
// successful but frozen March 2025 ranking, so request their channel feed.
const ranked = [
  { rid: 1008, label: '游戏', icon: 'game' },
  { rid: 1005, label: '动画', icon: 'tv' },
  { rid: 1003, label: '音乐', icon: 'music' },
  { rid: 1010, label: '知识', icon: 'book' },
  { rid: 1002, label: '娱乐', icon: 'smile' },
  { rid: 1007, label: '鬼畜', icon: 'remix' },
  { rid: 1004, label: '舞蹈', icon: 'dance' },
  { rid: 1001, label: '影视', icon: 'film' },
  { rid: 1012, label: '科技数码', icon: 'chip' },
  { rid: 1020, label: '美食', icon: 'food' },
  { rid: 1013, label: '汽车', icon: 'car' },
  { rid: 1014, label: '时尚美妆', icon: 'fashion' },
  { rid: 1018, label: '体育运动', icon: 'ball' },
  { rid: 1024, label: '动物', icon: 'paw' },
];

export const PARTITIONS = [
  ...ranked,
  { rid: 1009, label: '资讯', icon: 'news' },
  { rid: 1021, label: '小剧场', icon: 'theater' },
  { rid: 1029, label: 'vlog', icon: 'camera' },
  { rid: 1006, label: '绘画', icon: 'palette' },
  { rid: 1011, label: '人工智能', icon: 'ai' },
  { rid: 1015, label: '家装房产', icon: 'house' },
  { rid: 1016, label: '户外潮流', icon: 'mountain' },
  { rid: 1017, label: '健身', icon: 'dumbbell' },
  { rid: 1019, label: '手工', icon: 'scissors' },
  { rid: 1022, label: '旅游出行', icon: 'travel' },
  { rid: 1023, label: '三农', icon: 'leaf' },
  { rid: 1025, label: '亲子', icon: 'family' },
  { rid: 1026, label: '健康', icon: 'health' },
  { rid: 1027, label: '情感', icon: 'heart' },
  { rid: 1030, label: '生活兴趣', icon: 'hobby' },
  { rid: 1031, label: '生活经验', icon: 'bulb' },
  { rid: 1028, label: '神秘学', icon: 'moon' },
];

export const DEFAULT_PARTITION_IDS = Object.freeze([1008, 1005, 1003, 1010, 1002, 1007]);
const validIds = new Set(PARTITIONS.map(p => p.rid));

export function normalizePartitionIds(value) {
  // An explicit [] hides all channels. Missing or corrupt preferences use the original six.
  if (Array.isArray(value) && value.length <= PARTITIONS.length) {
    const ids = Array.from(new Set(value));
    if (ids.length === value.length && ids.every(id => validIds.has(id))) return ids;
  }
  return DEFAULT_PARTITION_IDS.slice();
}

export function hasPartitionRanking(rid) {
  return ranked.some(p => p.rid === rid);
}

// The channel feed uses cover/author where ranking and the card menu use
// pic/owner. Keep video identity and stats, omitting recommendation tracking.
export function normalizePartitionFeed(data) {
  if (!Array.isArray(data?.archives)) return [];
  return data.archives.filter(v =>
    typeof v?.bvid === 'string' && v.bvid.trim() && typeof v.title === 'string' && v.title.trim() &&
    (v.goto == null || v.goto === 'av')
  ).map(({ aid, bvid, cid, title, cover, duration, pubdate, stat, author }) => ({
    aid, bvid, cid, title, pic: typeof cover === 'string' ? cover : '',
    duration: typeof duration === 'number' ? duration : undefined,
    pubdate, stat, owner: author,
  }));
}
