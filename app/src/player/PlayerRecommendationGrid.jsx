import React, { memo } from 'react';
import { VideoCardView } from '../components/VideoCard';
import { thumbUrl } from '../utils/thumb';
import { t } from '../i18n';

export default memo(function PlayerRecommendationGrid({ list, panelTab, currentCid, focusedIndex, onChoose, onHover }) {
  return (
    <div className="related-grid video-grid cols-4" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 24 }}>
      {list.map((rv, i) => {
        const thumb = thumbUrl(rv.pic || rv.cover || '', 4);
        const nowPlaying = panelTab === 'parts' && rv.cid === currentCid;
        return (
          <VideoCardView
            key={rv.cid || rv.bvid || i}
            video={rv}
            thumb={thumb}
            className="related-card"
            focused={focusedIndex === i}
            badgeText={nowPlaying ? t('▶ 播放中') : null}
            imgLoading={i < 8 ? 'eager' : 'lazy'}
            showProgress={!(panelTab === 'parts' && rv.page != null)}
            cardProps={{
              onClick: () => onChoose(rv),
              onMouseMove: () => onHover(i),
            }}
          />
        );
      })}
    </div>
  );
});
