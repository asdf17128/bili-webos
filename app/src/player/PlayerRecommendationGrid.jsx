import CardGrid from '../components/CardGrid';
import React, { memo } from 'react';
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
      onClick: () => onChoose(video),
      onMouseMove: () => onHover(index),
    }}
  />;
});

export default memo(function PlayerRecommendationGrid({ list, panelTab, currentCid, focusedIndex, onChoose, onHover }) {
  return (
    <CardGrid className="related-grid" cols={4}>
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
    </CardGrid>
  );
});
