import CardGrid from '../components/CardGrid';
import React, { memo, useLayoutEffect, useRef, useState } from 'react';
import { VideoCardView } from '../components/VideoCard';
import { t } from '../i18n';

// Focus moves frequently during playback. Build the image URL and pointer
// handlers inside this boundary so other cards can skip the entire render.
const RecommendationCard = memo(function RecommendationCard({
  video, index, isPart, nowPlaying, focused, onChoose, onHover,
}) {
  return <VideoCardView
    video={video}
    cols={4}
    className="related-card"
    focused={focused}
    badgeText={nowPlaying ? t('▶ 播放中') : undefined}
    imgLoading={index < 8 ? 'eager' : 'lazy'}
    showProgress={!(isPart && video.page != null)}
    cardProps={{
      'data-shelf-index': index,
      onClick: () => onChoose(video),
      onMouseMove: () => onHover(index),
    }}
  />;
});

// Only two rows fit. Keep two extra on each side for smooth navigation,
// regardless of whether the source is a season, a collection or a feed.
const COLS = 4;
const BUFFER = 2;
const ROWS = 2 + 2 * BUFFER;

export function jumpTo(viewport, top) {
  const previous = viewport.style.scrollBehavior;
  viewport.style.scrollBehavior = 'auto';
  viewport.scrollTop = top;
  viewport.style.scrollBehavior = previous;
}

export default memo(function PlayerRecommendationGrid({ list, panelTab, currentCid, showCommentRail, focusedIndex, onChoose, onHover }) {
  const gridRef = useRef(null);
  const stride = useRef(0);
  const [start, setStart] = useState(0);
  const rows = Math.ceil(list.length / COLS);
  const maxStart = Math.max(0, rows - ROWS);
  const first = Math.min(start, maxStart);
  const offset = first * COLS;

  useLayoutEffect(() => {
    const grid = gridRef.current;
    const viewport = grid.parentElement;
    const controls = grid.closest('.player-controls-vod');
    const measure = () => {
      const card = grid.firstElementChild;
      if (!card) return;
      const gap = parseFloat(getComputedStyle(grid).rowGap) || 24; // flex fallback uses margins
      const height = parseFloat(getComputedStyle(card).height) || card.offsetHeight;
      if (!(height > 0)) return;
      const previous = stride.current;
      if (previous === height + gap) return;
      // Keep the same row in view when the comment rail narrows the grid.
      const row = previous ? viewport.scrollTop / previous : 0;
      stride.current = height + gap;
      const shelf = `${height * 2 + gap + 20}px`;
      if (controls.style.getPropertyValue('--shelf-height') !== shelf) controls.style.setProperty('--shelf-height', shelf);
      grid.style.setProperty('--shelf-stride', stride.current + 'px');
      if (row || viewport.scrollTop) jumpTo(viewport, row * stride.current);
    };
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(grid);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, [showCommentRail]); // Earlier webOS versions lack ResizeObserver.

  useLayoutEffect(() => {
    if (!maxStart) return;
    const viewport = gridRef.current.parentElement;
    let last = -1;
    const scroll = () => {
      if (!stride.current) return;
      const row = Math.floor(viewport.scrollTop / stride.current);
      const next = Math.min(maxStart, Math.max(0, row - BUFFER));
      if (next !== last) { setStart(next); last = next; }
    };
    scroll();
    viewport.addEventListener('scroll', scroll, { passive: true });
    return () => viewport.removeEventListener('scroll', scroll);
  }, [maxStart]);

  // A held direction can outrun native smooth scrolling. Jump directly to a
  // distant focus target so it is mounted before the next paint and keypress.
  useLayoutEffect(() => {
    if (focusedIndex < 0 || !maxStart) return;
    const row = Math.floor(focusedIndex / COLS);
    if (row >= first && row < first + ROWS) return;
    const viewport = gridRef.current.parentElement;
    jumpTo(viewport, Math.max(0, row - 1) * stride.current);
    setStart(Math.min(maxStart, Math.max(0, row - 1 - BUFFER)));
  }, [focusedIndex, maxStart]);

  return (
    <CardGrid ref={gridRef} className="related-grid" cols={COLS} style={maxStart ? {
      paddingTop: `calc(var(--shelf-stride) * ${first})`,
      paddingBottom: `calc(var(--shelf-stride) * ${maxStart - first})`,
    } : undefined}>
      {list.slice(offset, offset + ROWS * COLS).map((video, i) => {
        const index = offset + i;
        return <RecommendationCard
          key={index}
          video={video}
          index={index}
          isPart={panelTab === 'parts'}
          nowPlaying={panelTab === 'parts' && video.cid === currentCid}
          focused={focusedIndex === index}
          onChoose={onChoose}
          onHover={onHover}
        />;
      })}
    </CardGrid>
  );
});
