// A media_id identifies a catalogue entry, not an episode or a season.
// A UGC collection may also carry season_id, so that field alone is not a PGC signal.
export function positiveId(value) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function pgcIdentity(item, isMediaResult = false) {
  if (!item || item.isLive || item.history?.business === 'live') return null;
  const history = item.history || item;
  const marked = isMediaResult || item.isBangumi || item.goto === 'bangumi' || item.badge === '番剧' || history.business === 'pgc';
  let epid = positiveId(item.epid) || positiveId(item.ep_id) || positiveId(history.epid) || positiveId(history.ep_id);
  let seasonId = positiveId(item.seasonId);
  const cid = positiveId(item.cid) || positiveId(history.cid);
  let linkedEpisode, linkedSeason;
  for (const url of [item.uri, item.url, item.goto_url, item.redirect_url]) {
    if (typeof url !== 'string') continue;
    const match = url.split(/[?#]/)[0].match(/(?:^|\/)(ep|ss)(\d+)\/?$/i);
    if (!match) continue;
    if (match[1].toLowerCase() === 'ep') linkedEpisode = linkedEpisode || positiveId(match[2]);
    else linkedSeason = linkedSeason || positiveId(match[2]);
  }
  if (!marked && !epid && !seasonId && !linkedSeason && !linkedEpisode) return null;
  seasonId = seasonId || positiveId(item.season_id) || positiveId(item.pgc_season_id)
    || ((history.business === 'pgc' || item.badge === '番剧') && positiveId(history.oid)) || linkedSeason || null;
  // A history CID pins the chosen episode. Never pair it with a preview's first EP.
  epid = epid || linkedEpisode || (!cid && positiveId(item.eps?.[0]?.id)) || null;
  return epid || seasonId ? { epid, seasonId, cid } : null;
}
