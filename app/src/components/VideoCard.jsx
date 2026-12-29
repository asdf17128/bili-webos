import React, { useCallback, useEffect, useSyncExternalStore, useRef, useState } from 'react';
import { useFocusable } from '../hooks/useFocus';
import { formatCount, formatDuration, formatTime, cleanTitle } from '../utils/format';
import { thumbUrl } from '../utils/thumb';
import { perfFlag } from '../utils/perfFlags';
import { storage } from '../utils/storage';
import { t } from '../i18n';
import Icon from './Icon';
import './video-card.css';
import { mark } from '../utils/perf';
import { titleMT, useTitlesMT } from '../utils/titlemt';

// All card thumbnails use the same viewport and preload distance.
const thumbCallbacks = new Map();
let thumbObserver;
function observeThumb(el, callback) {
  if (!thumbObserver) {
    thumbObserver = new IntersectionObserver(entries => {
      for (const entry of entries) thumbCallbacks.get(entry.target)?.(entry);
    }, { rootMargin: '1080px 0px' });
  }
  thumbCallbacks.set(el, callback);
  thumbObserver.observe(el);
  return () => {
    if (!thumbCallbacks.delete(el)) return;
    thumbObserver.unobserve(el);
    if (!thumbCallbacks.size) {
      thumbObserver.disconnect();
      thumbObserver = null;
    }
  };
}

const subscribeProgress = notify => storage.onProgressChange(notify);

function cardBadge(video) {
  if (video.isLive) {
    if (video.liveStatus === 0) return t('未开播');
    if (video.liveStatus === 2) return t('轮播');
    return t('直播');
  }
  if (video.followedSeries) return video.isNew ? t('有更新') : video.cardBadge;
  return video.cardBadge || (video.isBangumi || video.badge === '番剧' ? t('番剧') : null);
}

/**
 * Shared 10-foot video card layout used by browse grids and player shelves.
 * Callers own focus registration and image-loading strategy.
 */
export const VideoCardView = React.memo(function VideoCardView({
  video,
  cols = 4,
  resume = false,
  className = '',
  focused = false,
  followed = false,
  badgeText = cardBadge(video),
  eager = true,
  imgLoading,
  showProgress = true,
  holderRef,
  imgRef,
  onImgLoad,
  onImgError,
  cardProps = {},
}) {
  // Non-zh UIs machine-translate card titles (no-op subscription on zh).
  useTitlesMT();

  // Refresh the resume bar when the player exits (fires once per exit).
  const localProgress = useSyncExternalStore(subscribeProgress, () => {
    // The continue-watching action targets an exact server part and time.
    if (!showProgress || resume) return 0;
    if (video.followedSeries) return storage.getSeriesProgress(video);
    const entry = video.bvid && !video.isLive && storage.getProgress(video.bvid);
    return entry ? entry.progress / entry.duration : 0;
  });

  const thumb = thumbUrl(video.pic || video.cover || '', cols);
  const viewCount = video.stat?.view ?? video.play;
  const title = cleanTitle(video.title);
  const duration = video.duration;
  const overlayText = video.followedSeries ? video.updateText
    : typeof duration === 'number' ? formatDuration(duration) : duration;
  let caption = video.followedSeries ? video.progressText || t('未观看') : video.owner?.name;
  if (video.followedSeries && localProgress) {
    const n = localProgress.label;
    const episode = /^\d+$/.test(n) ? t('第{n}话', { n }) : n;
    const time = localProgress.last_time === -1 ? t('已看完') : formatDuration(localProgress.last_time);
    caption = episode ? episode + ' · ' + time : time;
  }
  const progress = (video.followedSeries ? localProgress?.fraction : localProgress) || (video.progress > 0 && duration > 0 ? video.progress / duration : 0);
  const Tag = resume ? 'button' : 'div';
  const baseClass = resume ? 'resume-card' : 'video-card';

  return (
    <Tag {...cardProps} className={`${baseClass}${className ? ' ' + className : ''}${focused ? ' focused' : ''}`}
      role={resume ? undefined : 'button'} aria-label={resume ? undefined : title}>
      <div className="video-card-thumb" ref={holderRef}>
        {thumb && <span className="video-card-placeholder" aria-hidden="true">{t('封面暂不可用')}</span>}
        {thumb && eager && <img src={thumb} alt="" decoding="async" loading={imgLoading}
          ref={imgRef}
          onLoad={e => {
            e.currentTarget.classList.add('image-ready');
            e.currentTarget.style.visibility = '';
            e.currentTarget.parentElement?.classList.remove('image-failed');
            onImgLoad?.(e);
          }}
          onError={e => {
            e.currentTarget.style.visibility = 'hidden';
            e.currentTarget.parentElement?.classList.add('image-failed');
            onImgError?.(e);
          }} />}
        {!thumb && <span className="video-card-missing">{t('封面暂不可用')}</span>}
        {resume && <span className="resume-play"><Icon name="play" size={20} /></span>}
        {badgeText && <span className="video-card-live">{badgeText}</span>}
        {!resume && !video.isLive && overlayText != null && overlayText !== '' && (
          <span className="video-card-duration">
            {overlayText}
          </span>
        )}
        {showProgress && progress > 0 && (
          <div className="video-card-progress"><i style={{ width: `${Math.min(100, progress * 100)}%` }} /></div>
        )}
      </div>
      <div className={resume ? 'resume-info' : 'video-card-info'}>
        <div className={resume ? 'resume-title' : 'video-card-title'}>{titleMT(title)}</div>
        {resume ? <div className="resume-position">
          {t('看到 {time}', { time: formatDuration(video.progress) })}<Icon name="arrow" size={18} />
        </div> : <div className="video-card-meta">
          <div className="video-card-author">
            {caption && <span>{cleanTitle(caption)}</span>}
            {followed && <span className="followed-badge">{t('已关注')}</span>}
          </div>
          <div className="video-card-stats">
            {viewCount != null && <span>{formatCount(viewCount)}{video.isLive ? t('人气') : t('播放')}</span>}
            {video.pubdate ? <span>{formatTime(video.pubdate)}</span> : null}
          </div>
        </div>}
      </div>
    </Tag>
  );
});

export default React.memo(function VideoCard({
  video, focusId, row, col, group, onSelect, onLongPress, onNavigate, followed = false,
  cols = storage.getGridCols(),
}) {
  const handleSelect = useCallback(() => {
    onSelect?.(video);
  }, [video, onSelect]);

  // 长按 OK:默认弹卡片菜单(加入/移出稍后再看)。页面可以传 onLongPress 覆盖。
  // 菜单挂在根节点(App 接 'card-menu' 事件),不从这里穿 props 到 6 个页面。
  const handleLongPress = useCallback(() => {
    if (onLongPress) { onLongPress(video); return; }
    window.dispatchEvent(new CustomEvent('card-menu', { detail: video }));
  }, [video, onLongPress]);

  const { props, isFocused } = useFocusable({
    id: focusId, row, col, group, onSelect: handleSelect,
    // A season has no UGC watch-later or creator action.
    onLongPress: video.followedSeries ? undefined : handleLongPress,
    onNavigate,
  });

  // 浏览器内置的 loading=lazy 触发时机不可控:真机实测"卡片挂载→图片显示"
  // p50 638ms,而请求本身只要 254ms —— 中间 ~384ms 是它在等元素"足够接近视口"。
  // 电视是整屏滚动、行距固定,我们比浏览器更清楚什么时候该开始加载,所以改成
  // 自己用 IntersectionObserver 判定,提前一屏(rootMargin)就开始。
  // 边界:只提前**一屏**,不是全部预载 —— 一次性把 100+ 张图解码出来,
  // 在 deviceMemory=2GB 的机器上是灾难(每张解码后 0.44MB)。
  // IntersectionObserver 从 Chrome 51 起就有,webOS 5(Chrome 68)也支持。
  const [eager, setEager] = useState(false);
  const holderRef = useRef(null);
  useEffect(() => {
    if (!perfFlag('eagerImages')) { eagerT.current = mountT.current; setEager(true); return; }
    if (typeof IntersectionObserver !== 'function') { eagerT.current = mountT.current; setEager(true); return; }
    const el = holderRef.current;
    if (!el) return;
    // 双向:进视口前一屏加载,离开视口两屏之外**卸掉**。
    // 依据:真机 CPU 采样(2026-08-31)显示主线程 66% 空闲、我们的 JS 只占 ~250ms,
    // 而引擎内部(布局/绘制/解码)占 2169ms —— 100+ 张卡片的位图全程常驻是
    // 引擎侧的主要负担(每张解码后约 0.44MB)。卡片框不动,只释放 <img>,
    // 所以滚动几何完全不受影响(那块历史上出过 bug,不碰)。
    const stop = observeThumb(el, e => {
      // Chrome 51–57 has IntersectionObserver but lacks isIntersecting.
      // Preserve modern edge-touch semantics when the boolean is available.
      if (typeof e.isIntersecting === 'boolean' ? e.isIntersecting : e.intersectionRatio > 0) {
        eagerT.current = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        setEager(true);
        // 加载过就不用再盯着了 —— 100+ 个 observer 一直活着,会在每次滚动时
        // 都参与计算,吃掉按键→绘制这条关键路径(实测跟手 p50 24.2→29.5ms)。
        // 只有开了"离屏卸载"才需要继续观察。
        if (!perfFlag('unloadOffscreen')) stop();
      }
      else if (perfFlag('unloadOffscreen')) {
        // rootMargin 只有一个,所以用交叉比例 + 距离判断:完全离开且远离才卸
        const r = e.boundingClientRect;
        if (r.bottom < -1080 || r.top > 1080 * 2) setEager(false);
      }
    });
    return stop;
  }, []);

  // 图片:从卡片挂载到缩略图 onload。占位灰块停留多久,用户是直接看得见的。
  // 用户实际盯着灰块的时间 = 从**决定加载**到图片出现,而不是从卡片挂载算起
  // ——卡片是一次性全挂载的,深处的行挂载后要等滚到才加载,把那段等待算进来
  // 会把指标撑大好几倍,还会掩盖真正的问题(2026-08-31 发现)。
  const eagerT = useRef(0);
  const mountT = useRef((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now());
  const imgRef = useRef(null);
  const handleImgLoad = useCallback(() => {
    mark('img', ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - (eagerT.current || mountT.current));
  }, []);
  const handleImgError = useCallback(() => {
    mark('img-fail', 0);
  }, []);

  return (
    <VideoCardView
      video={video}
      cols={cols}
      focused={isFocused}
      followed={followed}
      eager={eager}
      holderRef={holderRef}
      imgRef={imgRef}
      onImgLoad={handleImgLoad}
      onImgError={handleImgError}
      cardProps={props}
    />
  );
});
