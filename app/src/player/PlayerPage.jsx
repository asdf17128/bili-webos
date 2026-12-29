import DanmakuSettings from '../components/DanmakuSettings';
import PlayerSettingsControls from './PlayerMoreControls';
import { createDanmakuSegments } from './danmakuSegments';
import { mediaKeyAction } from './mediaKeys';
import NerdInfo from './NerdInfo';
import { requestedQuality } from '../utils/qualityPreference';
import { positiveId } from '../utils/pgcIdentity';
import Icon from '../components/Icon';
import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import './playerControls.css';
import { getLibraryPage, getPlayUrl, getDanmaku, getDanmakuSegment, getVideoInfo, getPlayerV2, reportHeartbeat, getRelated, getUpVideos, getBangumiPlayUrl, getBangumiInfo, castReportProgress, castReportState, getVideoshot, getSubtitleBody, gtxTranslate, getReplies, getReplyReplies, tripleVideo, likeVideo, coinVideo, favVideo, getFavFoldersFor, getVideoRelation, getHtml5PlayUrl, mediaProxyBase, addToView, delToView } from '../api/client';
import { nextPlaylistItem } from '../utils/library';
import { adjacentAvailability, resolveAdjacentVideo } from './adjacentVideo';
import { playPart, playAdvance, resumePosition } from './playIntent';
import { getPlaybackMode } from './playbackMode';
import { createStallMonitor, startPlaybackReport, updatePlaybackReport, countPlaybackEvent, bufferedAhead } from './playbackHealth';
import { pgcPreviewUrl } from '../api/pgcPlayurl';
import { proxyMediaUrl, selectVideoRepresentation, webOSVideoLimit, listPreferredAudio, hasAudioRepresentations, createPlaybackAttemptPlan, inspectDolbyRepresentation, dolbySignalingFrameRateAllowed } from './mediaSelection';
import { createTargetDolby120Session, findDolbyTransformFailure } from './dolby120Transform';
import { createDolbyRuntime } from './dolbyRuntime';
import { createStartupTrace } from './startupTrace';
import { createQualitySwitchTrace } from './qualitySwitchTrace';
import { logErr } from '../utils/errlog';

import { formatDuration, formatTime, formatCount, QUALITY_MAP, cleanTitle, pickAigcText } from '../utils/format';
import { storage } from '../utils/storage';
import { setCustomKeyHandler } from '../hooks/useFocus';
import { tripleNextRel, tripleNextStat, mergeServerRel } from './tripleState';
import { playurlErrorCode } from '../utils/playurlStatus';
import { apiErrorHint } from '../utils/apiHint';
import { mark, markAfterPaint } from '../utils/perf';
import { holdPrefetch } from '../utils/perfFlags';
const perfNow = () => ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now());
import TimedDanmakuLayer from './TimedDanmakuLayer';
import PlayerTimeline from './PlayerTimeline';
import PlayerWallClock from './PlayerWallClock';
import PlayerPrimaryControls, { PlayerControlToast } from './PlayerPrimaryControls';
import { createControlFocus } from './controlFocus';
import { createRemoteRepeat } from './remoteRepeat';
import { createProgressReporter } from './progressReporter';
import { resolveFollowedEpisode, seriesPositionKey } from '../utils/followedSeries';
import { controlTiming } from './controlTiming';
import PlayerRecommendationGrid from './PlayerRecommendationGrid';
import SubtitleLayer from './SubtitleLayer';
import { parseSubtitleBody, pickCueIndex, isAiLan, subtitleLanName, mtLanName, findZhTrack, matchTrackByLan, AI_LEAD } from './subtitles';
import { translateCues } from './subTranslate';
import { createDmTranslator } from './dmTranslate';
import { titleMT, useTitlesMT } from '../utils/titlemt';
import { t, getLocale } from '../i18n';
import { applyDeniedRouting, canRotateMedia, cdnHostOf, deniedMediaFailure, isBanned, markFail, nativeCdnUrls, nativeRetryOrder, onShakaRetry, playbackCdnUrls } from './cdn';
import { createAutoCdnRouter } from './cdnAuto';
import { useUpFollow } from '../hooks/useUpFollow';
import { useAuthorFollowers } from '../hooks/useAuthorFollowers';

function isNetworkFailure(err) {
  return err?.category === 1 || /network|fetch|timeout|EAI_AGAIN|ENOTFOUND|ECONN|socket|upstream/i.test(String(err?.message || ''));
}

// Proxy + resize card thumbnails (same as VideoCard): the proxy adds the
// Referer B站 image CDN needs, and @672w webp keeps the TV's image decoder from
// choking on full-size covers (which is why direct-loaded thumbs failed).
// Sprite sheets must NOT get the @672w_420h_1c resize: the CDN would scale
// the whole 4800x2700 sheet to a CROPPED 672x420 — mushy and misaligned cells.
function proxyImgRaw(url) {
  if (!url) return '';
  const u = url.startsWith('//') ? 'https:' + url : url;
  const base = mediaProxyBase();
  try {
    const parsed = new URL(u);
    return `${base}/proxy/${parsed.host}${parsed.pathname}${parsed.search}`;
  } catch {
    return u;
  }
}

function proxyImg(url) {
  if (!url) return '';
  let u = url.startsWith('//') ? 'https:' + url : url;
  if ((u.includes('hdslb.com') || u.includes('://archive.biliimg.com/')) && !u.includes('@')) u += '@672w_420h_1c.webp';
  const base = mediaProxyBase();
  try {
    const parsed = new URL(u);
    return `${base}/proxy/${parsed.host}${parsed.pathname}${parsed.search}`;
  } catch {
    return u;
  }
}

// B站-style coin icon (owner design pick "D"): bright-yellow disc + thin white
// inner ring + bold white B. Inline SVG keeps the ring crisp at TV render.
const RAIL_W = 420;                       // comment rail width (= live chat rail)
const RAIL_VIDEO_WIDTH = `calc(100% - ${RAIL_W}px)`;
const RAIL_VIDEO_HEIGHT = `calc(56.25vw - ${RAIL_W * 9 / 16}px)`;

// Remount the player, not the app: releases requests, decoder and transient
// state while the page behind it keeps its focus and scroll position.
export default function RecoverablePlayer(props) {
  const [attempt, setAttempt] = useState({ source: props.video, key: 0, used: 0, video: null });
  const retry = useCallback((snapshot, automatic) => {
    setAttempt(old => ({ source: props.video, key: old.key + 1, used: automatic ? old.used + 1 : 0, video: snapshot }));
  }, [props.video]);
  // The parent can send a new play intent for the same bvid/cid (e.g. cast
  // with a different position). Discard the retry snapshot before commit.
  if (attempt.source !== props.video) {
    setAttempt({ source: props.video, key: attempt.key + 1, used: 0, video: null });
  }
  return <PlayerPage {...props} key={attempt.key} video={attempt.video || props.video}
    onRetry={retry} isRetry={!!attempt.video} autoRetryDelay={attempt.used < 2 ? 8000 * (attempt.used + 1) : 0} />;
}

const EPISODE_BATCH = 60;
const episodeId = ep => positiveId(ep?.id) || positiveId(ep?.ep_id);

const PRIMARY_CONTROLS = ['like', 'coin', 'fav', 'later', 'prev', 'play', 'next', 'comments', 'settings'];
const engagementRelation = data => ({
  liked: !!(data.like || data.attitude > 0),
  coined: Math.max(0, Math.min(2, Number(data.coin) || 0)),
  faved: !!data.favorite,
});

function PlayerPage({ video, navigation, onBack, onPlayNext, onRetry, isRetry, autoRetryDelay }) {
  useTitlesMT(); // re-render when list-title translations land (no-op on zh)
  const videoRef = useRef(null);
  const pointerDismissedRef = useRef(false);
  const shakaRef = useRef(null);
  const transferRef = useRef({ bytes: 0, host: '' });
  const [nerdInfo] = useState(() => storage.getSettings().nerdInfo === true);
  const pendingMediaLoads = useRef(0);
  const cdnAutoRef = useRef(null);
  const retryRouteRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [streamFormat, setStreamFormat] = useState({ video: '', audio: '' });
  const probeRequestsRef = useRef(new Set());
  const mountedRef = useRef(true);
  const streamGenerationRef = useRef(0);
  const loadedStreamRef = useRef(null);
  useEffect(() => () => {
    mountedRef.current = false;
    probeRequestsRef.current.forEach(xhr => xhr.abort());
    probeRequestsRef.current.clear();
  }, []);
  const currentTime = videoRef.current?.currentTime || 0;
  const [duration, setDuration] = useState(0);
  const [showControls, setShowControls] = useState(false);
  const [qualities, setQualities] = useState([]);
  const [currentQuality, setCurrentQuality] = useState(80);
  // Effects registered once need the resolved access mode even on unmount.
  const previewRef = useRef(false);
  const [isPreview, setIsPreview] = useState(false);
  const [autoQuality, setAutoQuality] = useState(() => storage.getSettings().quality === 'auto');
  const [showQuality, setShowQuality] = useState(false);
  const [showRelated, setShowRelated] = useState(false);
  const [maskSource, setMaskSource] = useState(null);
  const [maskStatus, setMaskStatus] = useState('off');
  const [danmakus, setDanmakus] = useState([]);
  const danmakuLoaderRef = useRef(null);
  const danmakuEnabledRef = useRef(true);
  // Respect the user's persisted danmaku toggle (设置 → 弹幕) instead of always
  // starting on (thanks @ponymuch, PR #2).
  const [danmakuEnabled, setDanmakuEnabled] = useState(() => storage.getSettings().danmaku !== false);
  danmakuEnabledRef.current = danmakuEnabled;

  // Initialize appearance from storage; in-player danmaku changes apply live.
  const [showDanmakuSettings, setShowDanmakuSettings] = useState(false);
  const [showPlayerSettings, setShowPlayerSettings] = useState(false);
  const [settingsFocusId, setSettingsFocusId] = useState('quality');
  const [danmakuSettings, setDanmakuSettings] = useState(() => storage.getSettings());
  const danmakuScale = danmakuSettings.danmakuScale || 1;
  const [subtitleScale] = useState(() => storage.getSettings().subtitleScale || 1);
  // CC subtitles (player/v2 → data.subtitle.subtitles). subLan null = off.
  // settings.subtitle persists only the on/off preference; the concrete track
  // is re-picked per part (track lists differ video to video).
  const [subTracks, setSubTracks] = useState([]);
  const [subLan, setSubLan] = useState(null);
  const [subCues, setSubCues] = useState(null);
  const subReqRef = useRef(0); // drop stale subtitle-body fetches on switch
  const [videoTitle, setVideoTitle] = useState(video?.title || '');
  // Owner + publish time under the title — the entry item often lacks them
  // (deep link, related card), so the view fetch backfills.
  const [metaOwner, setMetaOwner] = useState(video?.owner?.name || '');
  const [metaPubdate, setMetaPubdate] = useState(video?.pubdate || 0);
  // 创作声明 (argue_info): B站's own disclaimer line — AI 生成内容 / 剧情演绎 /
  // 个人观点 etc. Shown in the controls bar like the official clients do.
  const [argueMsg, setArgueMsg] = useState('');
  // AI 生成声明 (player/v2 arc_aigc) — separate field from argue_info.
  const [aigcMsg, setAigcMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const [buffering, setBuffering] = useState(false);
  const loadingRef = useRef(true);
  loadingRef.current = loading;
  // 播放器是前台重活:开着期间一律不许后台预取来抢主线程和带宽
  // (实测:不关闸时首帧 1850→4185ms)。
  useEffect(() => holdPrefetch(), []);

  const openT = useRef((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now());
  const [loadError, setLoadError] = useState(false);
  const loadErrorRef = useRef(false);
  loadErrorRef.current = loadError;
  const [errorMsg, setErrorMsg] = useState('');
  const [recoverable, setRecoverable] = useState(false);
  const [errorAction, setErrorAction] = useState(0);
  const retryingRef = useRef(false);
  const [ended, setEnded] = useState(false);
  const [relatedVideos, setRelatedVideos] = useState([]);
  const [episodeLimit, setEpisodeLimit] = useState(EPISODE_BATCH);
  const episodeRef = useRef(null);
  // Multi-part (分P) videos: the parts replace 相关推荐 with a 选集 list, and
  // playing one auto-advances to the next part on end (#11).
  const [isMultiP, setIsMultiP] = useState(false);
  const [partsLabel, setPartsLabel] = useState(t('选集'));
  const [partsList, setPartsList] = useState([]); // 选集/合集 items (separate from 相关推荐)
  const partsRef = useRef([]);
  const [adjacentBusy, setAdjacentBusy] = useState(false);
  const [adjacentExhausted, setAdjacentExhausted] = useState(false);
  const adjacentBusyRef = useRef(false);
  // YouTube-style deferred seek (scrub): arrows move a GHOST playhead with a
  // time bubble + videoshot thumbnail; the video only jumps on OK or ~1s after
  // the last press. Held keys are rate-limited; every accepted move stays 10s.
  const [scrubTarget, setScrubTarget] = useState(null); // seconds | null
  const scrubTargetRef = useRef(null);
  const repeatGateRef = useRef(null);
  if (!repeatGateRef.current) repeatGateRef.current = createRemoteRepeat();
  const scrubPreviewTimerRef = useRef(null);
  const [scrubPreviewTarget, setScrubPreviewTarget] = useState(null);
  const scrubTimerRef = useRef(null);
  const [videoshot, setVideoshot] = useState(null); // {images,xLen,yLen,w,h,index}
  // YouTube-style chapters (B站 view_points): [{from,to,content}] — segment
  // ticks on the progress bar + chapter title in the scrub bubble/time row.
  const [chapters, setChapters] = useState([]);
  // YouTube-TV-style end screen: dimmed video + centered "接下来播放" card with
  // an 8s autoplay countdown. OK plays it now; any other key cancels. The
  // embedded controls+panel stay fully reachable (v1.2.2 behavior preserved).
  const [endNextIn, setEndNextIn] = useState(null); // seconds | null
  const relatedRef = useRef([]);
  // Bottom panel: 'related' (相关推荐) | 'up' (UP主投稿) | 'comments' (评论)
  const [panelTab, setPanelTab] = useState('related');
  // 评论 rail (owner: "为什么聊天竖着,评论不这么做"): reading-while-watching
  // content goes in a right rail with the video shrunk — same as the live chat
  // rail. The bottom tab panel keeps the 4-col grids (相关推荐/UP主投稿/选集),
  // which need the width and mean "I'm picking the next video" anyway.
  const [showCommentRail, setShowCommentRail] = useState(false);
  const [upVideos, setUpVideos] = useState([]);
  const [upName, setUpName] = useState('');
  // Comments (评论): a single-column list under its own tab. Lazy-loaded when
  // the tab is first opened; paged like the UP主投稿 list.
  const [comments, setComments] = useState([]);
  // pressControl (defined above loadComments) reaches it through this ref — TDZ.
  const loadCommentsRef = useRef(null);
  const [commentCount, setCommentCount] = useState(0);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const commentPnRef = useRef(1);
  const commentLoadingRef = useRef(false);
  const commentDoneRef = useRef(false);
  // Focus: 'none' | 'controls' | 'quality' | 'tabs' | 'related' (=grid)
  const [focusArea, setFocusArea] = useState('none');
  const [controlFocus] = useState(() => createControlFocus(PRIMARY_CONTROLS.indexOf('play')));
  const [, renderFocusIdx] = useState(PRIMARY_CONTROLS.indexOf('play'));
  const focusIdx = controlFocus.getSnapshot();
  const setFocusIdx = useCallback(value => {
    const next = typeof value === 'function' ? value(controlFocus.getSnapshot()) : value;
    controlFocus.set(next);
    renderFocusIdx(next);
  }, [controlFocus]);
  const controlsTimer = useRef(null);
  const topBarElRef = useRef(null), controlsElRef = useRef(null), progressElRef = useRef(null);
  const shelfGestureUntilRef = useRef(0);
  const shelfWheelRef = useRef({ at: 0, target: 0, direction: 0, delta: 0 });
  const controlsPinnedRef = useRef(false), lastControlRef = useRef('play');
  const [controlsGeometry, setControlsGeometry] = useState({ lift: 190, progressBottom: 104, previewBottom: 220, topBarBottom: 0 });
  const timeUpdateRef = useRef(null);
  const cidRef = useRef(null);
  const dolbyRuntimeRef = useRef(null);
  const videoAidRef = useRef(null);
  const startTimeRef = useRef(Date.now());
  const upMidRef = useRef(null);
  const [ownerMid, setOwnerMid] = useState(video?.owner?.mid || null);
  const follow = useUpFollow(ownerMid, showControls && !loading);
  const authorFollowers = useAuthorFollowers(ownerMid, showControls && !loading,
    `${video?.bvid || video?.aid || video?.epid || ''}:${video?.cid || ''}`);
  const upLoadingRef = useRef(false);
  const upPnRef = useRef(1);
  const upSeenRef = useRef(new Set());

  const pendingSeekRef = useRef(null);

  // Video title and chapter names go through the shared titleMT system at
  // RENDER time (pending → blank, landed → translated, zh UI → passthrough)
  // — no Chinese flash before the swap (owner report).

  // Danmaku MT (non-zh UI + danmaku on): rolling-window translator — the 40s
  // ahead of the playhead is pre-translated every 8s (and on seeks), so items
  // are ready by the time they'd scroll on. See dmTranslate.js.
  const dmMtRef = useRef(null);
  const dmMtActive = getLocale() !== 'zh';
  useEffect(() => {
    if (!dmMtActive || !danmakuEnabled || !danmakus || danmakus.length === 0) {
      dmMtRef.current = null;
      return undefined;
    }
    const tr = createDmTranslator(danmakus, getLocale(), gtxTranslate);
    dmMtRef.current = tr;
    const doTick = () => {
      const v = videoRef.current;
      if (v) tr.tick(v.currentTime).catch(() => {});
    };
    doTick();
    const iv = setInterval(doTick, 8000);
    const v = videoRef.current;
    if (v) v.addEventListener('seeked', doTick);
    return () => {
      tr.stop();
      clearInterval(iv);
      if (v) v.removeEventListener('seeked', doTick);
      dmMtRef.current = null;
    };
  }, [danmakus, danmakuEnabled, dmMtActive]);

  const queueOrApplySeek = useCallback((seekSec) => {
    const target = Math.max(0, Number(seekSec) || 0);
    if (!videoRef.current) return;
    const canSeekNow = Number.isFinite(videoRef.current.duration) && videoRef.current.duration > 0;
    if (canSeekNow) {
      const max = Math.max(0, (videoRef.current.duration || 0) - 0.2);
      videoRef.current.currentTime = Math.min(target, max || target);
      pendingSeekRef.current = null;
      return;
    }
    pendingSeekRef.current = target;
  }, []);

  const flushPendingSeek = useCallback(() => {
    if (pendingSeekRef.current == null || !videoRef.current) return;
    if (!(Number.isFinite(videoRef.current.duration) && videoRef.current.duration > 0)) return;
    const max = Math.max(0, (videoRef.current.duration || 0) - 0.2);
    videoRef.current.currentTime = Math.min(pendingSeekRef.current, max || pendingSeekRef.current);
    pendingSeekRef.current = null;
  }, []);

  // Three stable groups: engagement | transport | comments and settings.
  const loggedIn = !!storage.getAuth()?.SESSDATA;
  const CONTROLS = PRIMARY_CONTROLS;
  const SETTINGS_CONTROLS = [...(isPreview ? [] : ['quality', 'speed']), ...(subTracks.length > 0 ? ['subtitle'] : []), 'danmaku', 'danmakuSettings', ...(follow.available ? ['follow'] : [])];
  const settingsControlsRef = useRef(SETTINGS_CONTROLS);
  settingsControlsRef.current = SETTINGS_CONTROLS;
  const focusedSettingId = SETTINGS_CONTROLS.includes(settingsFocusId) ? settingsFocusId : SETTINGS_CONTROLS[0];
  const adjacent = adjacentAvailability({ video, navigation, cid: cidRef.current || video.cid, parts: partsList, related: relatedVideos });
  const disabledControls = new Set([
    ...(!loggedIn ? ['like', 'coin', 'fav', 'later'] : []),
    ...(!onPlayNext || !adjacent.previous || adjacentBusy ? ['prev'] : []),
    ...(!onPlayNext || !adjacent.next || adjacentBusy || adjacentExhausted ? ['next'] : []),
  ]);
  const disabledControlsRef = useRef(disabledControls);
  disabledControlsRef.current = disabledControls;
  const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  const controlsRef = useRef(CONTROLS);
  controlsRef.current = CONTROLS;

  // Machine translation is offered as a VIRTUAL track ('x-mt') feeding on the
  // zh source track, only when the UI locale itself isn't Chinese — an English
  // UI user gets 关 → 中文轨 → English (translated) → 关.
  // Subtitle bodies are memoized per URL so opening the CC panel can PREFETCH
  // the track before the user even confirms (cleared per part in loadVideo).
  const subBodyCacheRef = useRef(new Map());
  const fetchSubBody = useCallback((url) => {
    const m = subBodyCacheRef.current;
    if (!m.has(url)) {
      m.set(url, getSubtitleBody(url).catch(e => { m.delete(url); throw e; }));
    }
    return m.get(url);
  }, []);

  const selectSubtitle = useCallback((track) => {
    const req = ++subReqRef.current;
    const isActive = () => mountedRef.current && subReqRef.current === req;
    if (!track) { setSubLan(null); setSubCues(null); return; }
    setSubLan(track.lan);
    setSubCues(null);
    fetchSubBody(track.subtitle_url)
      .then(body => {
        if (!isActive()) return;
        const cues = parseSubtitleBody(body);
        // MT track: show NOTHING until translated batches land (a Chinese
        // flash before the swap reads as a bug on non-zh UIs — owner report).
        // Plain tracks show immediately.
        if (track.lan !== 'x-mt') setSubCues(cues);
        if (track.lan === 'x-mt' && cues.length > 0) {
          // Start translating at the playhead so the stretch being WATCHED
          // turns translated after ~one round-trip, not after the whole track.
          const t = videoRef.current ? videoRef.current.currentTime : 0;
          let startIndex = pickCueIndex(cues, t);
          if (startIndex < 0) { startIndex = cues.findIndex(c => c.to > t); if (startIndex < 0) startIndex = 0; }
          translateCues(cues, track.mt, gtxTranslate, `bili_subtr:${cidRef.current || ''}:${track.mt}`, window.localStorage, {
            startIndex,
            isActive,
            onPartial: pc => { if (isActive()) setSubCues(pc); },
          })
            .then(tc => { if (isActive()) setSubCues(tc); })
            .catch(e => {
              if (!isActive()) return;
              console.warn('[subtitle] MT failed, falling back to source:', e?.message || e);
              // Revert to the source cues + label — the button must not claim
              // a translation that isn't (fully) showing.
              setSubLan(track.srcLan); setSubCues(cues);
            });
        }
      })
      .catch(() => { if (isActive()) setSubCues(null); });
  }, [fetchSubBody]);

  const makeMtTrack = useCallback((tracks, loc) => {
    const zh = findZhTrack(tracks);
    if (!zh || loc === 'zh') return null;
    return { lan: 'x-mt', subtitle_url: zh.subtitle_url, mt: loc, srcLan: zh.lan };
  }, []);

  // 倍速 (playback speed): PER-VIDEO only — switching to another video resets
  // to 1x (owner: 切视频不应保留倍速). Options live in a settings subpanel.
  const [showSpeedPanel, setShowSpeedPanel] = useState(false);
  const [currentSpeed, setCurrentSpeed] = useState(1);
  const speedRef = useRef(currentSpeed);
  useEffect(() => { speedRef.current = currentSpeed; }, [currentSpeed]);
  // Primary buttons supply focus targets and dimensions for the like hold ring.
  // Quality, subtitles and speed use settings subpanels outside the moving deck.
  const btnRefs = useRef({});

  // 点赞/投币/收藏 (B站 app style). stat = the video's public counts (view
  // API); rel = MY state on it (relation API). Short-press 点赞 toggles;
  // LONG-PRESS 点赞 (~0.9s, ring animation) = 一键三连. 投币 is one coin per
  // press, max 2, irreversible (B站 rule); 收藏 toggles the default folder.
  const [stat, setStat] = useState({ like: 0, coin: 0, favorite: 0 });
  const [rel, setRel] = useState({ liked: false, coined: 0, faved: false });
  // 稍后再看只有本地态:B站没有"这个视频在不在队列里"的查询接口。
  const [inToView, setInToView] = useState(false);
  const relRef = useRef(rel);
  const relationKnownRef = useRef(false);
  const engagementRevisionRef = useRef(0);
  const engagementPendingRef = useRef(false);
  const [engagementFeedback, setEngagementFeedback] = useState(null);
  const engagementTimerRef = useRef(null);
  const commitRelation = useCallback(next => {
    relRef.current = next;
    setRel(next);
  }, []);
  const holdRef = useRef({ active: false, fired: false, timer: null });
  // Long-press progress OUTLINE: traces the like button's own rounded-rect
  // border (owner: 方块按钮配圆圈丑). {w,h,perim} measured at hold start.
  const [likeRing, setLikeRing] = useState(null);
  const [playerToast, setPlayerToast] = useState('');
  const toastTimerRef = useRef(null);
  const showPlayerToast = useCallback((msg) => {
    if (!mountedRef.current) return;
    setPlayerToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setPlayerToast(''), 2200);
  }, []);
  useEffect(() => () => {
    engagementRevisionRef.current++;
    clearTimeout(engagementTimerRef.current);
    clearTimeout(toastTimerRef.current);
  }, []);

  // 倍速 native mode: webOS's MSE pipeline hard-ignores playbackRate ("TV app
  // spec" per LG), but the NATIVE pipeline (plain src=muxed MP4, no MSE) obeys
  // luna://com.webos.media/setPlayRate — with audio up to 2x (audioOutput).
  // So speed≠1 on TV swaps the stream to B站's html5 durl MP4 (720P/1080P) and
  // drives the rate over the Luna bus; speed=1 swaps back to DASH.
  // Verified on-device 2026-07-22: 1.25/1.5/2.0 all play at true rate.
  const nativeModeRef = useRef(false);
  const speedGenerationRef = useRef(0);
  const nativeSwitchRef = useRef(null);
  const nativeUnloadRef = useRef(null);
  const onWebOS = typeof window !== 'undefined' && !!(window.PalmServiceBridge && window.webOS && window.webOS.service);

  const lunaSetPlayRate = useCallback(async (rate, isActive = () => mountedRef.current) => {
    if (!onWebOS || !isActive()) return false;
    const v = videoRef.current;
    if (!v) return false;
    // mediaId populates shortly after the native pipeline spins up.
    let id = v.mediaId;
    for (let i = 0; i < 20 && !id; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!isActive() || videoRef.current !== v) return false;
      id = v.mediaId;
    }
    if (!id) return false;
    return new Promise((resolve) => {
      let done = false;
      window.webOS.service.request('luna://com.webos.media', {
        method: 'setPlayRate',
        parameters: { mediaId: id, playRate: rate, audioOutput: true },
        onSuccess: (r) => { if (!done) { done = true; resolve(!!r.returnValue); } },
        onFailure: () => { if (!done) { done = true; resolve(false); } },
      });
      setTimeout(() => { if (!done) { done = true; resolve(false); } }, 3000);
    });
  }, [onWebOS]);

  const enterNativeSpeed = useCallback(async (s, generation) => {
    const v = videoRef.current;
    if (!v || !cidRef.current) return false;
    const player = shakaRef.current;
    const isActive = () => mountedRef.current && generation === speedGenerationRef.current && videoRef.current === v;
    nativeSwitchRef.current = generation;
    try {
      const res = await getHtml5PlayUrl(video, cidRef.current);
      if (!isActive()) return null;
      const durl = res?.data?.durl && res.data.durl[0] && res.data.durl[0].url;
      if (!durl) throw new Error('no durl (html5 playurl)');
      // All speed intents during one DASH unload share its original playback
      // position/state. Reading currentTime after unload would lose that state.
      let transition = nativeUnloadRef.current;
      if (!transition) {
        transition = { pos: v.currentTime || 0, wasPaused: v.paused, promise: null };
        nativeUnloadRef.current = transition;
        transition.promise = Promise.resolve().then(() => player?.unload()).catch(() => {});
      }
      // Reusing an unload still supersedes any intervening 1x/quality intent.
      streamGenerationRef.current++;
      nativeModeRef.current = true;
      await transition.promise;
      if (!isActive()) return null;
      v.src = proxyImgRaw(durl);
      pendingSeekRef.current = transition.pos > 1 ? transition.pos : null; // flushed on loadedmetadata
      transition.attached = true;
      if (!transition.wasPaused) {
        const p = v.play();
        if (p && p.catch) p.catch(() => {});
      }
      setLoading(false); setBuffering(false);
      const ok = await lunaSetPlayRate(s, isActive);
      if (!isActive()) return null;
      if (!ok) console.warn('[speed] setPlayRate declined');
      return true;
    } catch (e) {
      if (!isActive()) return null;
      console.warn('[speed] native switch failed:', e?.message || e);
      return false;
    } finally {
      if (nativeSwitchRef.current === generation) nativeSwitchRef.current = null;
    }
  }, [video, lunaSetPlayRate]);

  // CC selection panel (same interaction as the quality panel): 关 / each real
  // track / the machine-translated virtual track. Selection persists on/off so
  // the next video auto-enables.
  const [showSubPanel, setShowSubPanel] = useState(false);
  const subOptions = React.useMemo(() => {
    if (subTracks.length === 0) return [];
    const opts = [{ key: 'off', label: t('关') }]
      .concat(subTracks.map(s => ({ key: s.lan, label: t(subtitleLanName(s.lan, s.lan_doc)) })));
    if (makeMtTrack(subTracks, getLocale())) opts.push({ key: 'x-mt', label: t(mtLanName(getLocale())) });
    return opts;
  }, [subTracks, makeMtTrack]);

  const applySubOption = useCallback((opt) => {
    if (!opt) return;
    if (opt.key === 'off') selectSubtitle(null);
    else if (opt.key === 'x-mt') selectSubtitle(makeMtTrack(subTracks, getLocale()));
    else selectSubtitle(subTracks.find(s => s.lan === opt.key) || null);
    // Remember WHICH language, not just on/off — restoring tracks[0] on the
    // next video picks a random language ("chose English, got Arabic" bug).
    // 'off' keeps the last lan so re-enabling restores it.
    storage.setSettings({
      ...storage.getSettings(),
      subtitle: opt.key !== 'off',
      ...(opt.key !== 'off' ? { subtitleLan: opt.key } : {}),
    });
  }, [subTracks, selectSubtitle, makeMtTrack]);

  // Initialize Shaka Player
  useEffect(() => {
    let mounted = true, player = null;
    const report = startPlaybackReport(storage.getSettings().cdnRoute, isRetry);
    const trace = createStartupTrace(startup => report({ startup }), { start: openT.current });
    const media = videoRef.current;
    let extras = [], firstFrame = false;
    const onFirstFrame = () => {
      if (!mounted || firstFrame) return;
      firstFrame = true;
      const startupMs = Math.round(perfNow() - openT.current);
      mark('player-first-frame', startupMs);
      trace.point('data', media);
      report({ startupMs });
      const pending = extras; extras = [];
      pending.forEach(fn => fn());
    };
    const afterFirstFrame = fn => {
      if (!mounted) return;
      if (firstFrame || media.readyState >= 2) { onFirstFrame(); fn(); }
      else extras.push(fn);
    };
    const onMetadata = () => trace.point('metadata', media);
    const onPlaying = () => trace.point('playing');
    media.addEventListener('loadedmetadata', onMetadata);
    media.addEventListener('playing', onPlaying);
    media.addEventListener('loadeddata', onFirstFrame);
    const failPlayback = (category, code) => {
      if (!mounted || loadingRef.current || pendingMediaLoads.current || loadErrorRef.current) return;
      loadErrorRef.current = true; // duplicate events must not restart recovery
      logErr('playback-error', 'category=' + category + ' code=' + code + ' position=' + Math.floor(media.currentTime || 0));
      media.pause();
      setBuffering(false);
      setErrorMsg(category === 1 ? t('播放暂时中断，请检查网络或切换线路') : t('播放暂时中断，请重试播放'));
      setRecoverable(true);
      setLoadError(true);
      castReportState({ playState: 'error', error: 'media-' + category + '-' + code }).catch(() => {});
    };
    const onNativeError = () => {
      // Shaka owns MSE errors; the HTML5 speed path has no Shaka stream.
      if (nativeModeRef.current && media.error?.code >= 2) failPlayback(media.error.code === 2 ? 1 : 3, media.error.code);
    };
    media.addEventListener('error', onNativeError);
    const infoStart = perfNow();
    const infoTask = !(video?.isBangumi || video?.epid || video?.seasonId)
      ? trace.measure('view', () => getVideoInfo(video)).then(value => ({ value }), error => ({ error })) : null;
    async function init() {
      const _tShakaImp = perfNow();
      let supported = false;
      await trace.measure('engine', async () => {
        const shaka = await import('shaka-player');
        if (!mounted) return;
        shaka.polyfill.installAll();
        supported = shaka.Player.isBrowserSupported();
        if (supported) player = new shaka.Player();
      });
      if (!mounted) return;
      mark('po-shaka-import', perfNow() - _tShakaImp);
      if (!supported) {
        // Older webOS engines may lack MSE/EME — surface it instead of a
        // silent black screen / endless spinner.
        setLoading(false);
        trace.fail();
        setErrorMsg(t('当前设备不支持视频播放(浏览器内核过旧)'));
        setLoadError(true);
        return;
      }
      await trace.measure('attach', () => player.attach(videoRef.current));
      if (!mounted) return;
      shakaRef.current = player;
      if (typeof window !== 'undefined') window.__shakaPlayer = player; // test hook (speed diag)

      // Resilience: more retries + longer timeouts so a flaky segment fetch is
      // retried instead of fataling the whole playback (TV CDN is unreliable).
      player.configure({
        // ABR off: the app has an explicit quality selector, so don't let
        // Shaka silently downgrade bitrate mid-playback on bandwidth wobble.
        abr: { enabled: false },
        // PR #17: panel width is not a decoder limit (3996/4096-wide cinema).
        // MSE capability checks and same-quality decoder fallback remain active.
        ignoreHardwareResolution: true,
        // No exponential backoff: keep retries for reliability but a flat,
        // short delay so a transient failure doesn't add seconds of dead wait
        // (an aggressive backoff here added ~7.5s to every load).
        manifest: { retryParameters: { maxAttempts: 4, baseDelay: 150, backoffFactor: 1, timeout: 15000 } },
        streaming: {
          retryParameters: { maxAttempts: 6, baseDelay: 200, backoffFactor: 1, fuzzFactor: 0.5, timeout: 20000, connectionTimeout: 5000, stallTimeout: 5000 },
          bufferingGoal: 30,
          rebufferingGoal: 2,
        },
      });

      // Load-time errors belong to loadDash's codec/audio fallback ladder.
      // Once playback has started, a fatal decoder error can pause the media,
      // making the stall watchdog inactive. Remount through the bounded retry
      // UI instead of calling retryStreaming forever on a broken decoder.
      player.addEventListener('error', (e) => {
        const err = e.detail;
        if (!mounted) return;
        if (dolbyRuntimeRef.current?.handleError(err)) { err.handled = true; return; }
        if (loadingRef.current || pendingMediaLoads.current || loadErrorRef.current) return;
        if (err?.severity === 2 && (err.category === 1 || err.category === 3)) {
          failPlayback(err.category, err.code);
          err.handled = true;
        } else if (err?.category === 1) {
          countPlaybackEvent('retries', media);
          try { player.retryStreaming(); } catch {}
        }
      });

      // Rewrite all media/segment URLs through the local proxy (TV) or Mac
      // proxy. Registered once here — not per load — so retries don't stack
      // duplicate filters.
      // 改写**每一个** URI,不只 uris[0]:Shaka 重试时会轮到备用 BaseURL,
      // 以前它们没走代理、被电视浏览器直连 CDN(没 Referer),等于失败转移
      // 形同虚设(#29)。拉黑的 host 直接剔掉(至少留一个)。
      const ne = player.getNetworkingEngine();
      const dolbyRuntime = createDolbyRuntime();
      dolbyRuntimeRef.current = dolbyRuntime;
      window.__dolbyRuntime = () => dolbyRuntime.snapshot();
      cdnAutoRef.current = createAutoCdnRouter({
        getRoute: () => storage.getSettings().cdnRoute,
        proxyBase: mediaProxyBase,
        canProbe: () => {
          const v = videoRef.current;
          return !loadingRef.current && !loadErrorRef.current && !nativeModeRef.current &&
            v && v.readyState >= 2 && v.currentTime > 0 && !v.seeking && !v.ended &&
            (v.paused || bufferedAhead(v) >= 15);
        },
      });
      player.addEventListener('segmentappended', e => trace.append(e.contentType, media));
      ne.registerRequestFilter((type, request, context) => {
        dolbyRuntime.request(type, request, context);
        const proxyBase = mediaProxyBase();
        // Shaka can reuse proxied URIs; audio/video keep their own signed paths.
        let urls = request.uris.map(u => u?.startsWith(proxyBase + '/proxy/')
          ? 'https://' + u.slice((proxyBase + '/proxy/').length) : u);
        if (type === 1) urls = cdnAutoRef.current?.order(urls) || urls;
        const kept = [];
        for (const u of urls) {
          if (!u || !u.startsWith('http') || u.startsWith(proxyBase)) { kept.push(u); continue; }
          let x;
          try { x = new URL(u); } catch { kept.push(u); continue; }
          kept.push(`${proxyBase}/proxy/${x.host}${x.pathname}${x.search}`);
        }
        const alive = kept.filter(u => !isBanned(cdnHostOf(u)));
        request.uris = alive.length ? alive : kept;
        if (type === 1) {
          const retry = retryRouteRef.current;
          if (retry) request.uris = applyDeniedRouting(request.uris, retry);
          trace.request(request);
        }
      });
      ne.addEventListener('retry', e => {
        const error = e.error || e.detail?.error;
        trace.retry(error);
        onShakaRetry(e);
        cdnAutoRef.current?.failed(cdnHostOf(error?.data?.[0]));
      });
      ne.registerResponseFilter((type, response, context) => {
        if (type === 1) {
          transferRef.current.bytes += response.data?.byteLength || 0;
          transferRef.current.host = cdnHostOf(response.uri || response.originalUri);
        }
        dolbyRuntime.response(type, response, context);
        if (type === 1) {
          trace.response(response, context);
          if (mounted) report({ host: cdnHostOf(response.uri || response.originalUri) });
        }
      });

      if (mounted) loadVideo(player, () => mounted, infoTask, infoStart, afterFirstFrame, trace);
    }
    init().catch(err => {
      if (!mounted) return;
      trace.fail();
      console.error('Player initialization failed:', err?.message || err);
      setLoading(false); setLoadError(true);
      setRecoverable(isNetworkFailure(err));
    });
    return () => {
      mounted = false;
      extras = [];
      trace.dispose();
      danmakuLoaderRef.current?.dispose(); danmakuLoaderRef.current = null;
      delete window.__danmakuStats;
      media.removeEventListener('loadedmetadata', onMetadata);
      media.removeEventListener('playing', onPlaying);
      media.removeEventListener('loadeddata', onFirstFrame);
      media.removeEventListener('error', onNativeError);
      cdnAutoRef.current?.dispose(); cdnAutoRef.current = null;
      dolbyRuntimeRef.current?.begin(null); dolbyRuntimeRef.current = null;
      delete window.__dolbyRuntime;
      player?.destroy();
      if (window.__shakaPlayer === player) delete window.__shakaPlayer;
    };
  }, []);

  const loadVideo = useCallback(async (player, isActive, infoTask, infoStart, afterFirstFrame, trace) => {
    const cancelled = err => !isActive() || err?.code === 7000 || err?.code === 7001;
    const activeResult = async promise => {
      const result = await promise;
      if (!isActive()) throw Object.assign(new Error('Load cancelled'), { code: 7000 });
      return result;
    };
    const isBangumi = !!(video?.isBangumi || video?.epid || video?.seasonId);
    if (!video?.bvid && !video?.aid && !isBangumi) { trace.fail(); return; }
    setLoading(true);
    setBuffering(false);
    cdnAutoRef.current?.setSource(null);
    retryRouteRef.current = null;
    setLoadError(false);
    nativeModeRef.current = false;
    setCurrentSpeed(1);            // 倍速 is per-video, never carried over
    setShowSpeedPanel(false);
    castReportState({ playState: 'loading' }).catch(() => {});
    try {
      let cid = video.cid;
      let resumeProgress = video.resumeMode === 'none' ? 0 : (video.progress || 0); // seconds
      let epid = positiveId(video.epid);
      // One season response per playback, shared by startup and the episode
      // shelf. With both IDs supplied, defer the lookup until after first frame.
      let seasonRequest;
      const readSeason = () => {
        if (!seasonRequest) {
          seasonRequest = trace.measure('view', () => getBangumiInfo({ epid, seasonId: video.seasonId, followedSeries: video.followedSeries })).then(info => {
            const season = info?.result || info?.data;
            if (info?.code !== 0 || !Array.isArray(season?.episodes)) throw new Error('No season episodes');
            return season;
          });
        }
        return activeResult(seasonRequest);
      };
      let ownerMid = video.owner?.mid || null;
      let playerMeta = null, playerMetaCid = null, initialPlay = null, initialCid = null;
      let replyCount = video.stat?.reply || 0;   // 评论数打底(见下面的 setCommentCount)
      let ownerName = video.owner?.name || '';

      if (isBangumi) {
        if (!epid && !video.seasonId) throw new Error('Missing episode or season ID');
        let episodeAid = video.aid || null, episodeLabel = video.episodeLabel, remote = video.remote;
        if (!cid || !epid) {
          try {
            const season = await readSeason();
            // Only a season-level selection may default to its first episode.
            // An explicit episode can be a special absent from the main list.
            const eps = season.episodes;
            const follow = video.followedSeries && video.resumeMode === 'auto' && !epid && !cid
              ? resolveFollowedEpisode(season, season.user_status, storage.getSeriesProgress(video)) : null;
            if (follow) {
              resumeProgress = follow.progress;
              remote = seriesPositionKey(season.user_status);
            }
            const ep = follow ? follow.episode : epid ? eps.find(e => episodeId(e) === epid)
              : cid ? eps.find(e => episodeId(e) && positiveId(e.cid) === Number(cid)) : eps.find(episodeId);
            if (ep) {
              epid = episodeId(ep);
              episodeLabel = ep.title;
              cid = cid || positiveId(ep.cid);
              episodeAid = positiveId(ep.aid) || episodeAid;
            }
            if (!video.title && season.season_title) setVideoTitle(season.season_title);
          } catch (e) {
            if (cancelled(e) || !epid) throw e;
            // An explicit ep_id can still be used without cid.
          }
        }
        if (!epid) throw new Error('No matching episode');
        episodeRef.current = { epid, cid, aid: episodeAid, episodeLabel, remote };
        videoAidRef.current = episodeAid;
      }
      // UGC: always fetch the view so we have the 分P page list + aid (needed
      // for 选集 and 续播), the title and the owner.
      let ugcPages = [];
      let ugcSeason = null;
      let ugcViewPic = video.pic || '';
      let ugcViewPubdate = video.pubdate || 0;
      if (!isBangumi) {
        const result = await activeResult(infoTask);
        if (result.error) throw result.error;
        const info = result.value;
        mark('po-info', perfNow() - infoStart);
        const d = info?.data || {};
        // view 挂了且兜底也没补出 cid(client.js 里有 pagelist 兜底)——
        // 用对症提示立刻报错,别拖到 playurl 那里报一个 cid 缺失的怪错。
        if (info && info.code !== 0 && !d.cid && !cid) {
          throw new Error(apiErrorHint(info.code, { loggedIn: !!storage.getAuth()?.SESSDATA })
            || ('view code=' + info.code));
        }
        ugcPages = d.pages || [];
        ugcSeason = d.ugc_season || null; // UGC 合集 (multi-video series)
        videoAidRef.current = d.aid || video.aid || null;
        // 点赞/投币/收藏 counts + my own state on this video (button回显).
        setStat({
          like: (d.stat && d.stat.like) || 0,
          coin: (d.stat && d.stat.coin) || 0,
          favorite: (d.stat && d.stat.favorite) || 0,
        });
        commitRelation({ liked: false, coined: 0, faved: false });
        relationKnownRef.current = false;
        // 换视频要清掉稍后再看的本地态 —— 它是"这次会话里我按过没有",
        // 不是服务端回显(B站没有单视频查询接口),跟着视频走才不会串。
        setInToView(false);
        if (d.aid && storage.getAuth()?.SESSDATA) {
          // Capture before scheduling: a late first-frame task or retry must
          // not overwrite an explicit action performed in the meantime.
          const revision = engagementRevisionRef.current;
          const current = () => isActive() && revision === engagementRevisionRef.current && !engagementPendingRef.current;
          const fetchRel = attempt => current() && getVideoRelation(d.aid).then(r => {
            if (!current()) return;
            if (r?.code !== 0 || !r.data) throw new Error('relation unavailable');
            commitRelation(engagementRelation(r.data));
            relationKnownRef.current = true;
          }).catch(() => { if (current() && attempt < 1) setTimeout(() => fetchRel(attempt + 1), 1500); });
          afterFirstFrame(() => fetchRel(0));
        }
        if (d.title) setVideoTitle(d.title);
        if (d.owner) {
          ownerMid = ownerMid || d.owner.mid;
          replyCount = (d.stat && d.stat.reply) || replyCount;
          ownerName = ownerName || d.owner.name;
          if (d.owner.name) setMetaOwner(d.owner.name);
        }
        if (d.pic) ugcViewPic = d.pic;
        if (d.pubdate) { ugcViewPubdate = d.pubdate; setMetaPubdate(d.pubdate); }
        setArgueMsg((d.argue_info && d.argue_info.argue_msg) || '');
        setAigcMsg(''); // reset per video; player/v2 below repopulates
        // Cast can hand us an aid-only video (no bvid). Backfill bvid from the
        // view response so heartbeat/related (which key on bvid) keep working.
        if (!video.bvid && d.bvid) video.bvid = d.bvid;
        if (!cid) cid = d.cid;
        // The initial part usually is the resumed part. Fetch its stream in
        // parallel with resume metadata; discard it if resume selects another
        // cid. Rejections are handled here so cancellation never leaks one.
        if (cid) {
          initialCid = cid;
          initialPlay = trace.measure('url', () => getPlayUrl(video, cid, requestedQuality(storage.getSettings().quality)))
            .then(value => ({ value }), error => ({ error }));
        }
        // 续播: casual opens (resumeMode 'auto', see playIntent.js) resume at the
        // part and offset where the user last left off (player v2 last_play_*).
        // 'at' (history/cast) already carries progress; 'none' (选集/连播) starts at 0.
        if (video.resumeMode === 'auto' && d.aid && cid) {
          try {
            playerMetaCid = cid;
            const pv = await activeResult(trace.measure('resume', () => getPlayerV2(d.aid, cid)));
            playerMeta = pv?.code === 0 ? pv : null;
            const lc = pv?.data?.last_play_cid;
            const lt = pv?.data?.last_play_time; // ms
            if (lc && ugcPages.some(p => p.cid === lc)) {
              cid = lc;
              if (lt != null && Number.isFinite(Number(lt))) resumeProgress = Math.max(0, Number(lt) / 1000);
            }
          } catch {}
        }
      }
      if (video.resumeMode === 'auto') {
        const recent = storage.getRecentProgress(video.bvid);
        const samePart = recent && String(recent.cid) === String(cid);
        const validPart = samePart || (!isBangumi && recent && ugcPages.some(p => String(p.cid) === String(recent.cid)));
        if (validPart) {
          cid = recent.cid;
          resumeProgress = recent.progress >= recent.duration ? 0 : recent.progress;
        }
      }
      if (!isBangumi && !cid) throw new Error('No cid for video');
      if (!isActive()) return;
      cidRef.current = cid;
      // Chapters (view_points) for the FINAL cid — best effort. (The resume
      // lookup above may fetch player/v2 for the pre-jump cid, whose chapter
      // list would be the wrong part's.)
      setChapters([]);
      setSubTracks([]);
      setMaskSource(null);
      selectSubtitle(null); // also bumps subReqRef → orphans in-flight bodies
      subBodyCacheRef.current = new Map(); // bodies are per-cid
      if (!isBangumi && videoAidRef.current) {
        afterFirstFrame(() => (playerMeta && playerMetaCid === cid
          ? Promise.resolve(playerMeta) : getPlayerV2(videoAidRef.current, cid)).then(pv => {
          if (!isActive()) return;
          const mask = pv?.data?.dm_mask;
          if (mask && String(mask.cid) === String(cid)) setMaskSource(mask);
          const vp = pv?.data?.view_points;
          if (Array.isArray(vp)) {
            const ch = vp
              .filter(p => p && p.content && p.to > p.from)
              .map(p => ({ from: p.from, to: p.to, content: String(p.content).slice(0, 40) }))
              .sort((a, b) => a.from - b.from);
            if (ch.length > 0) setChapters(ch); // names translate via titleMT at render
          }
          // AI 生成声明 rides the same response. Shape undocumented — log the
          // raw object once so a real specimen can calibrate pickAigcText.
          if (pv?.data?.arc_aigc) {
            console.info('[aigc] arc_aigc specimen:', JSON.stringify(pv.data.arc_aigc).slice(0, 300));
            setAigcMsg(pickAigcText(pv.data.arc_aigc));
          }
          // CC tracks ride the same response (human tracks first, then ai-zh).
          const st = pv?.data?.subtitle?.subtitles;
          if (Array.isArray(st)) {
            const tracks = st.filter(s => s && s.lan && s.subtitle_url);
            if (tracks.length > 0) {
              setSubTracks(tracks);
              // Re-enable automatically if the user had CC on last time,
              // restoring the REMEMBERED language — track order is arbitrary
              // per video, so tracks[0] alone lands on a random language.
              // No saved-language match → MT track, then zh, then first.
              const st2 = storage.getSettings();
              if (st2.subtitle) {
                const saved = st2.subtitleLan;
                const pick = saved === 'x-mt' ? makeMtTrack(tracks, getLocale())
                  : matchTrackByLan(tracks, saved);
                selectSubtitle(pick || makeMtTrack(tracks, getLocale())
                  || findZhTrack(tracks) || tracks[0]);
              }
            }
          }
        }).catch(() => {}));
      }
      // Seek-preview sprites (YouTube-style scrub thumbnails) — best effort.
      setVideoshot(null);
      if (!isBangumi && (video.bvid || video.aid)) {
        afterFirstFrame(() => getVideoshot(video.bvid, cid).then(r => {
          if (!isActive()) return;
          const d2 = r?.data;
          if (d2 && Array.isArray(d2.image) && d2.image.length > 0) {
            setVideoshot({
              images: d2.image.map(u => (u.startsWith('//') ? 'https:' + u : u)),
              xLen: d2.img_x_len || 10, yLen: d2.img_y_len || 10,
              w: d2.img_x_size || 160, h: d2.img_y_size || 90,
              index: Array.isArray(d2.index) ? d2.index : null,
            });
          }
        }).catch(() => {}));
      }
      // Reset the "UP主投稿" tab (regular videos only).
      upMidRef.current = isBangumi ? null : ownerMid;
      setOwnerMid(isBangumi ? null : ownerMid);
      upPnRef.current = 1;
      upSeenRef.current = new Set();
      setUpVideos([]);
      setUpName(isBangumi ? '' : (ownerName || ''));
      // Reset the "评论" tab for the new video.
      commentPnRef.current = 1;
      commentDoneRef.current = false;
      setComments([]);
      // 评论数用视频信息里的 stat.reply 打底 —— 这份数据打开播放器时就拿到了,
      // 原来清零后非要等用户点开评论、加载完第一页才显示,按钮上一直是光秃秃的
      // 「评论」(owner 2026-08-31:"不够友好")。评论接口回来后再以 page.count
      // 为准(两者偶有出入)。
      setCommentCount(replyCount);
      setCommentsLoading(false);
      setPanelTab('related');

      const settings = storage.getSettings();
      let loaded = false;
      let lastErr = null;
      // Try the requested/default tier and its supported codec/audio variants,
      // then descend only through the lower quality ids actually supplied.
      // Preserve HDR/4K tiers on the way down (#11); re-fetch once for fresh CDN URLs.
      const qualityLadder = [null];
      const deniedHosts = new Set();
      for (let rung = 0; rung < qualityLadder.length && !loaded; rung++) {
        const fallbackQn = qualityLadder[rung];
        for (let attempt = 0; attempt < 2 && !loaded; attempt++) {
          try {
            if (!isActive()) return;
            let dash, meta, wantQn;
            if (isBangumi) {
              // Request the full ladder so HDR/4K reps are present; pick the
              // top rep by default, or the forced fallback quality.
              const res = await activeResult(trace.measure('url', () => getBangumiPlayUrl({ epid, cid }, fallbackQn || requestedQuality(settings.quality))));
              const hint = apiErrorHint(playurlErrorCode(res), { loggedIn: !!storage.getAuth()?.SESSDATA });
              if (hint) { trace.fail(); setLoading(false); setErrorMsg(hint); setLoadError(true); return; }
              meta = res?.result || res?.data;
              dash = meta?.dash;
              const clip = pgcPreviewUrl(res);
              if (clip) {
                // Only the supplied excerpt is playable. It has its own timeline
                // and no quality ladder, independent of the full episode.
                previewRef.current = true;
                setIsPreview(true);
                resumeProgress = 0;
                pendingSeekRef.current = null;
                await activeResult(player.unload(false));
                nativeModeRef.current = true;
                videoRef.current.src = proxyMediaUrl(clip, mediaProxyBase());
                setStreamFormat({ video: QUALITY_MAP[meta.quality] || '', audio: '' });
                loaded = true;
                break;
              }
              if (!dash) throw new Error('No DASH stream (bangumi — region/VIP locked?)');
              wantQn = fallbackQn != null ? fallbackQn
                : (settings.quality === 'auto' ? undefined : settings.quality);
            } else {
              // Pass the whole `video` so a cast-initiated, aid-only payload
              // still resolves via getPlayUrl's object overload.
              const _tPu = perfNow();
              let res;
              if (initialPlay && initialCid === cid && rung === 0 && attempt === 0) {
                const result = await activeResult(initialPlay);
                if (result.error) throw result.error;
                res = result.value;
              } else {
                res = await activeResult(trace.measure('url', () => getPlayUrl(video, cid, fallbackQn || requestedQuality(settings.quality))));
              }
              initialPlay = null;
              mark('po-playurl', perfNow() - _tPu);
              // 取流被拒时,把**能照着做的话**摆到用户面前(issue #20/#23:
              // 两位用户都只看到一句"视频加载失败",不知道是风控、更不知道
              // 登录通常就能解决)。
              if (res && playurlErrorCode(res) !== 0) {
                const hint = apiErrorHint(playurlErrorCode(res), { loggedIn: !!storage.getAuth()?.SESSDATA });
                if (hint) {
                  trace.fail();
                  setLoading(false);
                  setErrorMsg(hint);
                  setLoadError(true);
                  return;
                }
              }
              meta = res?.data;
              dash = meta?.dash;
              if (!dash) throw new Error('No DASH stream in playurl (DRM/bangumi?)');
              // Auto asks for the full ladder and selects the highest supported
              // representation. Manual startup respects the server's served tier.
              wantQn = fallbackQn != null ? fallbackQn : (settings.quality === 'auto' ? undefined : (meta?.quality || undefined));
            }

            // Same-qn codec/audio attempts run inside loadDash. Only descend
            // through qualities actually present; never retry a higher tier.
            if (rung === 0 && qualityLadder.length === 1) {
              const ceiling = Number(wantQn) || Math.max(...dash.video.map(rep => Number(rep.id)));
              qualityLadder.push(...Array.from(new Set(dash.video.map(rep => Number(rep.id))))
                .filter(qn => Number.isFinite(qn) && qn < ceiling).sort((a, b) => b - a));
            }
            setQualities([{ qn: 'auto', label: t('自动 · 最高可用') }, ...(meta?.accept_quality || []).map(q => ({ qn: q, label: QUALITY_MAP[q] || `${q}` }))]);
            // Normalize once for BOTH decoder load and the deferred seek below.
            // Reapplying the raw saved value used to jump completed videos back
            // to their ending immediately after loading them from zero.
            resumeProgress = resumePosition(resumeProgress, dash.duration);
            const _tLoad = perfNow();
            await activeResult(loadDash(player, dash, wantQn, resumeProgress, isActive, trace, { retryError: attempt === 1 ? lastErr : null, deniedHosts, refreshOnDenial: attempt === 0 }));
            mark('po-shaka', perfNow() - _tLoad);
            if (rung > 0) console.warn('[loadVideo] fell back to qn=' + fallbackQn + ' (top rep failed to load/decode)');
            loaded = true;
          } catch (e) {
            if (cancelled(e)) return;
            if (previewRef.current) throw e;
            // CDN failures have already used Shaka's segment retries. Changing
            // quality cannot repair a disconnected network.
            if (attempt === 1 && e?.category !== 3 && e?.category !== 4) throw e;
            lastErr = e;
            console.warn('[loadVideo] rung ' + rung + ' attempt ' + (attempt + 1) + ' failed:', e?.message || e);
            const isLast = rung === qualityLadder.length - 1 && attempt === 1;
            if (!isLast) await new Promise(r => setTimeout(r, 600));
          }
        }
      }
      if (!loaded) throw lastErr || new Error('Playback load failed');

      // load(mpdUrl, resumeAt) already started playback at the saved offset.
      // For a cast-initiated resume, also queue the seek through
      // queueOrApplySeek so it still lands if duration isn't ready yet.
      if (resumeProgress > 0) {
        queueOrApplySeek(resumeProgress);
      }

      if (previewRef.current) {
        await activeResult(videoRef.current.play());
        showPlayerToast(t('当前为试看片段'));
      } else {
        selectBestVariant(player);
        videoRef.current.play();
      }
      setPlaying(true);
      setLoading(false);
      castReportState({ playState: 'playing' }).catch(() => {});

      let finishing = false, removedFromToView = false;
      videoRef.current.addEventListener('ended', async () => {
        if (!isActive() || finishing) return;
        finishing = true;
        // A deliberate transport action already owns the next destination.
        // EOS still records completion and shows the end controls, but must
        // not launch a second page request, repeat, or related countdown.
        const manualPending = adjacentBusyRef.current;
        let ownsAdjacentLock = false;
        try {
          setPlaying(false);
          setEndNextIn(null);
          castReportState({ playState: 'end' }).catch(() => {});
          const media = videoRef.current;
          const completedAt = Number.isFinite(media?.duration) && media.duration > 0 ? media.duration : media?.currentTime;
          if (!previewRef.current && video.bvid && cidRef.current && completedAt > 0) {
            storage.setProgress(video.bvid, completedAt, completedAt, cidRef.current);
            reportHeartbeat(video.bvid, cidRef.current, completedAt, (Date.now() - startTimeRef.current) / 1000);
          }
          if (!previewRef.current && video.followMid) storage.setSeriesProgress(video, episodeRef.current, completedAt, completedAt);
          // 看完自动移出稍后再看(设置项,默认关)。只对**从稍后再看点开**的视频生效
          // ——否则会对着从没进过队列的视频白发一个删除请求。
          if (!previewRef.current && !removedFromToView && video?.fromToView && storage.getSettings().toviewAutoRemove) {
            const aid = videoAidRef.current || video?.aid;
            if (aid) {
              removedFromToView = true;
              delToView(aid).then(() => {
                window.dispatchEvent(new CustomEvent('toview-changed', { detail: { aid, added: false } }));
              }).catch(() => {});
            }
          }
          // PR #42 identified the missing playlist/part gate. Repeat is opt-in;
          // turning autoplay off must continue to mean stop (#27/#41).
          const mode = manualPending || previewRef.current ? 'stop' : getPlaybackMode(storage.getSettings());
          if (mode === 'repeat') {
            try {
              const v = videoRef.current;
              v.currentTime = 0;
              await v.play();
              if (!isActive()) return;

              setEnded(false);
              setPlaying(true);
              return;
            } catch {
              if (!isActive()) return;
              showPlayerToast(t('循环播放失败，可手动重播'));
            }
          }
          // Multi-part (分P) auto-advance: play the next part of THIS video before
          // anything else, so a 66-讲 series plays straight through (#11).
          // Order-play (收藏夹顺序播放, #11): a favorites playlist takes PRIORITY
          // over 分P/合集 auto-advance — when the user is playing their favorites
          // folder in order and one item happens to be a single part of a multi-P
          // video, finishing it should move to the next FAVORITE, not binge the
          // other 65 parts (per @ZMonsterror's request).
          const pl = video?.playlist;
          let playlistFailed = false;
          if (mode === 'next' && pl && onPlayNext) {
            // Share the manual transport gate while the automatic next-page
            // request is unresolved. A later OK/pointer press cannot race it.
            adjacentBusyRef.current = true;
            setAdjacentBusy(true);
            ownsAdjacentLock = true;
            try {
              const next = await nextPlaylistItem(video, getLibraryPage);
              if (!isActive()) return;
              if (next && getPlaybackMode(storage.getSettings()) === 'next') { onPlayNext(playAdvance(next)); return; }
            } catch {
              if (!isActive()) return;
              playlistFailed = true;
              showPlayerToast(t('连播列表加载失败，请返回列表重试'));
            }
          }
          // Multi-part (分P/合集) auto-advance: play the next part of THIS video
          // (only when not inside a favorites playlist).
          const parts = partsRef.current;
          if (mode === 'next' && !pl && parts.length > 1 && onPlayNext) {
            const pi = parts.findIndex(p => isBangumi ? p.epid === epid : p.cid === cidRef.current);
            if (pi >= 0 && pi + 1 < parts.length) {
              onPlayNext(playAdvance({ ...parts[pi + 1] }));
              return;
            }
          }
          // Land back on the NORMAL player page (controls pinned + panel open)
          // instead of a modal end screen — the old overlay trapped the D-pad in
          // its grid, so 重播/选集/画质 were unreachable after playback finished.
          setEnded(true);
          setShowControls(true);
          setShowRelated(true);
          setPanelTab('related');
          setFocusArea('related');
          setFocusIdx(0);
          // YouTube-style autoplay next — 可在设置里关 (#27):关了就停在推荐列表等手动选。
          if (!isBangumi && mode === 'next' && !playlistFailed && relatedRef.current.length > 0 && getPlaybackMode(storage.getSettings()) === 'next') setEndNextIn(10);
        } finally {
          if (ownsAdjacentLock) {
            adjacentBusyRef.current = false;
            if (isActive()) setAdjacentBusy(false);
          }
          finishing = false;
        }
      });

      afterFirstFrame(() => {
        if (!isActive()) return;
        danmakuLoaderRef.current?.dispose();
        const loader = createDanmakuSegments({
          fetchSegment: segment => getDanmakuSegment(cid, segment),
          fetchFallback: () => getDanmaku(cid),
          onItems: items => { if (isActive()) setDanmakus(items); },
        });
        danmakuLoaderRef.current = loader;
        window.__danmakuStats = loader.stats;
        loader.update(videoRef.current?.currentTime || 0, videoRef.current?.duration, danmakuEnabledRef.current);
      });
      if (!isActive()) return;
      if (isBangumi) {
        // "相关推荐" → the season's episode list; each plays via the PGC path.
        afterFirstFrame(async () => { try {
          const result = await readSeason();
          const eps = result.episodes.filter(episodeId).map(e => ({
            isBangumi: true, seasonId: positiveId(result.season_id) || video.seasonId,
            epid: episodeId(e), cid: positiveId(e.cid), aid: positiveId(e.aid),
            followMid: video.followMid, progressText: video.progressText, episodeLabel: e.title, remote: episodeRef.current?.remote,
            title: e.long_title ? t('第{n}话', { n: e.title }) + ' ' + e.long_title : (e.share_copy || t('第{n}话', { n: e.title })),
            pic: e.cover, owner: { name: result.season_title || '' },
          }));
          partsRef.current = eps; // Advance in season order, never loop to recommendation #1.
          setRelatedVideos(eps);
        } catch {} });
      } else {
        // UGC. Build the 选集 (分P or 合集) if present, kept SEPARATE from 相关推荐
        // so both get their own tab (#11).
        let parts = [];
        if (ugcPages.length > 1) {
          // 分P: same bvid/aid, different cid per part.
          parts = ugcPages.map(p => ({
            bvid: video.bvid, aid: videoAidRef.current, cid: p.cid, page: p.page,
            title: `P${p.page} ${p.part || ''}`.trim(), duration: p.duration,
            pic: ugcViewPic || video.pic,
            owner: { name: ownerName || '', mid: ownerMid || undefined },
            pubdate: ugcViewPubdate || 0,
          }));
          setPartsLabel(t('选集 · {n}P', { n: parts.length }));
        } else if (ugcSeason && (ugcSeason.sections || []).some(s => (s.episodes || []).length > 1)) {
          // 合集: separate videos (own bvid) grouped into a series.
          (ugcSeason.sections || []).forEach(sec => (sec.episodes || []).forEach(e => parts.push({
            bvid: e.bvid, aid: e.aid, cid: e.cid,
            title: e.title,
            duration: e.arc?.duration ?? e.page?.duration,
            pic: e.arc?.pic || e.cover || '',
            owner: e.arc?.author?.name ? e.arc.author : { name: ownerName || '', mid: ownerMid || undefined },
            stat: e.arc?.stat || e.stat,
            pubdate: e.arc?.pubdate || e.arc?.ctime || e.pubdate || 0,
          })));
          setPartsLabel(t('合集 · {n}', { n: parts.length }));
        }
        partsRef.current = parts;
        setPartsList(parts);
        setIsMultiP(parts.length > 0);
        if (parts.length > 0) setPanelTab('parts');
        // Always fetch 相关推荐 too (its own tab).
        afterFirstFrame(async () => { try {
          const rel = await activeResult(getRelated(video.bvid));
          const firstBatch = (rel?.data || []).slice(0, 12);
          setRelatedVideos(firstBatch);
          // 首批一到就在空闲时备下一批 —— 用户往下翻时不再等请求
          if (firstBatch.length) prefetchRelatedRef.current?.(firstBatch[firstBatch.length - 1].bvid);
        } catch {} });
      }
    } catch (err) {
      if (cancelled(err)) return;
      trace.fail();
      console.error('Load video error:', err?.message || err);
      // Order-play: a 失效 (taken-down) video in a favorites folder throws here —
      // don't dead-end on the error screen, just skip to the next item (#11).
      const pl = video?.playlist;
      const idx = video?.playlistIndex;
      const networkFailure = isNetworkFailure(err);
      if (!previewRef.current && !networkFailure && getPlaybackMode(storage.getSettings()) === 'next' && pl && Array.isArray(pl) && typeof idx === 'number' && idx + 1 < pl.length && onPlayNext) {
        onPlayNext(playAdvance({ ...pl[idx + 1], playlist: pl, playlistIndex: idx + 1 }));
        return;
      }
      setLoading(false);
      setLoadError(true);
      setRecoverable(networkFailure);
      castReportState({ playState: 'error', error: err?.message || 'load-failed' }).catch(() => {});
    }
  }, [video, queueOrApplySeek, selectSubtitle, makeMtTrack, showPlayerToast]);

  async function loadDash(player, dash, wantQn, position, isActive, trace, options = {}) {
    const measure = (key, fn) => trace ? trace.measure(key, fn) : fn();
    // Startup may fetch a fresh signature once. A switch or rollback already
    // has a manifest: rotate its media URLs without spending another playurl.
    // Do not let denials on the new tier mutate the working rollback route.
    const deniedHosts = options.deniedHosts || new Set(options.previousRoute?.deniedHosts);
    const supported = type => {
      try { return !window.MediaSource?.isTypeSupported || window.MediaSource.isTypeSupported(type); }
      catch { return false; }
    };
    trace?.stage?.('selection');
    const selected = selectVideoRepresentation(dash, wantQn, { allowFallback: !options.strict, isTypeSupported: supported, maxResolution: webOSVideoLimit(window.PalmSystem?.deviceInfo) });
    if (!selected.representation) throw Object.assign(new Error('Requested video quality is unavailable'), { category: 4 });
    let audio = listPreferredAudio(dash, supported);
    if (options.preferredAudioKind) audio = audio.slice().sort((a, b) => Number(b.kind === options.preferredAudioKind) - Number(a.kind === options.preferredAudioKind));
    if (!audio.length && hasAudioRepresentations(dash)) throw Object.assign(new Error('Unsupported audio codec'), { category: 4 });
    let lastError;
    for (const representation of selected.representations) {
      if (!isActive()) throw Object.assign(new Error('Load cancelled'), { code: 7000 });
      cdnAutoRef.current?.setSource(representation);
      const session = createTargetDolby120Session(video, cidRef.current, representation);
      let dolby = null, dolbyCodec = null;
      trace?.stage?.('selection');
      trace?.media?.(representation, null);
      const nativeDolby = /^(dvh1|dvhe)\./i.test(representation.codecs || '');
      if (nativeDolby && !session && !dolbySignalingFrameRateAllowed(representation)) {
        lastError = Object.assign(new Error('Unverified high-frame-rate Dolby representation'), { category: 4 });
        continue;
      }
      if (selected.actualQn === 126 && !options.disableDolby && (session || dolbySignalingFrameRateAllowed(representation))) {
        if (nativeDolby) dolbyCodec = representation.codecs;
        try {
          const probe = { ...representation, baseUrl: playbackCdnUrls(representation, storage.getSettings().cdnRoute)[0] };
          dolby = await measure('probe', () => inspectDolbyRepresentation(probe, mediaProxyBase(), { active: probeRequestsRef.current }));
          if (dolby && supported(`video/mp4; codecs="${dolby.codec}"`)) dolbyCodec = dolby.codec;
        } catch (e) { if (isActive()) logErr('dolby-probe', e.message); }
      }
      trace?.media?.(representation, dolby);
      // Profile 5 has no HDR-compatible base layer. Never relabel native DV
      // bytes as HEVC; only a confirmed compatible generic HEVC source may fall back.
      const canUseBase = !nativeDolby && dolby?.profile === 8 && [1, 4].includes(dolby.compatibilityId);
      const attempts = createPlaybackAttemptPlan(audio, dolbyCodec, {
        allowVideoOnly: !hasAudioRepresentations(dash), allowBaseLayer: canUseBase,
      });
      for (let index = 0; index < attempts.length; index++) {
        if (!isActive()) throw Object.assign(new Error('Load cancelled'), { code: 7000 });
        const attempt = attempts[index];
        const trackReps = [representation, attempt.audioRepresentation].filter(Boolean);
        const nativeHosts = new Set(trackReps.flatMap(r => nativeCdnUrls(r).map(cdnHostOf)).filter(Boolean));
        const route = storage.getSettings().cdnRoute;
        const proxyBase = mediaProxyBase();
        const exact = nativeRetryOrder(options.retryError, trackReps, proxyBase) || options.previousRoute;
        const transform = !!(session && attempt.dolbyCodec);
        const runtime = dolbyRuntimeRef.current;
        let loadError = null;
        for (let deniedRotations = 0; deniedRotations < 4; deniedRotations++) {
          if (!isActive()) throw Object.assign(new Error('Load cancelled'), { code: 7000 });
          // applyDeniedRouting only promotes signed alternatives present in
          // this track's current URL list, never an address from another load.
          const routeState = exact || deniedHosts.size
            ? { rejected: exact?.rejected, alternatives: exact?.alternatives, deniedHosts }
            : null;
          retryRouteRef.current = routeState;
          const epoch = runtime?.begin(transform ? session : null);
          player.configure({ streaming: { segmentPrefetchLimit: transform ? 0 : 1 } });
          const mpd = buildMPD(dash, representation, { ...attempt, frameRate: transform ? 60 : null });
          const url = URL.createObjectURL(new Blob([mpd], { type: 'application/dash+xml' }));
          try {
            options.onLoad?.();
            pendingMediaLoads.current++;
            try { await measure('load', () => player.load(url, position || undefined, 'application/dash+xml')); }
            finally { pendingMediaLoads.current--; }
            if (!isActive()) throw Object.assign(new Error('Load cancelled'), { code: 7000 });
            runtime?.ready(epoch, async () => {
              if (!isActive()) return;
              const media = videoRef.current, pos = media.currentTime, paused = media.paused;
              setLoading(true);
              try {
                await loadDash(player, { ...dash, video: [representation] }, selected.actualQn, pos, isActive, null,
                  { strict: true, disableDolby: true, preferredAudioKind: attempt.audioKind, previousRoute: routeState });
                if (isActive() && !paused) await media.play();
              } catch (error) {
                if (isActive()) { setErrorMsg(t('播放暂时中断，请检查网络或切换线路')); setLoadError(true); }
              } finally { if (isActive()) setLoading(false); }
            });
            const format = {
              video: attempt.dolbyCodec || nativeDolby ? 'Dolby Vision' : selected.actualQn === 126
                ? (dolby?.compatibilityId === 4 || options.disableDolby && session ? 'HLG' : t('杜比源（基础层）'))
                : (QUALITY_MAP[selected.actualQn] || String(selected.actualQn)),
              audio: attempt.audioLabel,
            };
            loadedStreamRef.current = { mpd, format, quality: selected.actualQn, representation, dash, audioKind: attempt.audioKind, route: routeState };
            setStreamFormat(format); setCurrentQuality(selected.actualQn);
            updatePlaybackReport({ quality: selected.actualQn, videoCodec: attempt.dolbyCodec || representation.codecs, audioCodec: attempt.audioCodec });
            return selected.actualQn;
          } catch (e) {
            if (!isActive()) throw e;
            const denied = deniedMediaFailure(e);
            if (denied?.host && !deniedHosts.has(denied.host)) {
              const isNativeHost = nativeHosts.has(denied.host);
              if (isNativeHost) markFail(denied.host);
              if (!isNativeHost) {
                cdnAutoRef.current?.deny?.(denied.host);
                deniedHosts.add(denied.host);
              } else if (!options.refreshOnDenial || deniedRotations > 0) {
                deniedHosts.add(denied.host);
                cdnAutoRef.current?.failed?.(denied.host);
              }
              if (deniedHosts.has(denied.host) && deniedRotations < 3 &&
                  canRotateMedia(denied, trackReps, route, proxyBase, deniedHosts)) {
                loadError = e;
                continue;
              }
            }
            loadError = e;
            break;
          } finally { URL.revokeObjectURL(url); }
        }
        const e = loadError;
        const failure = findDolbyTransformFailure(e);
        if (failure) {
          const fallbackIndex = attempts.findIndex((a, i) => i > index && !a.dolbyCodec && a.audioKind === attempt.audioKind);
          if (fallbackIndex >= 0) { index = fallbackIndex - 1; lastError = e; continue; }
        }
        if (!failure && e?.category !== 3 && e?.category !== 4) throw e;
        lastError = e;
      }
    }
    throw lastError || Object.assign(new Error('No playable audio/video combination'), { category: 4 });
  }

  function buildMPD(dash, representation, attempt) {
    const duration = dash.duration || 0;
    const minBuffer = dash.minBufferTime || 1.5;
    const videoList = [{ ...representation, codecs: attempt.dolbyCodec || representation.codecs }];
    const audioList = attempt.audioRepresentation ? [attempt.audioRepresentation] : [];
    let videoAdaptations = '';
    if (videoList.length > 0) {
      const reps = videoList.map(v => {
        return `<Representation id="${v.id}" bandwidth="${v.bandwidth || 1000000}" codecs="${v.codecs || 'avc1.640032'}" mimeType="${v.mimeType || 'video/mp4'}" width="${v.width || 1920}" height="${v.height || 1080}" frameRate="${attempt.frameRate || v.frameRate || v.frame_rate || '30'}">
          ${buildBaseUrls(v)}
          <SegmentBase indexRange="${v.SegmentBase?.indexRange || v.segment_base?.index_range || '0-0'}">
            <Initialization range="${v.SegmentBase?.Initialization || v.segment_base?.initialization || '0-0'}" />
          </SegmentBase>
        </Representation>`;
      }).join('\n');
      videoAdaptations = `<AdaptationSet contentType="video" mimeType="video/mp4" segmentAlignment="true">${reps}</AdaptationSet>`;
    }
    let audioAdaptations = '';
    if (audioList.length > 0) {
      const reps = audioList.map(a => {
        return `<Representation id="${a.id}" bandwidth="${a.bandwidth || 128000}" codecs="${a.codecs || 'mp4a.40.2'}" mimeType="${a.mimeType || 'audio/mp4'}">
          ${buildBaseUrls(a)}
          <SegmentBase indexRange="${a.SegmentBase?.indexRange || a.segment_base?.index_range || '0-0'}">
            <Initialization range="${a.SegmentBase?.Initialization || a.segment_base?.initialization || '0-0'}" />
          </SegmentBase>
        </Representation>`;
      }).join('\n');
      audioAdaptations = `<AdaptationSet contentType="audio" mimeType="audio/mp4" segmentAlignment="true">${reps}</AdaptationSet>`;
    }
    const mpd = `<?xml version="1.0" encoding="UTF-8"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011"
  type="static" mediaPresentationDuration="PT${duration}S" minBufferTime="PT${minBuffer}S">
  <Period>${videoAdaptations}${audioAdaptations}</Period>
</MPD>`;
    if (typeof window !== 'undefined') window.__lastMpd = mpd; // test hook (CDN 列表断言)
    return mpd;
  }

  function escapeXml(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // Emit primary + backup CDN URLs as multiple <BaseURL> elements so Shaka can
  // fail over when a node returns bad/short data (the cause of the "Payload
  // length does not match range requested bytes" + Shaka 1001 load failures).
  //
  // B站's primary baseUrl is usually a flaky PCDN/P2P node (mcdn.bilivideo.cn
  // on a non-standard port), while a stable origin CDN (upos / *.bilivideo.com
  // on :443) sits in backupUrl. Order origin FIRST so Shaka prefers it and only
  // falls back to PCDN if the origin is unreachable.
  // Preserve native signed URLs and append eligible UPOS mirror fallbacks.
  function buildBaseUrls(rep) {
    const urls = playbackCdnUrls(rep, storage.getSettings().cdnRoute);
    return urls
      .map(u => `<BaseURL>${escapeXml(u)}</BaseURL>`)
      .join('\n          ') || '<BaseURL></BaseURL>';
  }

  // With ABR disabled, explicitly pin to the highest-bandwidth variant so the
  // stream stays at the requested quality (B站 only returns variants <= the
  // requested qn, so "highest" == the chosen quality ceiling).
  function selectBestVariant(player) {
    try {
      const variants = player.getVariantTracks();
      if (!variants || !variants.length) return;
      const best = variants.reduce((a, b) => (b.bandwidth > a.bandwidth ? b : a));
      const active = variants.find(v => v.active);
      // load() already picks the first (highest) variant with ABR off — only
      // switch if it isn't already best, and DON'T clear the buffer (avoids a
      // wasteful full re-download that made loading slow).
      if (active && active.id === best.id) return;
      player.selectVariantTrack(best, /* clearBuffer */ false);
    } catch (e) { /* ignore */ }
  }

  // Time update
  useEffect(() => {
    controlTiming.reset();
    const castProgress = createProgressReporter(castReportProgress);
    timeUpdateRef.current = setInterval(() => {
      if (videoRef.current) {
        const nextCurrentTime = videoRef.current.currentTime;
        const nextDuration = videoRef.current.duration || 0;
        danmakuLoaderRef.current?.update(nextCurrentTime, nextDuration, danmakuEnabledRef.current);
        setDuration(nextDuration);
        castProgress.update(nextDuration, nextCurrentTime);
      }
    }, 500);
    return () => { clearInterval(timeUpdateRef.current); castProgress.dispose(); };
  }, []);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    const handlePlay = () => {
      setPlaying(true);
      setEnded(false); // replay (play() on an ended video restarts at 0)
      setEndNextIn(null);
      castReportState({ playState: 'playing' }).catch(() => {});
    };
    // Browser dev: plain playbackRate works under MSE. On webOS the element
    // property is a no-op ("TV app spec") — the native pipeline + Luna
    // setPlayRate path in enterNativeSpeed/lunaSetPlayRate does it instead,
    // and the pipeline resets to 1x on seek/replay, so re-assert there.
    const isTV = typeof window !== 'undefined' && !!window.webOS;
    const applyRate = () => {
      if (isTV) return;
      try { el.playbackRate = speedRef.current || 1; } catch (e) { /* ignore */ }
    };
    const reassertLunaRate = () => {
      if (nativeModeRef.current && (speedRef.current || 1) !== 1) {
        lunaSetPlayRate(speedRef.current).catch(() => {});
      }
    };
    const flushNativeSeek = () => {
      flushPendingSeek();
      if (nativeUnloadRef.current?.attached && pendingSeekRef.current == null) nativeUnloadRef.current = null;
    };
    const handleLoadedMetadata = () => { flushNativeSeek(); applyRate(); };
    const handleCanPlay = () => { flushNativeSeek(); applyRate(); reassertLunaRate(); };
    const handleSeeked = () => { reassertLunaRate(); };

    const handlePause = () => {
      if (!ended) castReportState({ playState: 'paused' }).catch(() => {});
      setPlaying(false);
    };

    el.addEventListener('play', handlePlay);
    el.addEventListener('pause', handlePause);
    el.addEventListener('loadedmetadata', handleLoadedMetadata);
    el.addEventListener('canplay', handleCanPlay);
    el.addEventListener('seeked', handleSeeked);
    return () => {
      el.removeEventListener('play', handlePlay);
      el.removeEventListener('pause', handlePause);
      el.removeEventListener('loadedmetadata', handleLoadedMetadata);
      el.removeEventListener('canplay', handleCanPlay);
      el.removeEventListener('seeked', handleSeeked);
    };
  }, [ended, flushPendingSeek, lunaSetPlayRate]);

  useLayoutEffect(() => {
    // Save before React detaches the media ref and Shaka destroys the source.
    const v = videoRef.current;
    return () => {
      castReportState({ playState: 'stop' }).catch(() => {});
      // Report the FINAL position on exit — the 15s interval alone leaves the
      // resume point up to 15s stale, which reads as "没续播上".
      if (!previewRef.current && v && video?.bvid && cidRef.current && v.currentTime > 0) {
        const position = v.ended && Number.isFinite(v.duration) ? v.duration : v.currentTime;
        reportHeartbeat(video.bvid, cidRef.current, position, (Date.now() - startTimeRef.current) / 1000);
        // Local progress map: every list's cards draw the resume bar from this.
        storage.setProgress(video.bvid, position, v.duration || 0, cidRef.current);
      }
      if (!previewRef.current && v && video?.followMid) {
        storage.setSeriesProgress(video, episodeRef.current, v.ended ? v.duration : v.currentTime, v.duration);
      }
      // Wake the (mounted, memo'd) list cards so their bars show this session.
      storage.notifyProgressChange();
    };
  }, []);

  useEffect(() => { relatedRef.current = relatedVideos; }, [relatedVideos]);

  // End-screen autoplay countdown.
  useEffect(() => {
    if (endNextIn == null) return;
    if (getPlaybackMode(storage.getSettings()) !== 'next') { setEndNextIn(null); return; }
    if (endNextIn <= 0) {
      const rv = relatedRef.current[0];
      setEndNextIn(null);
      if (rv && onPlayNext) onPlayNext(rv);
      return;
    }
    const t = setTimeout(() => setEndNextIn(v => (v == null ? null : v - 1)), 1000);
    return () => clearTimeout(t);
  }, [endNextIn, onPlayNext]);

  // Heartbeat
  useEffect(() => {
    const hb = setInterval(() => {
      if (!previewRef.current && videoRef.current && video?.bvid && cidRef.current && !videoRef.current.paused) {
        reportHeartbeat(video.bvid, cidRef.current, videoRef.current.currentTime, (Date.now() - startTimeRef.current) / 1000);
        storage.setProgress(video.bvid, videoRef.current.currentTime, videoRef.current.duration || 0, cidRef.current);
      }
      const v = videoRef.current;
      if (!previewRef.current && v && !v.paused && video?.followMid) {
        storage.setSeriesProgress(video, episodeRef.current, v.currentTime, v.duration);
      }
    }, 15000);
    return () => clearInterval(hb);
  }, [video?.bvid]);

  const retryPlayback = useCallback((automatic = false) => {
    if (retryingRef.current || !mountedRef.current) return;
    retryingRef.current = true;
    const v = videoRef.current;
    const progress = !previewRef.current && v?.currentTime > 0 ? v.currentTime : video.progress || 0;
    onRetry({ ...video, ...episodeRef.current, cid: cidRef.current || video.cid, progress, resumeMode: 'at' }, automatic);
  }, [video, onRetry]);

  useEffect(() => {
    if (!loadError || !recoverable || !autoRetryDelay) return;
    // Resolver failures need not change navigator.onLine. A bounded timer is
    // required as well as the browser's network-restoration notification.
    const retry = () => retryPlayback(true);
    const timer = setTimeout(retry, autoRetryDelay);
    window.addEventListener('online', retry);
    return () => { clearTimeout(timer); window.removeEventListener('online', retry); };
  }, [loadError, recoverable, autoRetryDelay, retryPlayback]);

  // Count stalls even when all buffered data has been exhausted (#35).
  useEffect(() => {
    const sample = createStallMonitor();
    let wasBuffering = false;
    const clear = () => { wasBuffering = false; setBuffering(false); };
    const v = videoRef.current;
    ['pause', 'playing', 'ended', 'seeking'].forEach(name => v?.addEventListener(name, clear));
    const iv = setInterval(() => {
      const v = videoRef.current;
      const state = sample(v, loadingRef.current || loadErrorRef.current);
      if (state.buffering && !wasBuffering) countPlaybackEvent('stalls', v);
      wasBuffering = state.buffering;
      setBuffering(state.buffering && !state.failed);
      if (state.retry && dolbyRuntimeRef.current?.stalled()) return;
      if (state.retry) {
        countPlaybackEvent('retries', v);
        try { shakaRef.current?.retryStreaming(); } catch { /* unloaded */ }
      }
      if (state.failed && !loadErrorRef.current) {
        logErr('playback-stall', '30s without progress; buffer=' + bufferedAhead(v).toFixed(1));
        v?.pause();
        setErrorMsg(t('播放暂时中断，请检查网络或切换线路'));
        setRecoverable(true);
        setLoadError(true);
      }
    }, 1000);
    return () => {
      clearInterval(iv);
      ['pause', 'playing', 'ended', 'seeking'].forEach(name => v?.removeEventListener(name, clear));
    };
  }, []);

  // The grid can scroll the entire shelf. Restore the focused row, including
  // wrapped controls at large text sizes, without moving the page behind it.
  useEffect(() => {
    if (focusArea === 'quality' && showQuality) {
      document.querySelector('.quality-popup .focused')?.scrollIntoView({ block: 'nearest' });
    } else if (focusArea === 'tabs') {
      const el = document.querySelector('.panel-tab-row');
      if (el) el.scrollIntoView({ block: 'nearest' });
    } else if (showControls && focusArea === 'controls') {
      const el = btnRefs.current[controlsRef.current[focusIdx]];
      if (el) el.scrollIntoView({ block: 'nearest' });
    }
  }, [focusArea, focusIdx, showControls, showQuality]);

  // ===== Scrub (deferred seek) =====
  const clearScrub = useCallback(() => {
    if (scrubTimerRef.current) { clearTimeout(scrubTimerRef.current); scrubTimerRef.current = null; }
    scrubTargetRef.current = null;
    if (scrubPreviewTimerRef.current) clearTimeout(scrubPreviewTimerRef.current);
    setScrubPreviewTarget(null);
    setScrubTarget(null);
  }, []);

  const commitScrubRef = useRef(null);
  const commitScrub = useCallback(() => {
    const t = scrubTargetRef.current;
    clearScrub();
    const v = videoRef.current;
    if (t != null && v && !isNaN(v.duration)) {
      v.currentTime = Math.min(t, Math.max(0, v.duration - 1));
      if (v.paused) { v.play(); setPlaying(true); }
    }
    setFocusArea('none');
    if (controlsTimer.current) clearTimeout(controlsTimer.current);
    controlsTimer.current = setTimeout(() => {
      setShowControls(false); setShowRelated(false); setShowQuality(false);
    }, 1200);
  }, [clearScrub]);
  commitScrubRef.current = commitScrub;

  const scheduleScrubCommit = useCallback(function schedule() {
    if (scrubTimerRef.current) clearTimeout(scrubTimerRef.current);
    scrubTimerRef.current = setTimeout(() => {
      if (scrubTargetRef.current == null) return;
      if (repeatGateRef.current.isHeld()) { schedule(); return; }
      commitScrubRef.current?.();
    }, 1000);
  }, []);
  const scheduleScrubPreview = useCallback(() => {
    if (scrubPreviewTimerRef.current) clearTimeout(scrubPreviewTimerRef.current);
    scrubPreviewTimerRef.current = setTimeout(() => {
      if (!repeatGateRef.current.isHeld()) setScrubPreviewTarget(scrubTargetRef.current);
    }, 200);
  }, []);
  useEffect(() => () => {
    if (scrubPreviewTimerRef.current) clearTimeout(scrubPreviewTimerRef.current);
    if (scrubTimerRef.current) clearTimeout(scrubTimerRef.current);
  }, []);

  const scrubBy = useCallback((dir) => {
    pointerDismissedRef.current = false;
    const v = videoRef.current;
    if (!v || !v.duration || isNaN(v.duration)) return;
    const step = 10;
    const base = scrubTargetRef.current != null ? scrubTargetRef.current : v.currentTime;
    const target = Math.max(0, Math.min(v.duration - 1, base + dir * step));
    scrubTargetRef.current = target;
    setScrubTarget(target);
    setShowControls(true);
    setFocusArea('scrub');
    if (controlsTimer.current) clearTimeout(controlsTimer.current); // don't auto-hide mid-scrub
    scheduleScrubPreview();
    scheduleScrubCommit();
  }, [scheduleScrubPreview, scheduleScrubCommit]);

  // Auto-hide controls
  const hideControlsLater = useCallback(() => {
    if (controlsTimer.current) clearTimeout(controlsTimer.current);
    controlsTimer.current = setTimeout(() => {
      if (!controlsPinnedRef.current && !holdRef.current.active && !document.querySelector('.cardmenu-mask')) {
        setShowControls(false);
        setShowRelated(false);
        setShowQuality(false);
        setShowSubPanel(false); // never strand a selection panel without its bar
        setFocusArea('none');
      }
    }, 5000);
  }, []);

  const openControls = useCallback(() => {
    pointerDismissedRef.current = false;
    setShowControls(true);
    setFocusArea('controls');
    setFocusIdx(PRIMARY_CONTROLS.indexOf('play'));
    hideControlsLater();
  }, [hideControlsLater]);

  const openRelatedPanel = useCallback(() => {
    shelfGestureUntilRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : Date.now() + 400;
    setShowRelated(true);
    setFocusArea('tabs');
    if (controlsTimer.current) clearTimeout(controlsTimer.current);
  }, []);
  const closeRelatedPanel = useCallback(() => {
    shelfGestureUntilRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : Date.now() + 400;
    setShowRelated(false);
    setFocusArea('controls');
    setFocusIdx(Math.max(0, controlsRef.current.indexOf(lastControlRef.current)));
    if (controlsElRef.current) controlsElRef.current.scrollTop = 0;
    hideControlsLater();
  }, [hideControlsLater]);

  // ===== 点赞 / 投币 / 收藏 / 长按三连 =====
  // One transaction across the three buttons and triple: a second OK must
  // never spend another coin or use a stale toggle state while a write waits.
  const performEngagement = useCallback(async (ids, action) => {
    if (!mountedRef.current) return;
    if (engagementPendingRef.current) { showPlayerToast(t('处理中…')); return; }
    const aid = videoAidRef.current;
    if (!aid) { showPlayerToast(t('视频信息加载中，请稍后重试')); return; }
    const revision = ++engagementRevisionRef.current;
    const isActive = () => mountedRef.current && engagementRevisionRef.current === revision;
    engagementPendingRef.current = true;
    clearTimeout(engagementTimerRef.current);
    clearTimeout(toastTimerRef.current);
    setPlayerToast('');
    setEngagementFeedback({ ids, state: 'pending', message: t('处理中…') });
    const finish = result => {
      if (!isActive()) return;
      setEngagementFeedback({ ids, state: result.state || 'success', message: result.message });
      showPlayerToast(result.message);
      engagementTimerRef.current = setTimeout(() => {
        if (isActive()) setEngagementFeedback(null);
      }, 2200);
    };
    try {
      // A missing/failed relation read is unknown, not an unliked video.
      if (!relationKnownRef.current) {
        const relation = await getVideoRelation(aid);
        if (!isActive()) return;
        if (relation?.code !== 0 || !relation.data) throw new Error('relation unavailable');
        commitRelation(engagementRelation(relation.data));
        relationKnownRef.current = true;
      }
      const result = await action(aid, relRef.current, isActive);
      if (!isActive() || !result) return;
      if (result.rel) commitRelation(result.rel);
      if (result.updateStat) setStat(result.updateStat);
      finish(result);
      if (result.calibrate) {
        // A subsequent cancel/toggle invalidates even this upward-only merge.
        getVideoRelation(aid).then(response => {
          if (isActive() && response?.code === 0 && response.data) {
            const merged = mergeServerRel(relRef.current, response.data);
            commitRelation({ ...merged, coined: Math.min(2, merged.coined) });
          }
        }).catch(() => {});
      }
    } catch {
      finish({ state: 'error', message: t('操作失败,请重试') });
    } finally {
      if (isActive()) {
        engagementPendingRef.current = false;
        hideControlsLater();
      }
    }
  }, [commitRelation, showPlayerToast, hideControlsLater]);

  // 点赞: toggleable (like=1 赞, like=2 取消) — B站 app behavior.
  const doLike = useCallback(() => performEngagement(['like'], async (aid, current) => {
    const was = current.liked;
    const res = await likeVideo(aid, was ? 2 : 1);
    if (res?.code !== 0) return { state: 'error', message: res?.message || t('操作失败,请重试') };
    return { rel: { ...current, liked: !was },
      updateStat: p => ({ ...p, like: Math.max(0, p.like + (was ? -1 : 1)) }),
      message: was ? t('已取消点赞') : t('已点赞') };
  }), [performEngagement]);

  // 投币: one coin per press, hard max 2 per video, NOT cancelable (B站 rule).
  const doCoin = useCallback(() => performEngagement(['coin'], async (aid, current) => {
    if (current.coined >= 2) return { state: 'notice', message: t('两枚硬币已投满') };
    const res = await coinVideo(aid, 1);
    if (res?.code === 34005) return { state: 'notice', rel: { ...current, coined: 2 }, message: t('两枚硬币已投满') };
    if (res?.code !== 0) return { state: 'error', message: res?.message || t('操作失败,请重试') };
    const coined = Math.min(2, current.coined + 1);
    return { rel: { ...current, coined }, updateStat: p => ({ ...p, coin: p.coin + 1 }),
      message: t('投币成功 · 已投 {n} 枚', { n: coined }) };
  }), [performEngagement]);

  // 收藏: toggle against the user's folders (add → 默认收藏夹; remove → every
  // folder currently holding it, so the toggle really clears the state).
  const doFav = useCallback(() => performEngagement(['fav'], async (aid, current, isActive) => {
    const folders = await getFavFoldersFor(aid);
    if (!isActive()) return null;
    const list = folders?.code === 0 && Array.isArray(folders.data?.list) ? folders.data.list : [];
    if (!list.length) return { state: 'error', message: t('操作失败,请重试') };
    const was = current.faved;
    const res = was
      ? await favVideo(aid, '', list.filter(f => f.fav_state).map(f => f.id).join(',') || String(list[0].id))
      : await favVideo(aid, String(list[0].id), '');
    if (res?.code !== 0) return { state: 'error', message: res?.message || t('操作失败,请重试') };
    return { rel: { ...current, faved: !was },
      updateStat: p => ({ ...p, favorite: Math.max(0, p.favorite + (was ? -1 : 1)) }),
      message: was ? t('已取消收藏') : t('已收藏') };
  }), [performEngagement]);

  // 稍后再看:一个与收藏夹平行的队列(上限 100)。B站没有"查询单个视频是否在
  // 队列里"的接口,所以按钮不做回显,只在本地记住这次会话里加过/移除过,
  // 让同一个视频上的第二次按下变成"移除"。
  const doToView = useCallback(async () => {
    const aid = videoAidRef.current || video?.aid;
    if (!aid) return;
    const was = inToView;
    try {
      const res = was ? await delToView(aid) : await addToView(aid);
      if (res && res.code === 0) {
        setInToView(!was);
        showPlayerToast(was ? t('已从稍后再看移除') : t('已加入稍后再看 · 在「我的」里看'));
      } else {
        showPlayerToast((res && res.message) || t('操作失败,请重试'));
      }
    } catch (e) { showPlayerToast(t('操作失败,请重试')); }
  }, [video, inToView, showPlayerToast]);

  // 一键三连 (LONG-PRESS 点赞): like + coin×2 + favorite in one request.
  const doTriple = useCallback(() => performEngagement(['like', 'coin', 'fav'], async (aid, current) => {
    if (current.liked && current.coined >= 2 && current.faved) return { state: 'notice', message: t('已经三连过啦 ✅') };
    const res = await tripleVideo(aid);
    if (res?.code !== 0) return { state: 'error', message: res?.message || t('操作失败,请重试') };
    return { rel: tripleNextRel(current, res.data), updateStat: p => tripleNextStat(p, current, res.data),
      message: t('三连成功'), calibrate: true };
  }), [performEngagement]);

  // Long-press machinery (D-pad OK hold + pointer hold share it), matching
  // B站 PC-web semantics (owner):
  //   release < TAP_MS            → plain 点赞 toggle (a click)
  //   TAP_MS ≤ release < HOLD_MS  → CANCEL — a bailed long-press is nothing
  //   held to HOLD_MS (2s, B站网页端时长) → 一键三连
  const TAP_MS = 300;
  const HOLD_MS = 2000;
  const startLikeHold = useCallback(() => {
    if (engagementPendingRef.current) { showPlayerToast(t('处理中…')); return; }
    if (holdRef.current.active) return;
    holdRef.current = {
      active: true, fired: false, start: Date.now(),
      timer: setTimeout(() => {
        holdRef.current.fired = true;
        setLikeRing(null);
        doTriple();
      }, HOLD_MS),
    };
    // Follow the circular icon disc, leaving its count and caption stationary.
    const el = btnRefs.current.like?.querySelector('.player-control-icon');
    if (el) {
      const w = el.offsetWidth + 12, h = el.offsetHeight + 12, rx = Math.min(w, h) / 2;
      const perim = 2 * (w + h) - 8 * rx + 2 * Math.PI * rx;
      setLikeRing({ w, h, rx, perim });
    }
    if (controlsTimer.current) clearTimeout(controlsTimer.current); // no auto-hide mid-hold
  }, [doTriple, showPlayerToast]);

  // 相关推荐长按的计时器(短按播放 / 长按弹菜单)
  const relHoldRef = useRef({ timer: null, fired: false });
  const endRelHold = useCallback((playIt) => {
    const h = relHoldRef.current;
    if (!h.timer) return false;
    clearTimeout(h.timer);
    const fired = h.fired;
    relHoldRef.current = { timer: null, fired: false };
    if (!fired && playIt) playIt();
    return true;
  }, []);

  const endLikeHold = useCallback((cancel) => {
    const h = holdRef.current;
    if (!h.active) return;
    if (h.timer) clearTimeout(h.timer);
    const fired = h.fired;
    const heldMs = Date.now() - (h.start || 0);
    holdRef.current = { active: false, fired: false, timer: null, start: 0 };
    setLikeRing(null);
    // Only a quick TAP likes; an aborted long-press does nothing.
    if (!fired && !cancel && heldMs < TAP_MS) doLike();
    hideControlsLater();
  }, [doLike, hideControlsLater]);

  // OK-key release ends the hold (keydown lives in the main handler below).
  // 相关推荐区的长按也在这里收尾:没到时长就是短按 → 播放那个视频。
  const relPlayRef = useRef(null);   // 由 Enter 分支填:这次短按该播谁
  useEffect(() => {
    const up = (e) => {
      repeatGateRef.current.release(e.key);
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && scrubTargetRef.current != null) {
        scheduleScrubPreview(); scheduleScrubCommit();
      }
      if (e.key !== 'Enter') return;
      if (endRelHold(relPlayRef.current)) return;   // 相关推荐的这次 OK 已消费
      endLikeHold(false);
    };
    const blur = () => { repeatGateRef.current.release(); clearScrub(); };
    window.addEventListener('keyup', up); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); };
  }, [endLikeHold, endRelHold, clearScrub, scheduleScrubPreview, scheduleScrubCommit]);
  useEffect(() => () => { if (holdRef.current.timer) clearTimeout(holdRef.current.timer); }, []);

  // Terminal playback UI owns input. Do not leave an action sheet in front
  // while the remote is already controlling recovery or the end screen.
  useLayoutEffect(() => {
    if (!ended && !loadError) return;
    endLikeHold(true);
    setShowPlayerSettings(false); setShowDanmakuSettings(false);
    setShowQuality(false); setShowSubPanel(false); setShowSpeedPanel(false);
  }, [ended, loadError, endLikeHold]);

  const closePlayerSettings = useCallback(() => {
    endLikeHold(true);
    setShowPlayerSettings(false); setShowControls(true); setFocusArea('controls');
    setFocusIdx(Math.max(0, controlsRef.current.indexOf('settings')));
    hideControlsLater();
  }, [endLikeHold, hideControlsLater]);

  const returnToSettings = useCallback(id => {
    setShowQuality(false); setShowSubPanel(false); setShowSpeedPanel(false); setShowDanmakuSettings(false);
    setShowPlayerSettings(true); setShowControls(true); setFocusArea('settings');
    setSettingsFocusId(previous => {
      const target = id || previous;
      return settingsControlsRef.current.includes(target) ? target : settingsControlsRef.current[0];
    });
    if (controlsTimer.current) clearTimeout(controlsTimer.current);
  }, []);

  const switchAdjacent = useCallback(async direction => {
    if (!onPlayNext || adjacentBusyRef.current) return;
    adjacentBusyRef.current = true; setAdjacentBusy(true);
    endLikeHold(true); clearScrub(); setEndNextIn(null);
    try {
      const target = await resolveAdjacentVideo(direction, {
        video, navigation, cid: cidRef.current || video.cid, parts: partsList, related: relatedVideos,
      }, getLibraryPage);
      if (!mountedRef.current) return;
      if (target) {
        const cid = cidRef.current || video.cid;
        const resolvedPart = [...partsList, ...(video.isBangumi || video.epid || video.seasonId ? relatedVideos : [])]
          .find(item => item.cid != null && String(item.cid) === String(cid));
        onPlayNext(playAdvance(target), { direction, current: { ...video, ...resolvedPart, cid, aid: videoAidRef.current || video.aid } });
      }
      else if (direction === 'next') setAdjacentExhausted(true);
    } catch {
      if (mountedRef.current) showPlayerToast(t('连播列表加载失败，请返回列表重试'));
    } finally {
      adjacentBusyRef.current = false;
      if (mountedRef.current) setAdjacentBusy(false);
    }
  }, [video, navigation, partsList, relatedVideos, onPlayNext, endLikeHold, clearScrub, showPlayerToast]);

  // One entry for a control-bar action — shared by D-pad OK and pointer click
  // (the Magic Remote pointer must drive every button the D-pad can).
  const pressControl = useCallback((btn) => {
    if (disabledControlsRef.current.has(btn)) return;
    if (btn === 'play') {
      if (videoRef.current.paused) {
        videoRef.current.play(); setPlaying(true);
        castReportState({ playState: 'playing' }).catch(() => {});
      } else {
        videoRef.current.pause(); setPlaying(false);
        castReportState({ playState: 'paused' }).catch(() => {});
      }
    } else if (btn === 'prev' || btn === 'next') {
      switchAdjacent(btn === 'prev' ? 'previous' : 'next');
      return;
    } else if (btn === 'danmaku') {
      setDanmakuEnabled(prev => {
        const next = !prev;
        // Persist — the live player and 设置 already do; the VOD button not
        // doing so made the player and 设置 disagree (owner report).
        storage.setSettings({ ...storage.getSettings(), danmaku: next });
        return next;
      });
    } else if (btn === 'settings') {
      endLikeHold(true);
      setEndNextIn(null);
      returnToSettings();
      return;
    } else if (btn === 'danmakuSettings') {
      setShowPlayerSettings(false);
      setShowDanmakuSettings(true);
      if (controlsTimer.current) clearTimeout(controlsTimer.current);
      return;
    } else if (btn === 'subtitle') {
      setShowPlayerSettings(false);
      setShowSubPanel(true);
      setFocusArea('subpanel');
      const cur = subOptions.findIndex(o => o.key === (subLan || 'off'));
      setFocusIdx(cur < 0 ? 0 : cur);
      // A selection panel means the user is mid-decision: suspend auto-hide
      // until they pick or back out (restarted on close).
      if (controlsTimer.current) clearTimeout(controlsTimer.current);
      // Prefetch the likeliest track's body while they decide.
      if (subTracks[0]) fetchSubBody(subTracks[0].subtitle_url).catch(() => {});
      return;
    } else if (btn === 'speed') {
      setShowPlayerSettings(false);
      setShowSpeedPanel(true);
      setFocusArea('speed');
      setFocusIdx(Math.max(0, SPEED_OPTIONS.indexOf(speedRef.current)));
      if (controlsTimer.current) clearTimeout(controlsTimer.current);
      return;
    } else if (btn === 'comments') {
      setShowCommentRail(true);
      setFocusArea('commentRail');
      setFocusIdx(0);
      if (comments.length === 0) loadCommentsRef.current?.(true);
      if (controlsTimer.current) clearTimeout(controlsTimer.current);
      return;
    } else if (btn === 'quality') {
      if (nativeModeRef.current) {
        // 倍速模式吃的是合流 MP4,画质由 durl 固定 — 回 1x 才有 DASH 阶梯。
        showPlayerToast(t('倍速模式画质固定,恢复正常速度后可调'));
        hideControlsLater();
        return;
      }
      setShowPlayerSettings(false);
      setShowQuality(true);
      setFocusArea('quality');
      // Open ON the current tier (same as the subtitle/speed panels) — the
      // panel opening at the top made OK-from-muscle-memory switch quality.
      setFocusIdx(Math.max(0, qualities.findIndex(q => q.qn === (autoQuality ? 'auto' : currentQuality))));
      if (controlsTimer.current) clearTimeout(controlsTimer.current);
      return;
    } else if (btn === 'coin') {
      doCoin();
    } else if (btn === 'fav') {
      doFav();
    } else if (btn === 'later') {
      doToView();
    } else if (btn === 'follow') {
      follow.toggle().then(message => { if (mountedRef.current && message) showPlayerToast(message); });
    }
    // 'like' never routes here: its press/release runs the long-press machinery
    // (keydown/keyup + mousedown/mouseup on the button itself).
    hideControlsLater();
  }, [returnToSettings, switchAdjacent, endLikeHold, subOptions, subLan, subTracks, fetchSubBody, hideControlsLater, doCoin, doFav, doToView, showPlayerToast, qualities, currentQuality, autoQuality, comments, follow.toggle]);

  // Load more related videos
  const loadingRelatedRef = useRef(false);
  const relatedSeenRef = useRef(new Set());
  // 播放器底部推荐的"向下加载更多"。和首页翻页同一个毛病:等用户翻到底才发
  // 请求,那一下必然空白(owner:"控制台向下刷新"也要不卡)。
  // 同样的解法:命中预取就直接贴,顺手再备下一批;只备**一批**,不递归。
  const prefetchRelatedRef = useRef(null);
  const relPrefetchRef = useRef(null);
  const relPrefetchingRef = useRef(false);
  const prefetchRelated = useCallback((fromBvid) => {
    if (!fromBvid || relPrefetchingRef.current || relPrefetchRef.current) return;
    relPrefetchingRef.current = true;
    const run = () => {
      getRelated(fromBvid).then(rel => {
        relPrefetchRef.current = { from: fromBvid, items: (rel?.data || []) };
      }).catch(() => {}).then(() => { relPrefetchingRef.current = false; });
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 1500 });
    else setTimeout(run, 500);
  }, []);

  prefetchRelatedRef.current = prefetchRelated;

  const loadMoreRelated = useCallback(async () => {
    if (loadingRelatedRef.current || relatedVideos.length === 0) return;
    loadingRelatedRef.current = true;
    try {
      // Use last video's bvid to get its related
      const lastBvid = relatedVideos[relatedVideos.length - 1]?.bvid;
      if (lastBvid) {
        const cached = relPrefetchRef.current;
        const rel = (cached && cached.from === lastBvid)
          ? { data: cached.items }
          : await getRelated(lastBvid);
        if (cached && cached.from === lastBvid) relPrefetchRef.current = null;
        const newItems = (rel?.data || []).filter(v => {
          if (relatedSeenRef.current.has(v.bvid)) return false;
          relatedSeenRef.current.add(v.bvid);
          return true;
        }).slice(0, 8);
        if (newItems.length > 0) {
          setRelatedVideos(prev => [...prev, ...newItems]);
          prefetchRelated(newItems[newItems.length - 1].bvid);   // 再备一批
        }
      }
    } catch {}
    loadingRelatedRef.current = false;
  }, [relatedVideos]);

  // Init seen set when related first loads
  useEffect(() => {
    relatedSeenRef.current = new Set(relatedVideos.map(v => v.bvid).filter(Boolean));
  }, [relatedVideos.length === 0]);

  // Load this uploader's videos (newest first) for the "UP主投稿" tab.
  // reset=true starts fresh; otherwise appends the next page.
  const loadUpVideos = useCallback(async (reset) => {
    if (upLoadingRef.current) return;
    let mid = upMidRef.current;
    // The list item may not have carried owner.mid — resolve it lazily.
    if (!mid && video?.bvid) {
      try {
        const info = await getVideoInfo(video.bvid);
        mid = info?.data?.owner?.mid || null;
        upMidRef.current = mid;
        if (info?.data?.owner?.name) setUpName(info.data.owner.name);
      } catch {}
    }
    if (!mid) return;
    upLoadingRef.current = true;
    try {
      if (reset) { upPnRef.current = 1; upSeenRef.current = new Set(); }
      const res = await getUpVideos(mid, upPnRef.current, 30);
      const vlist = (res?.data?.list?.vlist) || [];
      const mapped = vlist.filter(v => v.bvid && !upSeenRef.current.has(v.bvid)).map(v => {
        upSeenRef.current.add(v.bvid);
        return {
          bvid: v.bvid,
          title: v.title,
          pic: v.pic,
          duration: v.length,
          owner: { name: v.author, mid: v.mid },
          stat: v.play != null ? { view: v.play } : undefined,
          pubdate: v.created,
        };
      });
      setUpVideos(prev => reset ? mapped : [...prev, ...mapped]);
      upPnRef.current += 1;
    } catch (e) {
      console.warn('[loadUpVideos] failed:', e?.message || e);
    }
    upLoadingRef.current = false;
  }, [video]);

  // Load the video's comments (hot-sorted). reset=true starts fresh; otherwise
  // appends the next page. oid = the video's aid (backfilled from the view API).
  const loadComments = useCallback(async (reset) => {
    const cT0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    if (commentLoadingRef.current) return;
    if (!reset && commentDoneRef.current) return;
    const oid = videoAidRef.current || video?.aid;
    if (!oid) return;
    commentLoadingRef.current = true;
    if (reset) setCommentsLoading(true);
    try {
      if (reset) { commentPnRef.current = 1; commentDoneRef.current = false; }
      const res = await getReplies(oid, commentPnRef.current, 1);
      const data = (res && res.data) || {};
      const replies = data.replies || [];
      const mapped = replies.map(r => ({
        rpid: r.rpid,
        uname: (r.member && r.member.uname) || '',
        avatar: (r.member && r.member.avatar) || '',
        message: (r.content && r.content.message) || '',
        like: r.like || 0,
        time: r.ctime || 0,
        replyCount: r.count || r.rcount || 0,
        // 楼中楼 preview rides the root response (up to 3) — show for free.
        preview: (r.replies || []).slice(0, 3).map(s => ({
          rpid: s.rpid,
          uname: (s.member && s.member.uname) || '',
          message: (s.content && s.content.message) || '',
        })),
      }));
      if (reset && data.page) setCommentCount(data.page.count || 0);
      setComments(prev => reset ? mapped : [...prev, ...mapped]);
      // 只量"首屏评论"(reset):这是用户按下评论后盯着空栏的时间;
      // 往下翻页的追加不算,那是后台补充。
      if (reset) markAfterPaint('comments-open', cT0, mapped.length);
      if (replies.length === 0) commentDoneRef.current = true;
      commentPnRef.current += 1;
    } catch (e) {
      console.warn('[loadComments] failed:', e && e.message);
      if (reset) commentDoneRef.current = true; // risk-control / -412 → show empty
    }
    commentLoadingRef.current = false;
    setCommentsLoading(false);
  }, [video]);

  loadCommentsRef.current = loadComments;

  // 楼中楼: OK/click on a comment cycles expand(page1) → load more pages →
  // collapse. Sub-replies aren't focusable rows, so paging hangs off the same
  // press instead of scroll position.
  const subLoadingRef = useRef(false);
  const pressComment = useCallback(async (idx) => {
    const c = comments[idx];
    if (!c || !c.replyCount) return;
    if (c.expanded && c.subDone) {   // fully loaded → collapse back to preview
      setComments(prev => prev.map((x, i) => i === idx
        ? { ...x, expanded: false, subs: [], subPn: 1, subDone: false } : x));
      return;
    }
    if (subLoadingRef.current) return;
    subLoadingRef.current = true;
    try {
      const oid = videoAidRef.current || video?.aid;
      const pn = c.expanded ? (c.subPn || 1) : 1;
      const res = await getReplyReplies(oid, c.rpid, pn);
      const subs = ((res && res.data && res.data.replies) || []).map(s => ({
        rpid: s.rpid,
        uname: (s.member && s.member.uname) || '',
        message: (s.content && s.content.message) || '',
        like: s.like || 0,
      }));
      setComments(prev => prev.map((x, i) => {
        if (i !== idx) return x;
        const all = pn === 1 ? subs : [...(x.subs || []), ...subs];
        const done = subs.length < 10 || all.length >= (x.replyCount || 0);
        return { ...x, expanded: true, subs: all, subPn: pn + 1, subDone: done };
      }));
      // the card grew downward — keep it in view
      setTimeout(() => {
        const cards = document.querySelectorAll('.comment-card');
        if (cards[idx]) cards[idx].scrollIntoView({ block: 'nearest' });
      }, 50);
    } catch (e) {
      console.warn('[subReplies] failed:', e && e.message);
    }
    subLoadingRef.current = false;
  }, [comments, video]);

  // Change quality
  const changeQuality = useCallback(async (qn, persistPreference = true) => {
    if (previewRef.current) return;
    const isBangumi = !!(video?.isBangumi || video?.epid || video?.seasonId);
    if ((!video?.bvid && !video?.aid && !isBangumi) || !shakaRef.current) return;
    const player = shakaRef.current;
    const generation = ++streamGenerationRef.current;
    speedGenerationRef.current++;
    let transition = nativeUnloadRef.current;
    const needsDashRestore = nativeModeRef.current || !!transition;
    if (nativeModeRef.current && (!transition || transition.attached)) {
      // The MP4 src was set outside Shaka, after its assetUri was cleared.
      // load() therefore skips its normal unload. Detach that native source
      // explicitly so the new playhead cannot observe its old metadata/time.
      transition = {
        pos: transition ? transition.pos : videoRef.current.currentTime,
        wasPaused: transition ? transition.wasPaused : videoRef.current.paused,
        promise: Promise.resolve().then(() => player.unload(false)),
      };
      nativeUnloadRef.current = transition;
    }
    nativeModeRef.current = false;
    setCurrentSpeed(1);
    const isActive = () => mountedRef.current && generation === streamGenerationRef.current;
    const pos = transition ? transition.pos : videoRef.current.currentTime;
    const wasPaused = transition ? transition.wasPaused : videoRef.current.paused;
    const previous = loadedStreamRef.current;
    let loadStarted = false;
    let switchHint = null;
    const switchTrace = createQualitySwitchTrace(values => {
      if (isActive()) updatePlaybackReport({ qualitySwitch: values });
    }, { kind: isBangumi ? 'pgc' : 'wbi', requested: requestedQuality(qn) });
    setLoading(true); setBuffering(false);
    cdnAutoRef.current?.setSource(null);
    try {
      // A late unload must finish before any replacement DASH load starts.
      if (transition) {
        await transition.promise;
        if (!isActive()) return;
        if (nativeUnloadRef.current === transition) nativeUnloadRef.current = null;
      }
      pendingSeekRef.current = null;
      const cid = video.cid || cidRef.current;
      const requestQn = requestedQuality(qn);
      const res = await switchTrace.measure('url', () => isBangumi ? getBangumiPlayUrl(episodeRef.current, requestQn) : getPlayUrl(video, cid, requestQn));
      if (!isActive()) return;
      switchHint = apiErrorHint(playurlErrorCode(res), { loggedIn: !!storage.getAuth()?.SESSDATA });
      if (switchHint) throw new Error('Playback API rejected quality switch');
      const meta = res?.result || res?.data;
      if (!meta?.dash) throw new Error('No DASH stream');
      const served = await loadDash(player, meta.dash, qn === 'auto' ? undefined : qn, pos, isActive, switchTrace, { strict: qn !== 'auto', previousRoute: previous?.route, onLoad: () => { loadStarted = true; } });
      if (!isActive()) return;
      switchTrace.ready(served);
      if (persistPreference) {
        storage.setSettings({ ...storage.getSettings(), quality: qn === 'auto' ? 'auto' : served, qualityMode: qn === 'auto' ? 'auto' : 'manual' });
        setAutoQuality(qn === 'auto');
      }
      selectBestVariant(player);
      if (!wasPaused) videoRef.current.play();
    } catch (e) {
      if (!isActive()) return;
      switchTrace.fail(e);
      // A failed decoder load can unload the old stream; restore it at the
      // captured position, including the user's paused state.
      if (previous) {
        cdnAutoRef.current?.setSource(previous.representation);
        retryRouteRef.current = previous.route;
      }
      if (previous && (loadStarted || needsDashRestore)) {
        try {
          await loadDash(player, { ...previous.dash, video: [previous.representation] }, previous.quality, pos, isActive, null,
            { strict: true, preferredAudioKind: previous.audioKind, previousRoute: previous.route });
          if (isActive() && !wasPaused) await videoRef.current.play();
        } catch (err) {
          if (isActive()) { setErrorMsg(t('播放暂时中断，请检查网络或切换线路')); setRecoverable(true); setLoadError(true); }
          return;
        }
      }
      if (isActive()) showPlayerToast(switchHint || t('画质切换失败，已保留原画质'));
    } finally { if (isActive()) setLoading(false); }
  }, [video]);

  // 倍速: apply for THIS video only (no persistence). Browser = plain
  // playbackRate; TV = native-pipeline swap (speed≠1) / back to DASH (speed=1).
  const applySpeed = useCallback(async (s) => {
    if (previewRef.current) return;
    const generation = ++speedGenerationRef.current;
    const isActive = () => mountedRef.current && generation === speedGenerationRef.current;
    setCurrentSpeed(s);
    returnToSettings('speed');
    if (!onWebOS) {
      try { if (videoRef.current) videoRef.current.playbackRate = s; } catch (e) { /* ignore */ }
      return;
    }
    if (s === 1) {
      if (nativeModeRef.current) {
        changeQuality(currentQuality, false); // waits for unload, then restores DASH and playback state
      }
    } else if (nativeModeRef.current && nativeSwitchRef.current === null) {
      lunaSetPlayRate(s, isActive).catch(() => {});
    } else {
      const ok = await enterNativeSpeed(s, generation);
      if (!isActive()) return;
      if (!ok) {
        showPlayerToast(t('倍速切换失败'));
        setCurrentSpeed(1);
        if (nativeModeRef.current || nativeUnloadRef.current) await changeQuality(currentQuality, false);
      }
    }
  }, [returnToSettings, onWebOS, changeQuality, currentQuality, lunaSetPlayRate, enterNativeSpeed, showPlayerToast]);

  useEffect(() => {
    storage.setSettings({ ...storage.getSettings(), danmaku: danmakuEnabled });
  }, [danmakuEnabled]);

  useEffect(() => {
    const handleCastCommand = (event) => {
      const command = event.detail;
      if (!command || !videoRef.current) return;

      if (command.type === 'pause') {
        videoRef.current.pause();
        setPlaying(false);
        castReportState({ playState: 'paused' }).catch(() => {});
        return;
      }
      if (command.type === 'resume') {
        videoRef.current.play();
        setPlaying(true);
        castReportState({ playState: 'playing' }).catch(() => {});
        return;
      }
      if (command.type === 'seek') {
        queueOrApplySeek(command.positionSec);
        castReportProgress({
          duration: Math.floor(videoRef.current.duration || 0),
          position: Math.floor(videoRef.current.currentTime || 0),
        }).catch(() => {});
        return;
      }
      if (command.type === 'switchDanmaku') {
        setDanmakuEnabled(!!command.open);
        return;
      }
      if (command.type === 'stop') {
        videoRef.current.pause();
        onBack?.();
      }
    };

    window.addEventListener('bili-cast-command', handleCastCommand);
    return () => window.removeEventListener('bili-cast-command', handleCastCommand);
  }, [onBack, queueOrApplySeek]);

  // ========== Keyboard handler ==========
  useEffect(() => {
    if (showDanmakuSettings) return;
    const handleKey = (e) => {
      const focusIdx = controlFocus.getSnapshot();
      const mediaAction = mediaKeyAction(e);
      if (mediaAction) {
        e.preventDefault(); e.stopPropagation();
        const media = videoRef.current;
        if (e.repeat || loadErrorRef.current || !media) return true;
        setEndNextIn(null);
        if (mediaAction === 'pause' || mediaAction === 'toggle' && !media.paused) {
          media.pause(); setPlaying(false);
        } else if (media.paused) {
          // The media play event updates UI; rejection must not claim playback.
          const pending = media.play();
          if (pending?.catch) pending.catch(() => {});
        }
        return true;
      }
      // 加载失败页优先于所有分支:此时整屏只剩一个动作(去网络诊断)。
      // 放后面会被 focusArea==='none' 的"OK 呼出控制条"先吃掉(2026-08-21 实测)。
      if (loadErrorRef.current && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        if (recoverable) setErrorAction(['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : 0);
        return true;
      }
      if (loadErrorRef.current && e.key === 'Enter') {
        e.preventDefault();
        if (recoverable && errorAction === 0) retryPlayback();
        else window.dispatchEvent(new CustomEvent('goto-diag'));
        return true;
      }
      if (loadErrorRef.current && (e.keyCode === 461 || ['Backspace', 'GoBack', 'Escape'].includes(e.key))) {
        e.preventDefault(); onBack(); return true;
      }
      // End-screen countdown: OK plays the up-next video immediately; any
      // other key cancels autoplay and continues as normal navigation.
      if (ended && endNextIn != null) {
        if (e.key === 'Enter') {
          e.preventDefault();
          const rv = relatedRef.current[0];
          setEndNextIn(null);
          if (rv && onPlayNext) onPlayNext(rv);
          return true;
        }
        setEndNextIn(null); // cancel, then fall through
      }
      if (e.keyCode === 461 || e.key === 'Backspace' || e.key === 'GoBack' || e.key === 'Escape') {
        endLikeHold(true);
        e.preventDefault();
        e.stopPropagation();

        if (scrubTargetRef.current != null) {
          // Scrubbing: back cancels the pending seek, keep watching
          pointerDismissedRef.current = true;
          clearScrub();
          setShowControls(false);
          setFocusArea('none');
        } else if (showPlayerSettings) {
          closePlayerSettings();
        } else if (showQuality || showSubPanel || showSpeedPanel) {
          returnToSettings(showQuality ? 'quality' : showSubPanel ? 'subtitle' : 'speed');
        } else if (ended) {
          // End screen: back exits player
          onBack();
        } else if (showCommentRail) {
        setShowCommentRail(false);
        setFocusArea('controls');
        setFocusIdx(Math.max(0, controlsRef.current.indexOf('comments')));
        hideControlsLater();
        } else if (showRelated) {
          // Choosing another video is one level below the playback controls.
          endRelHold(null);
          closeRelatedPanel();
        } else if (showControls) {
          // Explicit dismissal persists until an intentional remote action.
          pointerDismissedRef.current = true;
          // Controls visible: return to the unobstructed video.
          setShowControls(false);
          setShowRelated(false);
          setFocusArea('none');
          if (controlsTimer.current) clearTimeout(controlsTimer.current);
        } else {
          // Nothing visible: exit player
          onBack();
        }
        return true;
      }

      if (['none', 'scrub', 'controls'].includes(focusArea) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const now = performance.now(), wallNow = Date.now();
        const result = repeatGateRef.current.inspect(e, now, wallNow);
        const stamp = Number(e.timeStamp);
        controlTiming.record(result, stamp > 0 ? (stamp > 1e12 ? wallNow : now) - stamp : NaN, !!videoRef.current?.paused);
        if (result !== 'accept') {
          e.preventDefault();
          if (result === 'repeat' && scrubTargetRef.current != null) scheduleScrubCommit();
          return true;
        }
      }

      // === No controls visible (focusArea === 'none') ===
      if (focusArea === 'none') {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          scrubBy(-1);
          return true;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          scrubBy(1);
          return true;
        }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          openControls();
          return true;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          // Toggle play/pause
          if (videoRef.current.paused) { videoRef.current.play(); setPlaying(true); }
          else { videoRef.current.pause(); setPlaying(false); }
          return true;
        }
        return false;
      }

      // === Scrubbing (deferred seek with ghost playhead) ===
      if (focusArea === 'scrub') {
        if (e.key === 'ArrowLeft') { e.preventDefault(); scrubBy(-1); return true; }
        if (e.key === 'ArrowRight') { e.preventDefault(); scrubBy(1); return true; }
        if (e.key === 'Enter') { e.preventDefault(); commitScrub(); return true; }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          // Leave scrub without seeking and hand over to the normal controls
          e.preventDefault();
          clearScrub();
          openControls();
          return true;
        }
        return true;
      }

      // A separate vertical action list never changes the primary row order.
      if (showPlayerSettings) {
        e.preventDefault(); e.stopPropagation();
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          endLikeHold(true);
          const delta = e.key === 'ArrowUp' ? -1 : 1;
          setSettingsFocusId(previous => {
            const list = settingsControlsRef.current;
            const index = Math.max(0, list.indexOf(previous));
            return list[Math.max(0, Math.min(list.length - 1, index + delta))] || list[0];
          });
        } else if (e.key === 'Enter') {
          if (!e.repeat) pressControl(focusedSettingId);
        }
        return true;
      }

      // === Controls visible ===
      if (focusArea === 'controls') {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          endLikeHold(true);
          const delta = e.key === 'ArrowLeft' ? -1 : 1;
          controlFocus.set(prev => {
            const list = controlsRef.current;
            for (let n = 1; n <= list.length; n++) {
              const index = (prev + delta * n + list.length) % list.length;
              if (!disabledControlsRef.current.has(list[index])) return index;
            }
            return prev;
          });
          hideControlsLater();
          return true;
        }
        if (e.key === 'ArrowDown') {
          endLikeHold(true);
          e.preventDefault();
          if (partsList.length > 0 || relatedVideos.length > 0 || upMidRef.current) {
            openRelatedPanel();
          }
          return true;
        }
        if (e.key === 'ArrowUp') {
          endLikeHold(true);
          e.preventDefault();
          // Close controls
          setShowControls(false);
          setShowRelated(false);
          setShowQuality(false);
          setFocusArea('none');
          if (controlsTimer.current) clearTimeout(controlsTimer.current);
          return true;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          // 点赞 runs the hold machinery: press starts the ring, release before
          // 300ms = plain like toggle, holding for 2s = 一键三连.
          if (CONTROLS[focusIdx] === 'like') {
            if (!e.repeat && !disabledControlsRef.current.has('like')) startLikeHold();
            return true;
          }
          if (!e.repeat) pressControl(CONTROLS[focusIdx]);
          return true;
        }
        return false;
      }

      // === Subtitle panel (same pattern as quality) ===
      if (focusArea === 'subpanel') {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setFocusIdx(prev => Math.max(0, prev - 1));
          return true;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setFocusIdx(prev => Math.min(subOptions.length - 1, prev + 1));
          return true;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          applySubOption(subOptions[focusIdx]);
          returnToSettings('subtitle');
          return true;
        }
        return false;
      }

      // === Quality panel ===
      if (focusArea === 'quality') {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setFocusIdx(prev => Math.max(0, prev - 1));
          return true;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setFocusIdx(prev => Math.min(qualities.length - 1, prev + 1));
          return true;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const q = qualities[focusIdx];
          if (q) { changeQuality(q.qn); returnToSettings('quality'); }
          return true;
        }
        return false;
      }

      if (focusArea === 'speed') {
        if (e.key === 'ArrowUp') { e.preventDefault(); setFocusIdx(prev => Math.max(0, prev - 1)); return true; }
        if (e.key === 'ArrowDown') { e.preventDefault(); setFocusIdx(prev => Math.min(SPEED_OPTIONS.length - 1, prev + 1)); return true; }
        if (e.key === 'Enter') { e.preventDefault(); applySpeed(SPEED_OPTIONS[focusIdx]); return true; }
        return false;
      }

      // Scroll the focused related card into view
      function scrollRelatedIntoView(idx) {
        setTimeout(() => {
          if (panelTab === 'comments') {
            document.querySelectorAll('.comment-card')[idx]?.scrollIntoView({ block: 'nearest' });
            return;
          }
          // Scroll only the grid. scrollIntoView can also move the clipped
          // player ancestor while the whole shelf is translated off-screen.
          const list = document.querySelector('.player-controls.recommendations-open .player-related-scroll');
          const card = list?.querySelectorAll('.related-card')[idx];
          if (!card) return;
          const box = card.getBoundingClientRect(), viewport = list.getBoundingClientRect();
          const top = box.top - viewport.top + list.scrollTop - 5;
          const bottom = top + box.height + 10;
          const target = top < list.scrollTop ? top
            : bottom > list.scrollTop + list.clientHeight ? bottom - list.clientHeight : list.scrollTop;
          if (typeof list.scrollTo === 'function') list.scrollTo({ top: Math.max(0, target) });
          else list.scrollTop = Math.max(0, target);
        }, 30);
      }

      // === 评论竖栏 ===
      if (focusArea === 'commentRail') {
        if (e.key === 'ArrowLeft') {
          e.preventDefault(); setFocusArea('controls'); setFocusIdx(CONTROLS.indexOf('comments'));
          return true;
        }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const next = e.key === 'ArrowUp'
            ? Math.max(0, focusIdx - 1)
            : Math.min(comments.length - 1, focusIdx + 1);
          setFocusIdx(next);
          if (e.key === 'ArrowDown' && next >= comments.length - 3) loadComments(false);
          setTimeout(() => {
            const cards = document.querySelectorAll('.comment-card');
            if (cards[next]) cards[next].scrollIntoView({ block: 'nearest' });
          }, 30);
          return true;
        }
        if (e.key === 'Enter') { e.preventDefault(); pressComment(focusIdx); return true; }
        return false;
      }

      // === Tab row (相关推荐 / UP主投稿) ===
      if (focusArea === 'tabs') {
        e.preventDefault();
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          const keys = isMultiP ? ['parts', 'related', 'up'] : ['related', 'up'];
          let i = keys.indexOf(panelTab); if (i < 0) i = 0;
          i = e.key === 'ArrowRight' ? (i + 1) % keys.length : (i - 1 + keys.length) % keys.length;
          const next = keys[i];
          setPanelTab(next);
          setFocusIdx(0);
          if (next === 'up' && upVideos.length === 0) loadUpVideos(true);
          if (next === 'comments' && comments.length === 0) loadComments(true);
        } else if (e.key === 'ArrowUp') {
          closeRelatedPanel();
        } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
          const list = panelTab === 'parts' ? partsList : panelTab === 'up' ? upVideos : relatedVideos;
          // Empty/late data stays on the visible tab, never a phantom card.
          if (list.length) { setFocusArea('related'); setFocusIdx(0); scrollRelatedIntoView(0); }
        }
        return true;
      }

      // === Grid/list for the active tab ===
      // 相关推荐 / UP主投稿 / 选集 are 4-col grids; 评论 is a single-column list.
      if (focusArea === 'related') {
        const isComments = panelTab === 'comments';
        const RCOLS = isComments ? 1 : 4;
        const gridList = isComments ? comments
          : panelTab === 'parts' ? partsList : panelTab === 'up' ? upVideos : relatedVideos;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          if (focusIdx % RCOLS > 0) {
            setFocusIdx(prev => prev - 1);
            scrollRelatedIntoView(focusIdx - 1);
          }
          return true;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          if (focusIdx % RCOLS < RCOLS - 1 && focusIdx < gridList.length - 1) {
            setFocusIdx(prev => prev + 1);
            scrollRelatedIntoView(focusIdx + 1);
          }
          return true;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (focusIdx >= RCOLS) {
            const newIdx = focusIdx - RCOLS;
            setFocusIdx(newIdx);
            scrollRelatedIntoView(newIdx);
          } else {
            setFocusArea('tabs'); // top row → back up to the tab bar
          }
          return true;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          const nextIdx = focusIdx + RCOLS;
          if (nextIdx < gridList.length) {
            setFocusIdx(nextIdx);
            scrollRelatedIntoView(nextIdx);
          } else {
            if (isComments) loadComments(false);
            else if (panelTab === 'up') loadUpVideos(false);
            else loadMoreRelated();
          }
          return true;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          if (isComments) { pressComment(focusIdx); return true; } // 楼中楼 expand/page/collapse
          const rv = gridList[focusIdx];
          // 长按 = 弹卡片菜单(加入稍后再看),短按 = 播放。这块不走 useFocusable
          // (播放器自管 focusArea/focusIdx),所以长按在这里手搓:keydown 起表,
          // 到点就弹菜单并把这次 OK 标记为已消费,keyup 时不再当短按处理。
          if (rv && panelTab !== 'parts' && !e.repeat && !relHoldRef.current.timer) {
            relPlayRef.current = () => { if (onPlayNext) onPlayNext(rv); };
            relHoldRef.current = {
              fired: false,
              timer: setTimeout(() => {
                relHoldRef.current.fired = true;
                window.dispatchEvent(new CustomEvent('card-menu', { detail: rv }));
              }, 800),
            };
          } else if (rv && panelTab === 'parts' && onPlayNext) {
            onPlayNext(playPart(rv));
          }
          return true;
        }
        return false;
      }

      return false;
    };

    const handler = e => {
      const measured = ['none', 'scrub', 'controls'].includes(focusArea) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight');
      if (!measured) return handleKey(e);
      const started = performance.now(), paused = !!videoRef.current?.paused;
      try { return handleKey(e); }
      finally { controlTiming.handled(performance.now() - started, paused); }
    };
    setCustomKeyHandler(handler);
    return () => setCustomKeyHandler(null);
  }, [showPlayerSettings, focusedSettingId, closePlayerSettings, returnToSettings, endLikeHold, showDanmakuSettings, focusArea, focusIdx, qualities, showControls, showQuality, showRelated, showSubPanel, showSpeedPanel, applySpeed, ended, endNextIn, relatedVideos, partsList, isMultiP, panelTab, upVideos, comments, loadUpVideos, loadComments, onBack, onPlayNext, openControls, hideControlsLater, openRelatedPanel, closeRelatedPanel, endRelHold, changeQuality, scrubBy, commitScrub, clearScrub, subTracks, subLan, subOptions, applySubOption, fetchSubBody, pressControl, startLikeHold, pressComment, showCommentRail, recoverable, errorAction, retryPlayback]);

  const previewVideos = panelTab === 'parts' ? partsList : panelTab === 'up' ? upVideos : relatedVideos;
  // Keep the whole season for transport controls. Mount the next batch of
  // cards only when the remote or wheel reaches the last two visible rows.
  const shelfVideos = React.useMemo(() => panelTab === 'related' && previewVideos[0]?.isBangumi
    ? previewVideos.slice(0, episodeLimit) : previewVideos, [previewVideos, panelTab, episodeLimit]);
  useEffect(() => {
    if (focusArea === 'related' && shelfVideos.length < previewVideos.length && focusIdx >= episodeLimit - 8) {
      setEpisodeLimit(n => n + EPISODE_BATCH);
    }
  }, [focusArea, focusIdx, shelfVideos.length, previewVideos.length, episodeLimit]);
  const chooseRecommendation = useCallback(rv => {
    if (showRelated) onPlayNext?.(panelTab === 'parts' ? playPart(rv) : rv);
  }, [showRelated, onPlayNext, panelTab]);
  const hoverRecommendation = useCallback(i => {
    setFocusArea('related'); setFocusIdx(i);
    if (controlsTimer.current) clearTimeout(controlsTimer.current);
  }, []);
  controlsPinnedRef.current = engagementFeedback?.state === 'pending' || adjacentBusy || showPlayerSettings || showDanmakuSettings || ended || showRelated || showQuality || showSubPanel || showSpeedPanel
    || showCommentRail || focusArea === 'scrub';
  if (focusArea === 'controls' && CONTROLS[focusIdx]) lastControlRef.current = CONTROLS[focusIdx];
  // Size the viewport from full-sized shared cards, never compress the cards
  // to fit the old deck. Layout measurements run only on content/size changes;
  // the expand animation itself remains transform-only.
  useLayoutEffect(() => {
    const el = controlsElRef.current;
    const grid = el?.querySelector('.related-grid');
    const card = grid?.querySelector('.related-card');
    if (!card) return;
    const measure = () => {
      const gap = parseFloat(getComputedStyle(grid).rowGap) || 24;
      const height = `${card.offsetHeight * 2 + gap + 20}px`;
      if (el.style.getPropertyValue('--shelf-height') !== height) el.style.setProperty('--shelf-height', height);
    };
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(card);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, [previewVideos.length, previewVideos[0], panelTab, showCommentRail]);
  // CSS determines the shelf height (including wrapped controls). Measure only
  // layout-changing states, not each playback tick, and keep captions/previews
  // above the real shelf at 720p as well as the TV's 1080p layout.
  useLayoutEffect(() => {
    const measure = () => {
      const el = controlsElRef.current, progressEl = progressElRef.current;
      if (!showControls || !el || !progressEl) return;
      const page = el.closest('.player-page').getBoundingClientRect(), box = el.getBoundingClientRect();
      const shelf = el.querySelector('.player-related-scroll');
      const css = shelf && getComputedStyle(shelf);
      // The grid keeps a constant two-row layout. Only the whole shelf moves;
      // anchors target its resting position, with no React work per frame.
      const targetTranslate = shelf && !showRelated
        ? shelf.getBoundingClientRect().height - parseFloat(css.getPropertyValue('--preview-height')) : 0;
      const remaining = box.top - (page.top + el.offsetTop + targetTranslate);
      const deckTopEl = el.querySelector('.player-timeline-meta') || progressEl || el;
      const topEl = topBarElRef.current;
      const topBarBottom = topEl && showControls && !showRelated
        ? Math.max(0, topEl.getBoundingClientRect().bottom - page.top)
        : 0;
      const next = {
        previewBottom: Math.max(104, page.bottom - deckTopEl.getBoundingClientRect().top + remaining + 12),
        lift: Math.max(0, page.bottom - box.top + remaining - 56 + 12),
        progressBottom: Math.max(104, page.bottom - progressEl.getBoundingClientRect().top + remaining + 18),
        topBarBottom,
      };
      setControlsGeometry(previous => (
        previous.lift === next.lift
        && previous.progressBottom === next.progressBottom
        && previous.previewBottom === next.previewBottom
        && previous.topBarBottom === next.topBarBottom
      ) ? previous : next);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [showControls, showRelated, videoTitle, metaOwner, metaPubdate, argueMsg, aigcMsg, authorFollowers,
    loggedIn, subTracks.length, follow.available, follow.label, showCommentRail, previewVideos.length,
    partsList.length, streamFormat.video, currentQuality, currentSpeed, subLan]);

  useEffect(() => { shelfWheelRef.current = { at: 0, target: 0, direction: 0, delta: 0 }; }, [showRelated, panelTab]);

  // The feed's global wheel handler deliberately yields to the player. Own
  // the shelf gesture here, leaving the expanded list's native scrolling intact.
  useEffect(() => {
    const el = controlsElRef.current;
    if (!el) return;
    const wheel = event => {
      if (showPlayerSettings || showDanmakuSettings || !showControls || showQuality || showSubPanel || showSpeedPanel || !event.deltaY) return;
      if (Date.now() < shelfGestureUntilRef.current) { event.preventDefault(); return; }
      const list = el.querySelector('.player-related-scroll');
      if (!showRelated && event.deltaY > 0) {
        event.preventDefault(); openRelatedPanel();
      } else if (showRelated && event.deltaY < 0 && (!list || list.scrollTop <= 0)) {
        event.preventDefault(); closeRelatedPanel();
      } else if (showRelated && list) {
        event.preventDefault();
        const now = Date.now(), direction = event.deltaY > 0 ? 1 : -1;
        const previous = shelfWheelRef.current;
        const continuing = now - previous.at < 500 && previous.direction === direction;
        if (now - (previous.inputAt || 0) > 600 || previous.direction !== direction) previous.delta = 0;
        previous.inputAt = now;
        previous.direction = direction;
        previous.delta += event.deltaY;
        if (Math.abs(event.deltaY) < 100 && Math.abs(previous.delta) < 120) return;
        if (now - previous.at < 140) return;
        const card = list.querySelector('.related-card');
        if (!card) return;
        const stride = card.offsetHeight + (parseFloat(getComputedStyle(card.parentElement).rowGap) || 24);
        const maximum = Math.max(0, list.scrollHeight - list.clientHeight);
        const base = continuing ? previous.target : list.scrollTop;
        const target = Math.max(0, Math.min(maximum, base + direction * stride));
        shelfWheelRef.current = { at: now, inputAt: now, target, direction, delta: 0 };
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (typeof list.scrollTo === 'function') list.scrollTo({ top: target, behavior: reduced ? 'auto' : 'smooth' });
        else list.scrollTop = target;
        setFocusArea('related');
        setFocusIdx(Math.min(list.querySelectorAll('.related-card').length - 1, Math.floor(target / stride) * 4));
        if (direction > 0 && target >= maximum - 2) {
          if (panelTab === 'up') loadUpVideos(false);
          else if (panelTab === 'related') loadMoreRelated();
        }
      }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [showPlayerSettings, showDanmakuSettings, showControls, showRelated, showQuality, showSubPanel, showSpeedPanel, openRelatedPanel, closeRelatedPanel, panelTab, loadUpVideos, loadMoreRelated]);

  // Magic Remote: waving the pointer must summon the controls bar (the D-pad
  // path was the only way in). Throttled; ignored while a panel/end screen has
  // its own interaction going.
  const lastMoveRef = useRef(0);
  const handlePointerMove = useCallback(() => {
    if (pointerDismissedRef.current) return;
    const now = Date.now();
    if (now - lastMoveRef.current < 400) return;
    lastMoveRef.current = now;
    if (ended) return;
    if (!showControls) { setShowControls(true); setFocusArea('controls'); setFocusIdx(PRIMARY_CONTROLS.indexOf('play')); }
    if (!controlsPinnedRef.current) hideControlsLater();
  }, [ended, showControls, showSubPanel, showQuality, hideControlsLater]);

  const settingsOpen = showPlayerSettings || showQuality || showSubPanel || showSpeedPanel || showDanmakuSettings;
  const topBarVisible = showControls && !showRelated;
  const currentPartIndex = isMultiP && partsList.length > 1
    ? partsList.findIndex(p => p.cid === (cidRef.current || video?.cid))
    : -1;
  const partIndicator = currentPartIndex >= 0 ? `P${currentPartIndex + 1}/${partsList.length}` : '';
  const playbackBadges = [
    isPreview ? { key: 'preview', label: t('试看') } : null,
    streamFormat.video ? { key: 'quality', label: streamFormat.video } : null,
    currentSpeed !== 1 ? { key: 'speed', label: `${currentSpeed}x` } : null,
  ].filter(Boolean);

  return (
    <div className="player-page player-page-vod" onMouseMove={handlePointerMove}
      onWheelCapture={event => {
        if (!showControls && !loadErrorRef.current && !ended && event.deltaY) {
          event.stopPropagation(); openControls();
        }
      }}>
      {nerdInfo && <NerdInfo videoRef={videoRef} playerRef={shakaRef} transferRef={transferRef} audio={streamFormat.audio}
        topOffset={topBarVisible && controlsGeometry.topBarBottom > 88 ? Math.ceil(controlsGeometry.topBarBottom + 16) : undefined} />}
      <video ref={videoRef} className="player-video"
        style={showCommentRail ? { width: RAIL_VIDEO_WIDTH, height: RAIL_VIDEO_HEIGHT } : undefined} />
      {/* Same treatment as the live layout: 16:9 in a 1500-wide column leaves
          ~236px, so it carries the video's own metadata instead of black. */}
      {showCommentRail && !showControls && (
        <div className="player-comment-metadata" style={{
          position: 'absolute', top: RAIL_VIDEO_HEIGHT, left: 0, width: RAIL_VIDEO_WIDTH,
          height: `calc(100vh - 56.25vw + ${RAIL_W * 9 / 16}px)`,
          padding: '20px 44px', boxSizing: 'border-box', zIndex: 20,
          display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 10,
        }}>
          <div style={{ fontSize: 26, color: '#fff', fontWeight: 600, overflow: 'hidden',
            textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{titleMT(cleanTitle(videoTitle || ''))}</div>
          <div style={{ fontSize: 19, color: '#9aa0a8', display: 'flex', gap: 18 }}>
            {(upName || video?.owner?.name) && <span>{upName || video.owner.name}</span>}
            {stat.like > 0 && <span>👍 {formatCount(stat.like)}</span>}
            {stat.coin > 0 && <span>投币 {formatCount(stat.coin)}</span>}
            {stat.favorite > 0 && <span>⭐ {formatCount(stat.favorite)}</span>}
          </div>
        </div>
      )}


      {/* 评论竖栏 — same shape as the live chat rail: video shrinks, nothing
          is covered, and a ~420px column keeps the line length readable at
          3m viewing distance (a 1920-wide single column did not). */}
      {showCommentRail && (
        <div style={{
          position: 'absolute', top: 0, right: 0, width: RAIL_W, height: '100%',
          background: '#16161c', borderLeft: '1px solid #2b2c33',
          display: 'flex', flexDirection: 'column', zIndex: 45,
        }}>
          <div style={{ padding: '20px 22px 12px', borderBottom: '1px solid #2b2c33',
            fontSize: 20, color: '#fff', fontWeight: 600 }}>
            {commentCount ? t('评论 · {n}', { n: formatCount(commentCount) }) : t('评论')}
          </div>
          <div className="comment-rail-body" style={{ flex: 1, overflow: 'hidden', padding: '10px 14px 20px' }}>

            {comments.length === 0 ? (
              <div style={{ color: '#888', fontSize: 18, padding: '20px 4px' }}>
                {commentsLoading ? t('加载评论…') : t('暂无评论')}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {comments.map((c, i) => {
                  const av = proxyImg(c.avatar);
                  return (
                    <div key={c.rpid || i} className="comment-card"
                      onClick={() => pressComment(i)}
                      onMouseEnter={() => {
                        setFocusArea('commentRail'); setFocusIdx(i);
                        if (controlsTimer.current) clearTimeout(controlsTimer.current);
                      }}
                      style={{
                        display: 'flex', gap: 14, padding: '14px 12px', borderRadius: 8,
                        background: focusArea === 'commentRail' && focusIdx === i ? 'rgba(0,161,214,0.16)' : 'transparent',
                        outline: focusArea === 'commentRail' && focusIdx === i ? '3px solid var(--tv-focus)' : 'none',
                      }}>
                      <div style={{ width: 44, height: 44, borderRadius: '50%', background: '#1a1a2e', flexShrink: 0, overflow: 'hidden' }}>
                        {av && <img src={av} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 16, color: '#8ba7c0', marginBottom: 4 }}>
                        {c.uname}{c.time ? ' · ' + formatTime(c.time) : ''}
                        </div>
                        <div style={{ fontSize: 19, color: '#e1e1e6', lineHeight: 1.5, wordBreak: 'break-word' }}>
                        {c.message}
                        </div>
                        <div style={{ fontSize: 16, color: '#888', marginTop: 6 }}>
                        👍 {formatCount(c.like)}{c.replyCount ? ' · ' + t('{n} 条回复', { n: formatCount(c.replyCount) }) : ''}
                        </div>
                        {(() => {
                        // 楼中楼: expanded full list, else the free preview
                        const subs = c.expanded ? (c.subs || []) : (c.preview || []);
                        const hint = !c.replyCount ? null
                          : !c.expanded
                            ? (c.replyCount > subs.length ? t('展开 {n} 条回复', { n: formatCount(c.replyCount) }) : null)
                            : (c.subDone ? t('收起回复') : t('加载更多回复'));
                        if (subs.length === 0 && !hint) return null;
                        return (
                          <div style={{ marginTop: 8, padding: '8px 12px', background: 'rgba(255,255,255,0.05)', borderRadius: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {subs.map(s => (
                              <div key={s.rpid} style={{ fontSize: 17, color: '#c6c9d0', lineHeight: 1.45, wordBreak: 'break-word' }}>
                                <span style={{ color: '#8ba7c0' }}>{s.uname}: </span>{s.message}
                              </div>
                            ))}
                            {hint && (
                              <div style={{ fontSize: 16, color: '#6f87a0' }}>{hint}</div>
                            )}
                          </div>
                        );
                        })()}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {showPlayerSettings && <PlayerSettingsControls
        items={SETTINGS_CONTROLS.map(id => ({ id,
          label: id === 'quality' ? t('画质') : id === 'speed' ? t('倍速') : id === 'subtitle' ? t('字幕')
            : id === 'danmaku' ? t('弹幕') : id === 'follow' ? follow.label : t('弹幕设置'),
          value: id === 'quality' ? (autoQuality ? t('自动 · 最高可用') : streamFormat.video || QUALITY_MAP[currentQuality])
            : id === 'speed' ? (currentSpeed === 1 ? t('正常') : `${currentSpeed}x`)
            : id === 'subtitle' ? (subLan == null ? t('关') : t(subLan === 'x-mt' ? mtLanName(getLocale())
              : subtitleLanName(subLan, (subTracks.find(track => track.lan === subLan) || {}).lan_doc)))
            : id === 'danmaku' ? t(danmakuEnabled ? '开' : '关') : undefined,
          icon: id === 'danmakuSettings' ? 'settings' : id,
          active: id === 'danmaku' ? danmakuEnabled : undefined,
          opensPanel: ['quality', 'speed', 'subtitle', 'danmakuSettings'].includes(id),
        }))}
        focusedId={focusArea === 'settings' ? focusedSettingId : null}
        onFocus={id => { setFocusArea('settings'); setSettingsFocusId(id); }}
        onAction={pressControl} onClose={closePlayerSettings}
      />}
      {showDanmakuSettings && <DanmakuSettings maskStatus={maskStatus} onChange={setDanmakuSettings}
        onClose={() => returnToSettings('danmakuSettings')} />}
      <TimedDanmakuLayer preserveOnAppend videoRef={videoRef} maskSource={maskSource} onMaskStatus={setMaskStatus} settings={danmakuSettings} danmakus={danmakus} enabled={danmakuEnabled} fontScale={danmakuScale} paused={!playing}
        mtRef={dmMtActive ? dmMtRef : null} />

      <SubtitleLayer videoRef={videoRef} cues={subCues} enabled={subLan != null && !showRelated && scrubTarget == null}
        lead={(isAiLan(subLan) || subLan === 'x-mt') ? AI_LEAD : 0}
        liftPixels={showControls ? controlsGeometry.lift : 0} rightInset={showCommentRail ? RAIL_W : 0} fontScale={subtitleScale} />

      {buffering && !loading && !loadError && (
        <div className="player-buffering" role="status" aria-live="polite">
          <span className="spinner" />{t('正在缓冲…')}
        </div>
      )}
      {loading && (
        <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'rgba(0,0,0,0.8)', zIndex: 50 }}>
          <div className="loading"><div className="loading-spinner" />{t('加载中...')}</div>
        </div>
      )}

      {loadError && !loading && (
        <div className="player-error" style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          gap: 16, background: 'rgba(0,0,0,0.85)', zIndex: 50 }}>
          <div style={{ fontSize: 26, color: '#fff', maxWidth: 1100, textAlign: 'center', lineHeight: 1.5 }}>
            {errorMsg || t('视频加载失败')}
          </div>
          {/* 出错时给一条**能按下去的出路**,而不是只让用户"按返回键"。
              OK = 直接跳到 设置 → 网络诊断 并自动展开(owner 2026-08-21)。 */}
          {recoverable && <button className={`player-btn${errorAction === 0 ? ' focused' : ''}`}
            onMouseEnter={() => setErrorAction(0)} onClick={() => retryPlayback()}>{t('重试播放')}</button>}
          <button className={`player-btn${!recoverable || errorAction === 1 ? ' focused' : ''}`} style={{ marginTop: 6 }}
            onMouseEnter={() => setErrorAction(1)}
            onClick={() => { window.dispatchEvent(new CustomEvent('goto-diag')); }}>
            {t('去网络诊断')}
          </button>
          <div style={{ fontSize: 18, color: '#aaa' }}>
            {recoverable ? (autoRetryDelay ? t('稍后自动重试，也可按 OK 立即重试') : t('自动重试已停止，按 OK 重试或返回退出'))
              : errorMsg ? t('OK 打开网络诊断 · 返回键退出') : t('该视频源节点异常,请按返回键重试或换一个视频')}
          </div>
        </div>
      )}


      {/* Scrub bubble (thumb + chapter + time) — rendered at the ROOT on purpose:
          .player-controls is overflow-y:auto, which clipped the bubble (#11). */}
      {scrubTarget != null && duration > 0 && (() => {
        const pct = Math.min(100, Math.max(0, (scrubTarget / duration) * 100));
        const bubblePct = Math.min(88, Math.max(12, pct));
        const delta = Math.round(scrubTarget - currentTime);
        let thumb = null;
        if (videoshot && scrubPreviewTarget === scrubTarget) {
          const per = videoshot.xLen * videoshot.yLen;
          const total = videoshot.images.length * per;
          let f;
          if (videoshot.index && videoshot.index.length > 1) {
            f = 0;
            while (f < videoshot.index.length - 1 && videoshot.index[f + 1] <= scrubTarget) f++;
          } else {
            f = Math.floor((scrubTarget / duration) * total);
          }
          f = Math.max(0, Math.min(total - 1, f));
          const sheet = Math.floor(f / per), local = f % per;
          const col = local % videoshot.xLen, row = Math.floor(local / videoshot.xLen);
          // Frame size varies per video (160/480 wide). Cap upscaling at 1.5x —
          // a 160px frame stretched to 320px is visibly mushy (#11); large
          // 480px frames still downscale to a sharp 320px.
          const topReserve = Math.max(120, controlsGeometry.topBarBottom + 24);
          const SC = Math.min(320 / videoshot.w, 1.5, Math.max(48, window.innerHeight - controlsGeometry.previewBottom - topReserve) / videoshot.h);
          thumb = {
            url: proxyImgRaw(videoshot.images[sheet]),
            w: Math.round(videoshot.w * SC), h: Math.round(videoshot.h * SC),
            size: `${Math.round(videoshot.xLen * videoshot.w * SC)}px ${Math.round(videoshot.yLen * videoshot.h * SC)}px`,
            pos: `-${Math.round(col * videoshot.w * SC)}px -${Math.round(row * videoshot.h * SC)}px`,
          };
        }
        const ch = chapters.find(c => scrubTarget >= c.from && scrubTarget < c.to);
        return (
          <div className="player-scrub-preview" data-scrub-target={scrubTarget} style={{
            position: 'absolute',
            left: `calc(60px + ${bubblePct} * (100% - 120px) / 100)`,
            bottom: controlsGeometry.previewBottom, transform: 'translateX(-50%)',
            textAlign: 'center', pointerEvents: 'none', zIndex: 80,
          }}>
            {thumb && (
              <div style={{
                width: thumb.w, height: thumb.h,
                backgroundImage: `url(${thumb.url})`,
                backgroundSize: thumb.size, backgroundPosition: thumb.pos,
                borderRadius: 8, border: '3px solid rgba(255,255,255,0.9)',
                margin: '0 auto 8px', boxShadow: '0 4px 18px rgba(0,0,0,0.6)',
              }} />
            )}
            {ch && (
              <div style={{
                fontSize: 18, color: '#fff', marginBottom: 6,
                background: 'rgba(0,0,0,0.75)', padding: '3px 12px', borderRadius: 6,
                display: 'inline-block', maxWidth: 360,
                overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis',
              }}>{titleMT(ch.content)}</div>
            )}
            <div>
              <span style={{
                fontSize: 28, color: '#fff', fontWeight: 700,
                background: 'rgba(0,0,0,0.88)', padding: '8px 16px', borderRadius: 8,
              }}>
                {formatDuration(scrubTarget)}
                <span style={{ color: 'var(--tv-accent)', marginLeft: 12, fontSize: 22 }}>
                  {delta >= 0 ? `+${delta}s` : `${delta}s`}
                </span>
              </span>
            </div>
            <div className="player-scrub-hint">{t('松开后跳转 · 返回取消')}</div>
          </div>
        );
      })()}

      {/* End screen (YouTube-TV style): dim + up-next autoplay card */}
      {ended && (
        <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', background: 'rgba(0,0,0,0.55)' }} />
      )}
      {ended && endNextIn != null && relatedVideos[0] && (
        <div style={{
          position: 'absolute', top: '14%', left: '50%', transform: 'translateX(-50%)',
          textAlign: 'center', cursor: 'pointer',
        }}
          onClick={() => { // pointer click on the up-next card = OK (play now)
            const rv = relatedRef.current[0];
            setEndNextIn(null);
            if (rv && onPlayNext) onPlayNext(rv);
          }}>
          <div style={{ fontSize: 22, color: '#aeb4bd', marginBottom: 14, letterSpacing: 6 }}>{t('接下来播放')}</div>
          <div style={{
            width: 560, borderRadius: 12, overflow: 'hidden', margin: '0 auto',
            border: '1px solid rgba(255,255,255,0.16)',
            boxShadow: '0 18px 60px rgba(0,0,0,0.75)',
            background: '#0d1020',
          }}>
            <div style={{ width: '100%', height: 315, background: '#0a0d1a', position: 'relative' }}>
              {relatedVideos[0].pic && (
                <img src={proxyImg(relatedVideos[0].pic)} alt="" style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
              )}
              {/* quiet countdown: a thin progress line filling along the cover's bottom edge */}
              <div style={{ position: 'absolute', left: 0, bottom: 0, width: '100%', height: 3, background: 'rgba(255,255,255,0.18)' }}>
                <div style={{
                  height: '100%', background: 'rgba(255,255,255,0.85)',
                  width: `${Math.min(100, ((10 - endNextIn) / 10) * 100)}%`,
                  transition: 'width 1s linear',
                }} />
              </div>
            </div>
            <div style={{ padding: '14px 18px 6px', fontSize: 24, color: '#f0f0f0', lineHeight: 1.45, textAlign: 'left',
              overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
              {titleMT(cleanTitle(relatedVideos[0].title))}
            </div>
            {(relatedVideos[0].owner?.name || relatedVideos[0].pubdate) && (
              <div style={{ padding: '0 18px 14px', fontSize: 18, color: '#9aa0a8', textAlign: 'left' }}>
                {[cleanTitle(relatedVideos[0].owner?.name), formatTime(relatedVideos[0].pubdate)].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>
          <div style={{ marginTop: 14, fontSize: 20, color: '#9aa0a8' }}>
            {t('{n} 秒后自动播放', { n: endNextIn })}&nbsp;&nbsp;·&nbsp;&nbsp;{t('OK 立即播放')}&nbsp;&nbsp;·&nbsp;&nbsp;{t('其他键取消')}
          </div>
        </div>
      )}

      {/* Top header: video metadata on top-left, real-time wall clock on top-right */}
      <header ref={topBarElRef}
        className={`player-top-bar player-top-bar-vod${showCommentRail ? ' with-comment-rail' : ''}${topBarVisible ? '' : ' hidden'}`}
        style={showCommentRail ? { right: RAIL_W } : undefined}
        aria-hidden={!topBarVisible || undefined}>
        <div className="player-top-meta">
          <div className="player-title">{titleMT(cleanTitle(videoTitle))}</div>
          {(metaOwner || partIndicator || metaPubdate > 0 || playbackBadges.length > 0 || argueMsg || aigcMsg) && (
            <div className="player-author-meta">
              {metaOwner && <span className="player-author-identity"><span className="player-author-name">{metaOwner}</span>
                {authorFollowers != null && <span className="player-author-followers">{t('{n}粉丝', { n: formatCount(authorFollowers) })}</span>}
              </span>}
              {partIndicator && <span className="player-part-meta">{partIndicator}</span>}
              {metaPubdate > 0 && <span className="player-publish-meta">{new Date(metaPubdate * 1000).toLocaleDateString('zh-CN')}</span>}
              {playbackBadges.map(badge => <span key={badge.key} className="player-status-pill">{badge.label}</span>)}
              {/* Declarations as plain meta (owner: 常规展示,不要显眼) — same
                  gray, dot-separated like the rest of the line. */}
              {argueMsg && <span className="player-disclaimer">{titleMT(argueMsg)}</span>}
              {aigcMsg && <span className="player-disclaimer">{titleMT(aigcMsg)}</span>}
            </div>
          )}
        </div>
        <PlayerWallClock visible={topBarVisible} videoRef={videoRef} speed={currentSpeed} showEndTime={!ended} className="player-top-clock" />
      </header>

      {/* Controls bar */}
      <div ref={controlsElRef} className={`player-controls player-controls-vod ${showCommentRail ? 'with-comment-rail' : ''} ${showRelated || previewVideos.length > 0 ? 'has-recommendations' : ''} ${showRelated ? 'recommendations-open' : ''} ${showControls ? '' : 'hidden'}`} style={showCommentRail ? { right: RAIL_W } : undefined}>
        <div className="player-control-deck">
        <PlayerTimeline videoRef={videoRef} visible={showControls} chapters={chapters} scrubTarget={scrubTarget}
          progressElRef={progressElRef} queueOrApplySeek={queueOrApplySeek} hideControlsLater={hideControlsLater} />
        <PlayerPrimaryControls controlFocus={controlFocus} focusArea={focusArea} CONTROLS={CONTROLS}
          rel={rel} stat={stat} commentCount={commentCount} inToView={inToView} engagementFeedback={engagementFeedback}
          ended={ended} playing={playing} disabledControls={disabledControls} disabledControlsRef={disabledControlsRef}
          btnRefs={btnRefs} startLikeHold={startLikeHold} endLikeHold={endLikeHold} pressControl={pressControl}
          setFocusArea={setFocusArea} setFocusIdx={setFocusIdx} hideControlsLater={hideControlsLater}
          settingsOpen={settingsOpen} likeRing={likeRing} lastControlRef={lastControlRef} />
        </div>

        {/* Keep one grid mounted: a cropped preview grows into the shelf,
            so cards are never replaced halfway through the transition. */}
        {(showRelated || previewVideos.length > 0) && (
          <div className={`player-related-panel ${!showRelated ? 'player-recommendation-preview' : ''}`}
            role={!showRelated ? 'button' : undefined} tabIndex={-1}
            onClick={!showRelated ? openRelatedPanel : undefined}
            aria-label={!showRelated ? t('向下浏览视频') : undefined}>
            <div className="player-related-heading">
            {!showRelated && <span className="player-recommendation-hint"><span aria-hidden="true">↓</span>{t('向下浏览视频')}</span>}
            {showRelated && <div className="panel-tab-row">
              {(isMultiP
                ? [['parts', partsLabel], ['related', t('相关推荐')], ['up', upName ? t('UP主投稿 · {name}', { name: upName }) : t('UP主投稿')]]
                : [['related', t('相关推荐')], ['up', upName ? t('UP主投稿 · {name}', { name: upName }) : t('UP主投稿')]]
              ).map(([key, label]) => (
                <div key={key} style={{
                  padding: '6px 18px', fontSize: 18, borderRadius: 6, cursor: 'pointer',
                  color: panelTab === key ? '#fff' : '#e5e7eb',
                  background: panelTab === key ? '#3b3d46' : 'rgba(255,255,255,0.08)',
                  outline: focusArea === 'tabs' && panelTab === key ? '3px solid #fff' : 'none',
                }}
                  onMouseMove={() => { setFocusArea('tabs'); if (controlsTimer.current) clearTimeout(controlsTimer.current); }}
                  onClick={() => {
                    setPanelTab(key);
                    setFocusIdx(0);
                    if (key === 'up' && upVideos.length === 0) loadUpVideos(true);
                  }}>{label}</div>
              ))}
            </div>}
            </div>

            <div className="player-related-scroll">{(() => {
              if (shelfVideos.length === 0) {
                return <div style={{ color: '#888', fontSize: 18, padding: '20px 4px' }}>
                  {panelTab === 'up' ? (upMidRef.current ? t('加载中…') : t('暂无 UP 主信息')) : panelTab === 'parts' ? t('暂无选集') : t('暂无相关推荐')}
                </div>;
              }
              return (
                <PlayerRecommendationGrid list={shelfVideos} panelTab={panelTab} currentCid={cidRef.current}
                  focusedIndex={focusArea === 'related' ? focusIdx : -1} onChoose={chooseRecommendation} onHover={hoverRecommendation} />
              );
            })()}</div>
          </div>
        )}
      </div>

      {showSubPanel && <PlayerSettingsControls title={t('字幕')} panelClassName="ctrl-popup subtitle-popup" rowClassName="quality-option"
        items={subOptions.map(option => ({ id: option.key, label: option.label, icon: 'subtitle', active: (subLan || 'off') === option.key }))}
        focusedId={focusArea === 'subpanel' ? subOptions[focusIdx]?.key : null}
        onFocus={id => { setFocusArea('subpanel'); setFocusIdx(subOptions.findIndex(option => option.key === id)); }}
        onAction={id => { applySubOption(subOptions.find(option => option.key === id)); returnToSettings('subtitle'); }}
        onClose={() => returnToSettings('subtitle')} />}
      {showQuality && <PlayerSettingsControls title={t('画质')} panelClassName="ctrl-popup quality-popup" rowClassName="quality-option"
        items={qualities.map(q => ({ id: String(q.qn), label: q.label, icon: 'quality',
          active: q.qn === 'auto' ? autoQuality : !autoQuality && currentQuality === q.qn,
          value: q.qn >= 112 ? t('大会员') : undefined }))}
        focusedId={focusArea === 'quality' ? String(qualities[focusIdx]?.qn) : null}
        onFocus={id => { setFocusArea('quality'); setFocusIdx(qualities.findIndex(q => String(q.qn) === id)); }}
        onAction={id => { const q = qualities.find(q => String(q.qn) === id); if (q) { changeQuality(q.qn); returnToSettings('quality'); } }}
        onClose={() => returnToSettings('quality')} />}
      {showSpeedPanel && <PlayerSettingsControls title={t('倍速')} panelClassName="ctrl-popup speed-popup" rowClassName="quality-option"
        items={SPEED_OPTIONS.map(speed => ({ id: String(speed), label: speed === 1 ? t('正常') : `${speed}x`, icon: 'speed', active: currentSpeed === speed }))}
        focusedId={focusArea === 'speed' ? String(SPEED_OPTIONS[focusIdx]) : null}
        onFocus={id => { setFocusArea('speed'); setFocusIdx(SPEED_OPTIONS.indexOf(Number(id))); }}
        onAction={id => applySpeed(Number(id))} onClose={() => returnToSettings('speed')} />}

      {playerToast && <PlayerControlToast controlFocus={controlFocus} focusArea={focusArea} controls={CONTROLS}
        feedback={engagementFeedback} toast={playerToast} />}

      {/* End screen */}
    </div>
  );
}
