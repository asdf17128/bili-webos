// Anonymous metadata by default. Never emit server messages,
// signed parameters, account fields or URLs from the API responses.
import { getWbiKeys, signWbi } from '../app/src/api/wbi.js';
import { selectVideoRepresentation, selectPreferredAudio } from '../app/src/player/mediaSelection.js';
import { qualityPreference, requestedQuality } from '../app/src/utils/qualityPreference.js';

const cases = [
  ['BV11EyFzKEWv', 'improved'], ['BV1oRUUzzEhs', 'improved'],
  ['BV12RSHzUE8x', 'still-slow'], ['BV1W2SszQE7y', 'still-slow'],
];
const qn = requestedQuality(qualityPreference({}));
const headers = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Referer: 'https://www.bilibili.com/',
  Origin: 'https://www.bilibili.com',
};

async function api(path, query = '') {
  const url = 'https://api.bilibili.com' + path + (query ? '?' + query : '');
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10000), redirect: 'error' });
  if (!res.ok) throw Object.assign(new Error('HTTP request failed'), { status: res.status });
  return res.json();
}

const number = value => Number.isFinite(value) ? value : null;
function track(rep) {
  return {
    id: number(rep.id), bitsPerSecond: number(rep.bandwidth),
    codec: /^(avc1|hvc1|hev1|av01|mp4a|dvh1|dvhe|ec-3|flac)(\.[a-z0-9]+)*$/i.test(rep.codecs) ? rep.codecs : null,
  };
}

function videoTrack(rep) {
  const fps = String(rep.frameRate ?? rep.frame_rate ?? '');
  return {
    ...track(rep),
    width: number(rep.width), height: number(rep.height),
    fps: /^\d+(?:\.\d+)?(?:\/\d+)?$/.test(fps) ? fps : null,
  };
}

async function compare(bvid, reported) {
  const result = { bvid, reported };
  let stage = 'nav';
  try {
    const keys = await getWbiKeys(api);
    const signed = params => signWbi(params, keys.imgKey, keys.subKey);
    stage = 'view';
    const view = await api('/x/web-interface/view', signed({ bvid }));
    const part = view.data?.pages?.[0];
    if (view.code !== 0 || !part?.cid) throw Object.assign(new Error('No first part'), { code: view.code });
    result.parts = view.data.pages.length;
    // A single-part video can be in a large collection. Count the entries
    // returned to the player, in section order, without exposing titles.
    const season = view.data.ugc_season;
    const sectionSizes = (season?.sections || []).map(section => section.episodes?.length || 0);
    result.ugcSeason = season ? { sectionSizes, episodes: sectionSizes.reduce((sum, n) => sum + n, 0) } : null;
    result.firstPart = {
      seconds: number(part.duration), width: number(part.dimension?.width), height: number(part.dimension?.height),
    };
    result.danmakuTotal = number(view.data.stat?.danmaku);
    const cid = part.cid;
    stage = 'playurl';
    const play = await api('/x/player/wbi/playurl', signed({ bvid, cid, qn, fnval: 4048, fnver: 0, fourk: 1, platform: 'pc' }));
    const dash = play.data?.dash;
    if (play.code !== 0 || !dash?.video?.length) throw Object.assign(new Error('No DASH video'), { code: play.code });
    result.qualityField = number(play.data.quality);
    result.advertised = (play.data.accept_quality || []).filter(Number.isInteger);
    result.video = dash.video.map(videoTrack);
    // Predict the app's first choices without a TV capability filter. The
    // actual track must be checked in the decoder on the affected device.
    const video = selectVideoRepresentation(dash, qn, { allowFallback: true }).representation;
    const audio = selectPreferredAudio(dash).representation;
    if (!video) throw new Error('No playable representation');
    result.predictedVideo = videoTrack(video);
    result.predictedAudio = audio ? track(audio) : null;
    stage = 'videoshot';
    const shot = await api('/x/player/videoshot', new URLSearchParams({ bvid, cid, index: 1 }));
    if (shot.code !== 0) throw Object.assign(new Error('Preview lookup failed'), { code: shot.code });
    result.previewSheets = number(shot.data?.image?.length);
  } catch (error) {
    result.error = { stage, http: number(error?.status), code: number(error?.code) };
    process.exitCode = 1;
  }
  return result;
}

if (process.argv.includes('--playback')) {
  try {
    const { runPlayback } = await import('./compare-issue34-controls.mjs');
    await runPlayback(cases);
  } catch {
    console.error('Playback probe failed. Check dependencies, Chrome and availability of ports 5193 and 9528.');
    process.exitCode = 1;
  }
} else {
  const samples = [];
  for (const [id, label] of cases) samples.push(await compare(id, label));
  if (process.argv.includes('--include-c4')) samples.push(await compare('BV1NhyJzfEWN', 'c4-shelf'));
  console.log(JSON.stringify({ at: new Date().toISOString(), requestedQn: qn, samples }, null, 2));
}
