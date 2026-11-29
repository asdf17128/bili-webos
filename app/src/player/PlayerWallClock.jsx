import React, { memo, useEffect, useState } from 'react';
import { t } from '../i18n';
import { computeEstimatedEndTime, formatWallTime, msUntilNextMinute } from './wallClock';

/**
 * Isolated minute-aligned wall clock for player overlays.
 * Keeps all timer and media-event subscriptions local so PlayerPage/LivePlayerPage never re-render on ticks.
 */
export default memo(function PlayerWallClock({
  visible,
  videoRef = null,
  speed = 1,
  showEndTime = false,
  className = '',
}) {
  const read = () => {
    const now = Date.now();
    const media = videoRef?.current;
    const endTime = showEndTime && media
      ? computeEstimatedEndTime(now, media.currentTime || 0, media.duration || 0, speed)
      : null;
    return { time: formatWallTime(new Date(now)), endTime };
  };

  const [clock, setClock] = useState(read);

  useEffect(() => {
    if (!visible) return;
    let timer = null;
    let active = true;

    const refresh = () => {
      if (!active) return;
      const next = read();
      setClock(prev => (prev.time === next.time && prev.endTime === next.endTime ? prev : next));
    };

    const scheduleNextMinute = () => {
      if (!active) return;
      timer = setTimeout(() => {
        refresh();
        scheduleNextMinute();
      }, msUntilNextMinute(Date.now()));
    };

    refresh();
    scheduleNextMinute();

    const media = showEndTime ? videoRef?.current : null;
    const events = ['seeked', 'loadedmetadata', 'durationchange', 'play', 'pause', 'ended'];
    if (media) events.forEach(name => media.addEventListener(name, refresh));

    return () => {
      active = false;
      if (timer !== null) clearTimeout(timer);
      if (media) events.forEach(name => media.removeEventListener(name, refresh));
    };
  }, [visible, videoRef, speed, showEndTime]);

  return (
    <div className={`player-wall-clock ${className}`.trim()} aria-label={t('当前时间')}>
      <span className="player-clock-time">{clock.time}</span>
      {showEndTime && clock.endTime && (
        <span className="player-clock-end">{t('{time} 结束', { time: clock.endTime })}</span>
      )}
    </div>
  );
});
