import MembershipBadge from '../components/MembershipBadge';
import { pgcIdentity } from '../utils/pgcIdentity';
import CardGrid from '../components/CardGrid';
import React, { useState } from 'react';
import { storage } from '../utils/storage';
import { getHistory, getLiveRoomInfo, mediaProxyBase, getToView } from '../api/client';
import VideoCard from '../components/VideoCard';
import PageState, { FocusButton, GridSkeleton } from '../components/PageState';
import useFollowedSeries from '../hooks/useFollowedSeries';
import { useFocusable, setFocus, onFocusChange, getCurrentFocusId, claimRemoteFocus } from '../hooks/useFocus';
import { t } from '../i18n';

// Focus selects a tab. Down/OK always enter the first card, even if there
// are fewer columns than tabs. Up from the grid returns to the selected tab.
function TabChip({ label, idx, active, onSelect, entryTarget }) {
  // Preserve the focus manager’s .focused class when React changes the active tab.
  const { props, isFocused } = useFocusable({
    id: `content-0-${idx}`, row: 0, col: idx, group: 'content', onSelect,
    onNavigate: dir => dir === 'down' ? entryTarget() : null,
  });
  return (
    <div {...props} role="tab" aria-selected={active}
      className={`fav-chip${active ? ' fav-chip-active' : ''}${isFocused ? ' focused' : ''}`}>
      {label}
    </div>
  );
}

// 扫码登录 button shown when logged out — the 我的 page previously had no way to
// summon the login QR (only 关注/收藏 triggered it) (#11).
function LoginButton({ onRequestLogin }) {
  const { props } = useFocusable({
    id: 'content-0-0', row: 0, col: 0, group: 'content', onSelect: onRequestLogin,
  });
  return (
    <div {...props} className="settings-row" style={{ maxWidth: 420, marginTop: 18 }}>
      <span>{t('扫码登录')}</span>
      <span className="settings-row-value">{t('按 OK 显示二维码')}</span>
    </div>
  );
}

// Proxy + resize avatar (B站 image CDN needs a Referer; the proxy adds it).
function proxyImg(url) {
  if (!url) return '';
  let u = url.startsWith('//') ? 'https:' + url : url;
  if (u.includes('hdslb.com') && !u.includes('@')) u += '@160w_160h_1c.webp';
  const base = mediaProxyBase();
  try { const p = new URL(u); return `${base}/proxy/${p.host}${p.pathname}${p.search}`; } catch { return u; }
}

export default function SettingsPage({ user, onPlayVideo, onRequestLogin }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const tabs = [t('观看历史'), t('稍后再看'), t('我的追番'), t('我的追剧')];
  const [tab, setTab] = useState(0);
  const [toview, setToview] = useState(null);   // null = 还没拉过
  const [toviewLoading, setToviewLoading] = useState(false);
  const [toast, setToast] = useState('');
  const cols = storage.getGridCols();
  const type = user && tab >= 2 ? tab - 1 : null;
  const series = useFollowedSeries(user?.mid, type, cols);
  const selectedTab = 'content-0-' + tab;
  const returnToTab = direction => direction === 'up' ? selectedTab : null;
  const list = type ? series.items : tab === 1 ? (toview || []) : items;
  const busy = type ? series.loading : tab === 1 ? (toviewLoading || toview === null) : loading;
  const pendingEntry = React.useRef(null);
  const library = React.useRef(null);

  const flash = React.useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2200);
  }, []);

  // 稍后再看:整表一次返回(无分页,上限 100 条)。懒加载 —— 只有真的切过去才拉。
  const loadToView = React.useCallback(async () => {
    if (!user) { setToview([]); return; }
    setToviewLoading(true);
    try {
      const res = await getToView();
      // 空列表时 B站返回 list:null,不是 []
      const list = (res?.data?.list || []).map(v => ({
        kind: 'video', bvid: v.bvid, aid: v.aid, cid: v.cid,
        title: v.title, pic: v.pic, duration: v.duration,
        progress: v.progress, owner: { name: v.owner?.name, mid: v.owner?.mid },
        stat: { view: v.stat?.view },
        pubdate: v.add_at,   // 卡片上显示"加入时间"比投稿时间更有用
      }));
      setToview(list);
    } catch { setToview([]); }
    setToviewLoading(false);
  }, [user]);

  React.useEffect(() => onFocusChange(id => {
    pendingEntry.current = null;
    const chip = id?.match(/^content-0-(\d+)$/);
    if (chip && user && +chip[1] < tabs.length) setTab(+chip[1]);
  }), [user, tabs.length]);

  React.useEffect(() => {
    if (tab === 1 && toview === null) loadToView();
  }, [tab, toview, loadToView]);

  React.useLayoutEffect(() => {
    if (library.current) library.current.scrollTop = 0;
  }, [tab]);

  // Remember an early Down or OK during the first load. A tab change, Back or
  // pointer move cancels it so late data cannot steal focus.
  const entryTarget = () => {
    if (busy && !list.length) pendingEntry.current = selectedTab;
    return 'content-1-0';
  };
  const enterList = idx => {
    if (idx !== tab) { setTab(idx); return; }
    setFocus(entryTarget());
  };
  React.useLayoutEffect(() => {
    if (!pendingEntry.current || busy) return;
    if (pendingEntry.current === selectedTab && getCurrentFocusId() === selectedTab) setFocus('content-1-0');
    pendingEntry.current = null;
  }, [busy, selectedTab]);

  const retry = () => {
    // Replacing the button under a stationary cursor must not move focus to another card.
    claimRemoteFocus();
    if (list.length) setFocus('content-' + Math.ceil(list.length / cols) + '-0');
    else {
      setFocus(selectedTab);
      pendingEntry.current = selectedTab;
    }
    series.load();
  };

  // 长按卡片走统一的卡片菜单(CardMenu),不在这里直接删 —— 直接删太容易误触,
  // 而且和其它页面的长按行为不一致。菜单删完派 'toview-changed',这里跟着摘卡。
  React.useEffect(() => {
    const onChanged = (e) => {
      const aid = e.detail?.aid;
      if (!aid) return;
      if (e.detail.added) { loadToView(); flash(t('已加入稍后再看')); return; }
      setToview(prev => {
        const next = (prev || []).filter(x => String(x.aid) !== String(aid));
        // 被移除的那张卡正是焦点所在,卸载后 currentFocusId 就指向一个不存在的
        // 元素 —— 电视上表现为"遥控器突然没反应"。移完把焦点安置好:还有卡就落
        // 第一张,空了就退回当前 tab 的 chip。等一帧,让 React 先把卡摘掉。
        if (tab === 1) setTimeout(() => setFocus(next.length ? 'content-1-0' : 'content-0-1'), 60);
        return next;
      });
      flash(t('已从稍后再看移除'));
    };
    window.addEventListener('toview-changed', onChanged);
    return () => window.removeEventListener('toview-changed', onChanged);
  }, [loadToView, flash, tab]);

  React.useEffect(() => {
    let cancelled = false;

    // B站 history mixes videos and live rooms (business:'live'), each with a real
    // watch time (view_at) — that's the source of truth for time-ordering. Map
    // each row to a card, tagging live rows so we can badge them.
    const mapHistory = (item) => {
      const h = item.history || {};
      const ts = item.view_at || 0;
      if (h.business === 'live') {
        const roomid = h.oid || h.epid || h.kid;
        return {
          kind: 'live', isLive: true, ts, roomid, bvid: 'live-' + roomid,
          title: item.title, pic: item.cover, owner: { name: item.author_name },
          liveStatus: 0,
          pubdate: ts, // card time = when it was watched
        };
      }
      const episode = pgcIdentity(item);
      // Backfill the local progress map from server history so videos watched
      // BEFORE the map existed (or on other devices) also get resume bars.
      // progress -1 = watched to the end. Local entries stay authoritative.
      if (h.bvid && item.duration > 0 && !storage.getProgress(h.bvid)) {
        const p = item.progress === -1 ? item.duration : item.progress;
        if (p > 0) storage.setProgress(h.bvid, p, item.duration);
      }
      return {
        kind: 'video', ts, bvid: h.bvid, cid: h.cid,
        title: item.title, pic: item.cover, duration: item.duration,
        progress: item.progress, owner: { name: item.author_name },
        pubdate: ts, // card time = when it was watched
        ...(episode ? { isBangumi: true, ...episode, badge: '番剧' } : {}),
      };
    };

    async function load() {
      setLoading(true);

      // Watch history (#11: walk a few cursor pages so it's more than a dozen).
      const history = [];
      if (user) {
        try {
          let max = 0, viewAt = 0;
          for (let page = 0; page < 3; page++) {
            const res = await getHistory(max, viewAt, 30);
            const list = res?.data?.list;
            if (!list?.length) break;
            history.push(...list.map(mapHistory));
            const cur = res.data.cursor || {};
            if (!cur.max && !cur.view_at) break;
            max = cur.max; viewAt = cur.view_at;
          }
        } catch {}
      }

      // Supplement with local recent-live entries the history hasn't recorded yet
      // (dedup by roomid). Real ts interleaves them; legacy entries without a ts
      // sink to the bottom rather than clumping at the top.
      const haveRooms = new Set(history.filter(x => x.kind === 'live').map(x => String(x.roomid)));
      const localLive = storage.getRecentLive()
        .filter(r => !haveRooms.has(String(r.roomid)))
        .map(r => ({
          kind: 'live', isLive: true, roomid: r.roomid, bvid: 'live-' + r.roomid,
          title: r.title, pic: r.cover, owner: { name: r.uname },
          ts: r.ts || 0, liveStatus: 0,
          pubdate: r.ts || 0, // recentLive ts is unix seconds (see storage.js)
        }));

      const merged = [...history, ...localLive].sort((a, b) => (b.ts || 0) - (a.ts || 0));

      // Refresh each live card's status (直播/未开播) + cover in parallel.
      await Promise.all(merged.filter(x => x.kind === 'live').map(async (it) => {
        try {
          const res = await getLiveRoomInfo(it.roomid);
          const info = res?.data?.room_info;
          if (info) {
            it.liveStatus = Number(info.live_status);
            it.pic = info.cover || info.keyframe || it.pic;
            if (info.title) it.title = info.title;
          }
        } catch {}
      }));

      if (cancelled) return;
      setItems(merged);
      setLoading(false);
    }
    load();
    return () => { cancelled = true; };
  }, [user]);

  const avatar = proxyImg(user?.face);

  return (
    <div className="library-page" ref={library}>
      <header className="library-header">
        <div className="page-heading"><h1>{t('我的')}</h1></div>
        <div className="profile-identity"><div className="profile-avatar">{avatar ? <img src={avatar} alt="" /> : (user?.uname || 'B')[0]}</div>
          <h2>{user ? user.uname : t('未登录')}</h2><MembershipBadge membership={user?.membership} />
        </div>
      </header>

      {!user && <LoginButton onRequestLogin={onRequestLogin} />}

      {/* 焦点行 0:登录后是 tab 行,未登录是上面的扫码按钮 —— 两种情况下
          卡片都从行 1 开始,所以下面的行号不用再分情况。 */}
      {user && (
        <div className="library-filters" role="tablist">
          {tabs.map((label, idx) => <TabChip key={label} label={label} idx={idx}
            active={tab === idx} onSelect={() => enterList(idx)} entryTarget={entryTarget} />)}
        </div>
      )}
      {!user && <div style={{ fontSize: 'calc(20px * var(--ui-scale))', color: '#aaa', margin: '18px 0 14px' }}>{t('最近观看')}</div>}

      {(() => {
        if (type && !list.length) {
          if (busy) return <GridSkeleton cols={cols} />;
          if (series.error) return <PageState row={1} onNavigate={returnToTab}
            title={t('内容加载失败')} description={series.error.code === -101
              ? t('登录已失效，请重新登录') : t('请检查网络连接后重试')}
            action={t('重试')} onAction={retry} />;
          return <PageState title={tab === 2 ? t('还没有追番') : t('还没有追剧')}
            description={tab === 2 ? t('在哔哩哔哩添加追番后，就能在这里继续看') : t('在哔哩哔哩添加追剧后，就能在这里继续看')} />;
        }
        if (list.length === 0) {
          return (
            <div style={{ color: 'var(--tv-secondary)', fontSize: 'calc(20px * var(--ui-scale))', padding: '44px 0' }}>
              {busy ? t('加载中…')
                : !user ? t('登录后可查看视频历史')
                : tab === 1 ? t('稍后再看是空的 · 在任意视频上长按 OK 即可加入,播放页也有「稍后再看」按钮')
                : t('暂无观看记录')}
            </div>
          );
        }
        return (
          <>
            {tab === 1 && (
              <div style={{ fontSize: 'calc(18px * var(--ui-scale))', color: '#8a8f98', marginBottom: 10 }}>
                {t('长按 OK:加入/移出稍后再看')}
              </div>
            )}
            <CardGrid cols={cols}>
              {list.map((v, i) => {
                const row = Math.floor(i / cols) + 1;
                return (
                  <VideoCard
                    cols={cols}
                    key={type ? v.seasonId : v.bvid || `i-${i}`}
                    video={v}
                    focusId={`content-${row}-${i % cols}`}
                    row={row}
                    col={i % cols}
                    group="content"
                    onNavigate={row === 1 && user ? returnToTab : undefined}
                    onSelect={(vv) => {
                      // 官方 app 的稍后再看是按列表连播的,这里对齐:点开哪个就从
                      // 哪个开始,播完自动下一个(播放器已有 playlist 顺序播放机制)。
                      if (tab === 1) {
                        const list = toview || [];
                        const i = list.findIndex(x => x.bvid === vv.bvid);
                        onPlayVideo({ ...vv, playlist: list, playlistIndex: i < 0 ? 0 : i, fromToView: true });
                      } else onPlayVideo(vv);
                    }}
                  />
                );
              })}
            </CardGrid>
            {type && series.hasMore && (
              <div className="library-next">
                {busy ? t('加载中…') : <FocusButton row={Math.ceil(list.length / cols) + 1}
                  id={`content-${Math.ceil(list.length / cols) + 1}-0`} onSelect={retry}>
                  {series.error ? t('加载失败，按确认重试') : t('加载更多')}
                </FocusButton>}
              </div>
            )}
          </>
        );
      })()}

      {toast && (
        <div style={{
          position: 'fixed', left: '50%', bottom: 70, transform: 'translateX(-50%)',
          background: 'rgba(13,16,32,0.94)', border: '1px solid #2b2c33', borderRadius: 12,
          padding: '12px 22px', fontSize: 'calc(20px * var(--ui-scale))', color: '#f0f0f0', zIndex: 60,
        }}>{toast}</div>
      )}
    </div>
  );
}
