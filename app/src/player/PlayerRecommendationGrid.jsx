import React, { memo } from 'react';
import { VideoCardView } from '../components/VideoCard';
import { thumbUrl } from '../utils/thumb';
import { t } from '../i18n';

// Focus moves frequently during playback. Build the image URL and pointer
// handlers inside this boundary so other cards can skip the entire render.
const RecommendationCard = memo(function RecommendationCard({
  video, index, isPart, nowPlaying, focused, onChoose, onHover,
}) {
  const thumb = thumbUrl(video.pic || video.cover || '', 4);
  return <VideoCardView
    video={video}
    thumb={thumb}
    className="related-card"
    focused={focused}
    badgeText={nowPlaying ? t('▶ 播放中') : null}
    imgLoading={index < 8 ? 'eager' : 'lazy'}
    showProgress={!(isPart && video.page != null)}
    cardProps={{
      onClick: () => onChoose(video),
      onMouseMove: () => onHover(index),
    }}
  />;
});

export default memo(function PlayerRecommendationGrid({ list, panelTab, currentCid, focusedIndex, onChoose, onHover }) {
  return (
    <div className="related-grid video-grid cols-4" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 24 }}>
      {list.map((video, index) => (
        <RecommendationCard
          key={video.cid || video.bvid || index}
          video={video}
          index={index}
          isPart={panelTab === 'parts'}
          nowPlaying={panelTab === 'parts' && video.cid === currentCid}
          focused={focusedIndex === index}
          onChoose={onChoose}
          onHover={onHover}
        />
      ))}
    </div>
  );
});
