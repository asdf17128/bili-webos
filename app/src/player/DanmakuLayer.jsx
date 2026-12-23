import { useDanmakuMask } from './useDanmakuMask';
import React, { memo, useRef, useEffect, useCallback } from 'react';

import { normalizeDanmaku, appendDanmaku } from './danmakuSettings';
import { useDanmakuMerge } from './danmakuMerge';
const MAX_WINDOW_ITEMS = 128;
// Count larger bursts without raising the budget for lane placement or
// creating more animation layers on a TV.
const MAX_MERGE_ITEMS = 1024;

// Lists arrive sorted by media time. Seeking into a long video must not scan
// all preceding comments twice a second on the TV's main thread.
function lowerBound(items, time) {
  let lo = 0, hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (items[mid].time < time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// Keep original list indices for translation; pending translations may retry
// within the display window without ever flashing the original Chinese text.
export default memo(function DanmakuLayer({ danmakus, currentTime, enabled, paused = false, fontScale = 1, mtRef = null, settings = {}, preserveOnAppend = false, videoRef, maskSource, onMaskStatus }) {
  const containerRef = useRef(null);
  useDanmakuMask(containerRef, videoRef, maskSource, enabled && settings.danmakuMask === true, onMaskStatus);
  const renderedRef = useRef(new Set());
  const options = normalizeDanmaku({ ...settings, danmakuScale: fontScale });
  const merger = useDanmakuMerge(enabled && options.danmakuMerge, paused);
  const signature = JSON.stringify(options);
  const trackRef = useRef([]);
  const lastTimeRef = useRef(null);
  const clockRef = useRef({ stamp: performance.now(), time: 0, paused });

  const clear = useCallback(() => {
    merger?.clear();
    renderedRef.current.clear();
    trackRef.current = [];
    lastTimeRef.current = null;
    if (containerRef.current) containerRef.current.textContent = '';
  }, [merger]);
  useEffect(clear, [signature, enabled, clear]);
  useEffect(() => {
    if (!preserveOnAppend) clear();
  }, [danmakus, preserveOnAppend, clear]);
  useEffect(() => {
    // Even a short scrub can replay a comment already counted.
    const video = videoRef?.current;
    if (!merger || !video) return;
    video.addEventListener('seeking', clear);
    return () => video.removeEventListener('seeking', clear);
  }, [merger, videoRef, clear]);

  useEffect(() => {
    const clock = clockRef.current, stamp = performance.now();
    if (!clock.paused) clock.time += (stamp - clock.stamp) / 1000;
    clock.stamp = stamp; clock.paused = paused;
    const container = containerRef.current;
    if (!enabled || !danmakus || !container) return;
    const now = currentTime, last = lastTimeRef.current;
    // Clear stale text for both forward and backward seeks, including replay.
    if (last !== null && (now < last - 1.5 || now > last + 2)) clear();
    lastTimeRef.current = now;
    if (paused) return;
    const start = lowerBound(danmakus, now - 1);
    // Counts can grow only when each repeat actually reaches the playhead.
    const cutoff = merger ? now : now + 0.3;
    // Remember only the current window, not every comment in a multi-hour film.
    const limit = Math.min(danmakus.length, start + (merger ? MAX_MERGE_ITEMS : MAX_WINDOW_ITEMS));
    const rendered = new Set();
    for (let i = start; i < limit; i++) {
      const dm = danmakus[i];
      if (dm.time > cutoff) break;
      const key = preserveOnAppend ? (dm.id || [dm.time, dm.mode, dm.text].join('|')) : i;
      if (renderedRef.current.has(key) || rendered.has(key)) { rendered.add(key); continue; }
      const text = mtRef ? mtRef.current?.get(i) : dm.text;
      if (!text) continue;
      // A full lane may become available on the next media tick. Retry only
      // within the one-second source window; no unbounded delayed queue.
      const countOnly = i >= start + MAX_WINDOW_ITEMS;
      if (appendDanmaku(container, trackRef.current, dm, text, clock.time, options, merger, countOnly)) rendered.add(key);
    }
    renderedRef.current = rendered;
  }, [currentTime, danmakus, enabled, paused, fontScale, signature, mtRef, preserveOnAppend, merger, clear]);

  if (!enabled) return null;
  return <div ref={containerRef} className={'danmaku-container' + (paused ? ' danmaku-paused' : '')}
    onAnimationEnd={e => { if (e.target.parentNode === e.currentTarget) e.target.remove(); }} />;
});
