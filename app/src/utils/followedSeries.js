import { positiveId } from './pgcIdentity.js';
import { resumePosition } from '../player/playIntent.js';

export const FOLLOWED_SERIES_PAGE_SIZE = 20;

export function followedSeriesParams(mid, type, pn = 1, ps = FOLLOWED_SERIES_PAGE_SIZE) {
  const vmid = positiveId(mid);
  if (!vmid || (type !== 1 && type !== 2) || !positiveId(pn) || !positiveId(ps)) {
    throw new RangeError('Invalid followed series query');
  }
  return { vmid, type, follow_status: 0, pn, ps };
}

const text = value => typeof value === 'string' ? value.trim() : '';

function seriesCard(row) {
  const seasonId = positiveId(row?.season_id);
  const title = text(row?.title) || text(row?.season_title);
  if (!seasonId || !title) return null;
  // first_ep/new_ep describe the catalogue. Neither identifies where the
  // viewer left off, and progress here is a display string, not seconds.
  return {
    isBangumi: true, followedSeries: true, seasonId, title,
    pic: text(row.horizontal_cover_16_9) || text(row.horizontal_cover_16_10) || text(row.cover),
    cardBadge: text(row.season_type_name),
    progressText: text(row.progress),
    updateText: text(row.new_ep?.index_show) || text(row.index_show) ||
      text(row.update_schedule?.supplement_text) || text(row.publish?.pub_time_show),
    isNew: row.is_new === 1 || row.is_new === true,
  };
}

export function parseFollowedSeriesPage(response, pn = 1, previous = [], mid) {
  const data = response?.data;
  if (response?.code !== 0 || !data || (!Array.isArray(data.list) && !(data.list == null && data.total === 0))) {
    throw Object.assign(new Error('Failed to load followed series'), { code: response?.code });
  }
  const rows = data.list || [];
  const items = previous.slice();
  const seen = new Set(previous.map(item => item.seasonId));
  for (const row of rows) {
    const item = seriesCard(row);
    if (!item || seen.has(item.seasonId)) continue;
    seen.add(item.seasonId);
    if (mid) item.followMid = mid;
    items.push(item);
  }
  // Use the service's page size for the raw offset. A repeated page must
  // not keep loading forever when a user changes their list mid-scroll.
  const size = positiveId(data.ps) || FOLLOWED_SERIES_PAGE_SIZE;
  const total = data.total === 0 ? 0 : positiveId(data.total);
  const hasMore = items.length > previous.length && (total == null ? rows.length >= size : pn * size < total);
  return { items, total, hasMore };
}

const episodeId = ep => positiveId(ep?.id) || positiveId(ep?.ep_id);

// The list may round its display text. A more recent position from another
// device must also win when only the season's exact seconds have changed.
export function seriesPositionKey(status) {
  const p = status?.progress;
  return positiveId(p?.last_ep_id) ? p.last_ep_id + '/' + p.last_time : '';
}

// Resolve only when opening a followed season. The season response already
// used to populate the episode shelf can also carry the account's position.
export function resolveFollowedEpisode(season, status = season?.user_status, local) {
  const episodes = Array.isArray(season?.episodes) ? season.episodes.filter(episodeId) : [];
  // Ignore an obsolete device episode after the catalogue has changed.
  const remote = seriesPositionKey(status);
  const useLocal = local && (!remote || remote === local.remote) && episodes.some(ep => episodeId(ep) === local.last_ep_id);
  const saved = useLocal ? local : status?.progress;
  const last = positiveId(saved?.last_ep_id);
  const index = episodes.findIndex(ep => episodeId(ep) === last);
  if (index < 0) return { episode: episodes[0] || null, progress: 0 };

  const episode = episodes[index];
  const time = saved.last_time;
  if (time === -1 || time === '-1') return { episode: episodes[index + 1] || episode, progress: 0 };
  // last_time is in seconds, but the episode duration is in milliseconds.
  return { episode, progress: resumePosition(positiveId(time), positiveId(episode.duration) / 1000) };
}
