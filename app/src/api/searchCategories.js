import { pgcIdentity, positiveId } from '../utils/pgcIdentity.js';

export const SEARCH_PAGE_SIZE = 20;
const clean = text => typeof text === 'string' ? text.replace(/<[^>]*>/g, '').trim() : '';

export function normalizeVideo(item) {
  return {
    ...item,
    title: clean(item.title),
    owner: item.owner || { name: clean(item.author), mid: item.mid },
    stat: item.stat || { view: item.play },
    duration: item.duration ?? item.length,
    pubdate: item.pubdate || item.created || 0,
  };
}

function normalizeSeries(item) {
  return {
    isBangumi: true, ...pgcIdentity(item, true),
    media_id: positiveId(item.media_id),
    title: clean(item.title), pic: item.cover || item.pic,
    owner: { name: [item.season_type_name, item.areas].filter(Boolean).join(' · ') || item.styles },
    cardBadge: item.season_type_name || item.badges?.[0]?.text,
    duration: item.index_show || undefined,
    pubdate: item.pubtime || 0,
  };
}

function normalizeLive(item) {
  const roomid = positiveId(item.roomid) || positiveId(item.room_id);
  if (!roomid) return null;
  return {
    isLive: true, roomid, bvid: 'live-' + roomid,
    title: clean(item.title), pic: item.user_cover || item.cover || item.pic || item.uface,
    owner: { name: clean(item.uname) }, stat: { view: item.online },
  };
}

function normalizeCreator(item) {
  const mid = positiveId(item.mid);
  if (!mid) return null;
  const title = clean(item.uname);
  const previews = Array.isArray(item.res) ? item.res.filter(v => v?.bvid).map(v =>
    normalizeVideo({ ...v, owner: { mid, name: title } })) : [];
  return { mid, title, pic: item.upic, fans: item.fans, videos: item.videos, previews };
}

const series = {
  normalize: normalizeSeries,
  key: v => v.seasonId ? 'ss' + v.seasonId : v.epid ? 'ep' + v.epid : v.media_id,
};

// Order in this list is the remote's left-to-right navigation order.
// Categories sharing a card and target need no page-specific logic.
export const SEARCH_CATEGORIES = [
  {
    type: 'video', label: '视频', empty: '未找到相关视频',
    sorts: [['', '综合排序'], ['click', '最多播放'], ['pubdate', '最新发布']],
    params: { duration: 0, tids: 0 },
    normalize: normalizeVideo, key: v => v.bvid || v.aid,
  },
  { type: 'media_bangumi', label: '番剧', empty: '未找到相关番剧', ...series },
  { type: 'media_ft', label: '影视', empty: '未找到相关影视', ...series },
  { type: 'live_room', label: '直播', empty: '未找到相关直播', normalize: normalizeLive, key: v => v.roomid },
  { type: 'bili_user', label: 'UP 主', empty: '未找到相关 UP 主', target: 'creator', normalize: normalizeCreator, key: v => v.mid },
];

export function searchCategory(type) {
  const category = SEARCH_CATEGORIES.find(entry => entry.type === type);
  if (!category) throw new RangeError('Unsupported search category');
  return category;
}

export function searchParams({ type, keyword, page = 1, pageSize = SEARCH_PAGE_SIZE, order }) {
  const { sorts, params } = searchCategory(type);
  const query = { search_type: type, keyword: keyword.trim(), page, page_size: pageSize, ...params };
  if (sorts) query.order = sorts.some(([value]) => value === order) ? order : sorts[0][0];
  return query;
}

// Use raw page length for pagination and normalized IDs for deduplication.
// Some result sets contain duplicate entries even within their first page.
export function parseSearchPage(response, query, previous = []) {
  const { type, page = 1, pageSize = SEARCH_PAGE_SIZE } = query;
  const category = searchCategory(type);
  const data = response?.data;
  if (response?.code !== 0 || !data || (!Array.isArray(data.result) && data.numResults !== 0)) {
    throw Object.assign(new Error('Search failed'), { code: response?.code });
  }
  const rows = Array.isArray(data.result) ? data.result : [];
  const seen = new Set(previous.map(item => item.searchKey));
  const items = previous.slice();
  rows.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') return;
    const item = category.normalize(raw);
    if (!item) return;
    const key = type + ':' + (category.key(item) || 'missing-' + page + '-' + index);
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ ...item, searchKey: key });
  });
  const pages = Number(data.numPages) || Math.ceil(Number(data.numResults) / pageSize);
  const more = rows.length > 0 && (pages > 0 ? page < pages : rows.length >= pageSize && items.length > previous.length);
  return { items, nextPage: more && items.length ? page + 1 : null };
}
