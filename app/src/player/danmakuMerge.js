import { useLayoutEffect, useMemo } from 'react';

const WINDOW_SECONDS = 3;
const HOLD_SECONDS = 5;

function holdAtCenter(group, now) {
  const { node, lane } = group;
  lane.kind = 'fixed';
  lane.end = now + HOLD_SECONDS;
  const label = document.createElement('span');
  label.className = 'danmaku-merged-text';
  label.textContent = node.textContent;
  node.textContent = '';
  node.appendChild(label);
  node.style.setProperty('--dm-opacity', node.style.opacity);
  // Fixed messages clip their own text. The label now owns the ellipsis.
  node.style.overflow = 'visible';
  node.style.animationDuration = HOLD_SECONDS + 's';
  node.classList.add('danmaku-merged');
}

function showCount(group) {
  if (!group.badge) {
    const badge = document.createElement('span');
    badge.className = 'danmaku-count';
    badge.addEventListener('animationend', () => badge.classList.remove('incoming'));
    group.node.appendChild(badge);
    group.badge = badge;
  }
  // Level up on the displayed count, never on a queued burst. A rapid
  // sequence shares the current pulse instead of flashing at 30 Hz.
  if (group.shown >= 100) group.badge.classList.add('combo-100');
  else if (group.shown >= 10) group.badge.classList.add('combo-10');
  group.badge.textContent = ' ×' + group.shown;
  group.badge.classList.add('incoming');
}

// One short-lived timer per overlay, only while there are counts to reveal.
// Media ticks can deliver many comments together. Advance the suffix towards
// the number actually received, never ahead. Further repeats don't extend
// the hold or restart the animation.
export function createDanmakuMerger() {
  const groups = new Map(), pending = new Set();
  let timer = null, paused = false;
  function schedule() {
    if (!paused && pending.size && timer === null) timer = setTimeout(advance, 33);
  }
  function advance() {
    timer = null;
    pending.forEach(group => {
      if (!group.node.parentNode) { pending.delete(group); return; }
      // Show ×2 first, then step through ordinary counts individually. Bound
      // even a large burst to ~1.5 seconds so the final count stays legible.
      const step = group.shown === 1 ? 1 : Math.ceil(group.total / 45);
      group.shown = Math.min(group.total, group.shown + step);
      showCount(group);
      if (group.shown === group.total) pending.delete(group);
    });
    schedule();
  }
  return {
    remember(key, time, node, lane) {
      // At most one entry per visible comment, bounded by the density cap.
      groups.forEach((group, text) => { if (!group.node.parentNode) groups.delete(text); });
      lane.mergeUntil = time + WINDOW_SECONDS;
      groups.set(key, { node, lane, time, shown: 1, total: 1 });
    },
    add(key, time, now) {
      const group = groups.get(key);
      if (!group?.node.parentNode || time < group.time || now >= group.lane.end) return false;
      // Only the initial pair must be within three source seconds. Once
      // centered, route repeats to that single node until its fixed expiry.
      if (group.total === 1) {
        if (time > group.lane.mergeUntil) return false;
        holdAtCenter(group, now);
      }
      group.total++;
      pending.add(group);
      schedule();
      return true;
    },
    setPaused(value) {
      paused = value;
      if (paused) { clearTimeout(timer); timer = null; }
      else schedule();
    },
    clear() {
      clearTimeout(timer); timer = null;
      groups.clear(); pending.clear();
    },
  };
}

export function useDanmakuMerge(enabled, paused = false) {
  const merger = useMemo(() => enabled ? createDanmakuMerger() : null, [enabled]);
  useLayoutEffect(() => () => merger?.clear(), [merger]);
  useLayoutEffect(() => merger?.setPaused(paused), [merger, paused]);
  return merger;
}
