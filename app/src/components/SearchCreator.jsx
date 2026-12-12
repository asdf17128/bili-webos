import CardGrid from './CardGrid';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { getUpVideos } from '../api/client';
import { normalizeVideo, SEARCH_PAGE_SIZE } from '../api/searchCategories';
import { claimRemoteFocus, getCurrentFocusId, setFocus, useFocusable } from '../hooks/useFocus';
import { useSearchViewport } from '../hooks/useSearchViewport';
import { t } from '../i18n';
import { cleanTitle, formatCount } from '../utils/format';
import { storage } from '../utils/storage';
import { thumbUrl } from '../utils/thumb';
import Icon from './Icon';
import { FocusButton } from './PageState';
import VideoCard from './VideoCard';
import './search-creator.css';

export const CreatorCard = React.memo(function CreatorCard({ video, focusId, row, col, group, onSelect, onNavigate }) {
  const { props, isFocused } = useFocusable({
    id: focusId, row, col, group, onNavigate, onSelect: () => onSelect(video),
  });
  const pic = video.pic || '';
  const avatar = thumbUrl(pic.includes('hdslb.com') && !/[@?#]/.test(pic) ? pic + '@160w_160h_1c.webp' : pic, 4);
  return <div {...props} className={`video-card search-creator${isFocused ? ' focused' : ''}`} role="button">
    <div className="creator-avatar">
      <Icon name="follow" size={48} />
      {avatar && <img key={avatar} src={avatar} alt="" loading="lazy" decoding="async" onError={e => { e.currentTarget.hidden = true; }} />}
    </div>
    <div className="video-card-title">{cleanTitle(video.title)}</div>
    <div className="creator-stats">
      {video.fans != null && <span>{t('{n}粉丝', { n: formatCount(video.fans) })}</span>}
      {video.videos != null && <span>{t('{n}个视频', { n: formatCount(video.videos) })}</span>}
    </div>
    <div className="creator-link">{t('查看投稿')}<Icon name="arrow" size={20} /></div>
  </div>;
});

const cardId = (index, cols) => `content-${1 + Math.floor(index / cols)}-${index % cols}`;

export function CreatorVideos({ active, creator, onClose, onPlayVideo }) {
  const cols = storage.getGridCols();
  const [scrollRef, attachScroll] = useSearchViewport();
  const [videos, setVideos] = useState(() => {
    const byId = new Map();
    for (const v of creator.previews || []) if (v?.bvid) byId.set(v.bvid, v);
    return Array.from(byId.values());
  });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const pending = useRef(false);
  const focusAfterLoad = useRef(null);
  const footerRow = 1 + Math.ceil(videos.length / cols);
  const footerId = `content-${footerRow}-0`;

  async function load() {
    if (!page || pending.current) return;
    pending.current = true;
    setStatus('loading');
    try {
      const response = await getUpVideos(creator.mid, page, SEARCH_PAGE_SIZE);
      const rows = response?.data?.list?.vlist;
      if (response?.code !== 0 || !Array.isArray(rows) || (rows.length && !rows.some(v => v?.bvid))) {
        throw new Error('Unavailable uploads');
      }
      if (!pending.current) return;
      // Search previews remain playable even if the uploads endpoint is unavailable.
      const seen = new Set(videos.map(v => v.bvid));
      const next = videos.slice();
      for (const v of rows) {
        if (!v?.bvid || seen.has(v.bvid)) continue;
        seen.add(v.bvid);
        next.push(normalizeVideo({ ...v, author: v.author || creator.title, mid: creator.mid }));
      }
      const total = Number(response.data.page?.count);
      const size = Number(response.data.page?.ps) || SEARCH_PAGE_SIZE;
      const more = rows.length && (total > 0 ? page * size < total : rows.length >= size && next.length > videos.length);
      // Don't steal focus if the viewer returned to another card during the request.
      if (scrollRef.current && getCurrentFocusId() === footerId) {
        if (next.length > videos.length) focusAfterLoad.current = cardId(videos.length, cols);
        else if (!more) focusAfterLoad.current = next.length ? cardId(0, cols) : 'content-0-0';
      }
      setPage(more ? page + 1 : null);
      setVideos(next);
      setStatus('');
    } catch {
      if (pending.current) setStatus('error');
    } finally { pending.current = false; }
  }

  useLayoutEffect(() => {
    // Replacing cards under a stationary Magic Remote must not move the selection.
    claimRemoteFocus();
    setFocus(videos.length ? cardId(0, cols) : footerId);
    if (!videos.length) load();
    return () => { pending.current = false; };
  }, []);
  useLayoutEffect(() => {
    if (!scrollRef.current || !focusAfterLoad.current) return;
    claimRemoteFocus();
    setFocus(focusAfterLoad.current);
    focusAfterLoad.current = null;
  }, [videos]);

  if (!active) return null;
  return <div ref={attachScroll} className="search-container creator-videos">
    <header className="page-heading">
      <FocusButton className="creator-back" onSelect={() => { claimRemoteFocus(); onClose(); }}>{t('返回搜索')}</FocusButton>
      <h1>{t('UP主投稿 · {name}', { name: cleanTitle(creator.title) })}</h1>
    </header>
    <CardGrid className="search-results-grid" cols={cols}>
      {videos.map((video, i) => <VideoCard key={video.bvid} video={video} focusId={cardId(i, cols)}
        row={1 + Math.floor(i / cols)} col={i % cols} cols={cols} onSelect={onPlayVideo} />)}
    </CardGrid>
    <div className="creator-footer">
      <div className="creator-status" role="status">
        {status === 'error' ? (videos.length ? t('暂时只能显示部分投稿') : t('投稿加载失败')) :
          !page && !videos.length ? t('暂无投稿') : null}
      </div>
      {page && <FocusButton className="creator-load" id={footerId} row={footerRow} onSelect={load}>
        {status === 'loading' ? t('加载中…') : status === 'error' ? t('重试') : page === 1 ? t('全部投稿') : t('加载更多结果')}
      </FocusButton>}
    </div>
  </div>;
}
