// PGC v2 nests the media ladder in video_info. Keep the top-level API code
// and envelope fields so a missing ladder never hides a refusal/challenge.
export function normalizePgcPlayurl(response) {
  if (!response || typeof response !== 'object') return response;
  const key = response.result ? 'result' : 'data';
  const envelope = response[key];
  if (!envelope?.video_info || typeof envelope.video_info !== 'object' || Array.isArray(envelope.video_info)) return response;
  return { ...response, [key]: { ...envelope, ...envelope.video_info } };
}

// A restricted title can still include a short, explicitly authorized MP4.
// Never turn an arbitrary first segment into a movie or replace the supplied URL.
export function pgcPreviewUrl(response) {
  const meta = response?.result || response?.data;
  if (response?.code !== 0 || !meta || meta.v_voucher || meta.is_drm ||
      !(meta.is_preview === 1 || meta.is_preview === true) || meta.dash?.video?.length ||
      !Array.isArray(meta.durl) || meta.durl.length !== 1 ||
      String(meta.format || meta.type).toLowerCase() !== 'mp4') return null;
  const url = meta.durl[0]?.url;
  if (typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password && !parsed.port &&
        /\.bilivideo\.(com|cn)$/.test(parsed.hostname)) return url;
  } catch { /* Malformed upstream media. */ }
  return null;
}
