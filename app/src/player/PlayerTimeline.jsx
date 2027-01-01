import React, { memo, useSyncExternalStore } from 'react';
import { useMediaClock } from './useMediaClock';
import { t } from '../i18n';
import { formatDuration } from '../utils/format';
import { titleMT, useTitlesMT } from '../utils/titlemt';

export default memo(function PlayerTimeline({ videoRef, visible, chapters, scrub, progressElRef, queueOrApplySeek, hideControlsLater }) {
  useTitlesMT();
  const scrubTarget = useSyncExternalStore(scrub.subscribe, () => scrub.getSnapshot()?.target ?? null);
  const { currentTime, duration } = useMediaClock(videoRef, visible && scrubTarget == null, true);
  const selecting = scrubTarget != null;
  const displayTime = selecting ? scrubTarget : currentTime;
  const progress = duration > 0 ? Math.min(100, Math.max(0, displayTime / duration * 100)) : 0;
  return <>
        <div className="player-timeline-meta">
          <span className="player-time">
            {formatDuration(displayTime)} / {formatDuration(duration)}
            {(() => {
              const ch = chapters.find(c => currentTime >= c.from && currentTime < c.to);
              return ch ? <span style={{ color: '#7ecbff', marginLeft: 10 }}>· {titleMT(ch.content)}</span> : null;
            })()}
          </span>
        </div>
        <div ref={progressElRef} className={`player-progress-bar ${selecting ? 'scrubbing focused' : ''}`} style={{ cursor: 'pointer' }}
          role="slider" aria-label={t('播放进度')} aria-valuemin={0} aria-valuemax={Math.floor(duration) || 0}
          aria-valuenow={Math.floor(displayTime)} aria-valuetext={formatDuration(displayTime)} tabIndex={-1}
          onClick={(e) => {
            // Pointer click-to-seek: generous target courtesy of the row itself.
            if (!(duration > 0)) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const frac = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            queueOrApplySeek(frac * duration);
            hideControlsLater();
          }}>
          <div className="player-progress-fill" style={{ width: '100%', transformOrigin: 'left center', transform: `scaleX(${progress / 100})` }} />
          {/* Chapter boundaries (YouTube-style segment gaps) */}
          {chapters.length > 1 && duration > 0 && chapters.slice(1).map((c, i) => (
            <div key={i} style={{
              position: 'absolute', left: `${(c.from / duration) * 100}%`, top: 0,
              width: 3, height: '100%', background: 'rgba(0,0,0,0.85)',
            }} />
          ))}
          {scrubTarget != null && duration > 0 && (
            <div className="player-progress-cursor" style={{ left: `${progress}%` }} />
          )}
        </div>
  </>;
});

export const PlayerScrubPreview = memo(function PlayerScrubPreview({ scrub, videoRef, chapters, videoshot, controlsGeometry, proxyImgRaw }) {
  useTitlesMT();
  const selection = useSyncExternalStore(scrub.subscribe, scrub.getSnapshot);
  const duration = videoRef.current?.duration;
  if (!selection || !(duration > 0)) return null;
  const scrubTarget = selection.target;
  const currentTime = videoRef.current.currentTime;
  const pct = Math.min(100, Math.max(0, (scrubTarget / duration) * 100));
  const bubblePct = Math.min(88, Math.max(12, pct));
  const delta = Math.round(scrubTarget - currentTime);
  let thumb = null;
  if (videoshot && selection.preview) {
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
});
