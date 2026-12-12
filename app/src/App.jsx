import { membership } from './utils/membership';
import MembershipBadge from './components/MembershipBadge';
import React, { useState, useEffect, useLayoutEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { initKeyboardNav, setFocus, onFocusChange, getCurrentFocusId, focusFirstContent, setLastSidebarFocus, isPointerFocus, isHoverDriven, setContentContext, cancelContentFocus, resetContentMemory } from './hooks/useFocus';
import { castAck, castSubscribe, castGetStatus, getNavInfo, pingVersionAsset, logout } from './api/client';
import { thumbUrl } from './utils/thumb';
import { normalizePlay, playAt } from './player/playIntent';
import { createPlaybackNavigation, recordAdjacentTransition } from './player/adjacentVideo';
import { storage } from './utils/storage';
import { markAfterPaint } from './utils/perf';
import { perfFlag, canPrefetch } from './utils/perfFlags';
import SidebarItem from './components/SidebarItem';
import Icon from './components/Icon';
import CardMenu from './components/CardMenu';
import AccountRepairPanel from './components/AccountRepairPanel';
import PageState from './components/PageState';
import PlayerBoundary, { PlayerPlaceholder } from './components/PlayerBoundary';

import LoginPage from './pages/LoginPage';
import HomePage from './pages/HomePage';
import SearchPage from './pages/SearchPage';
import SettingsPage from './pages/SettingsPage';
import FavoritesPage from './pages/FavoritesPage';
import ConfigPage from './pages/ConfigPage';
import { t, getLocale } from './i18n';
// Lazy-loaded so the video engine (Shaka Player) is NOT pulled into the startup
// bundle. On older webOS (6.x / Chromium 79) Shaka's module init throws at load
// and blanked the entire app — even the home screen (issue #10). Deferring it
// lets the browse UI render on those TVs; the player chunk loads only when a
// video or live stream is actually opened.
const PlayerPage = lazy(() => import('./player/PlayerPage'));
const LivePlayerPage = lazy(() => import('./player/LivePlayerPage'));

// The 6 pulled-out partitions, each its own sidebar entry (replaces the single
// "分区" tab, which used a RANDOM old rid per fetch → mixed unrelated partitions
// AND showed the FROZEN pre-2024-reform ranking, all ~2025-03 videos). rid here
// is B站's NEW partition id (pid_v2) — ranking/v2 on these returns the current
// hot ranking (~top 100). Easily swappable.
const PARTITIONS = [
  { key: 'p-1008', label: () => t('游戏'), icon: 'game', rid: 1008 },
  { key: 'p-1005', label: () => t('动画'), icon: 'tv', rid: 1005 },
  { key: 'p-1003', label: () => t('音乐'), icon: 'music', rid: 1003 },
  { key: 'p-1010', label: () => t('知识'), icon: 'book', rid: 1010 },
  { key: 'p-1002', label: () => t('娱乐'), icon: 'smile', rid: 1002 },
  { key: 'p-1007', label: () => t('鬼畜'), icon: 'remix', rid: 1007 },
];

// Sidebar: main feeds · [divider] partitions · [divider] utilities — regular
// partitions grouped apart from the rest (owner).
// 搜索置顶(像 YouTube),但默认落地页仍是推荐;Back 回到推荐按钮(不落搜索)。
const NAV_ITEMS = [
  { key: 'search', label: () => t('搜索'), icon: 'search' },
  { key: 'recommend', label: () => t('推荐'), icon: 'home', dividerBefore: true },
  { key: 'hot', label: () => t('热门'), icon: 'hot' },
  { key: 'live', label: () => t('直播'), icon: 'live' },
  { key: 'follow', label: () => t('关注'), icon: 'follow' },
  { key: 'favorites', label: () => t('收藏'), icon: 'star' },
  ...PARTITIONS.map((p, i) => (i === 0 ? { ...p, dividerBefore: true } : p)),
  { key: 'settings', label: () => t('我的'), icon: 'history', dividerBefore: true },
  { key: 'config', label: () => t('设置'), icon: 'settings' },
];

const PARTITION_KEYS = PARTITIONS.reduce((m, p) => { m[p.key] = p.rid; return m; }, {});

// The sidebar cell id for a page key (partition keys are in NAV_ITEMS too).
// Unknown keys fall back to the 推荐 button — the home target for Back.
function sidebarIdForPage(key) {
  let i = NAV_ITEMS.findIndex(n => n.key === key);
  if (i < 0) i = NAV_ITEMS.findIndex(n => n.key === 'recommend');
  return `sidebar-${i}-0`;
}

// Detect a bangumi (PGC) item across the shapes it arrives in: watch history
// (business:'pgc', badge:'番剧'), the recommend feed (goto:'bangumi', a /ep|/ss
// uri), or an already-normalized item. Returns {epid, seasonId, cid} or null.
function detectBangumi(v) {
  if (!v) return null;
  if (v.isBangumi) return { epid: v.epid, seasonId: v.seasonId, cid: v.cid };
  const uri = v.uri || v.url || v.redirect_url || '';
  const epFromUri = (uri.match(/ep(\d+)/) || [])[1];
  const ssFromUri = (uri.match(/ss(\d+)/) || [])[1];
  const epid = v.epid || v.ep_id || epFromUri;
  const seasonId = v.seasonId || v.season_id || ssFromUri || (v.business === 'pgc' ? v.oid : null);
  const isPgc = v.business === 'pgc' || v.badge === '番剧' || v.goto === 'bangumi' || !!epid || !!ssFromUri;
  if (isPgc && (epid || seasonId)) return { epid: epid || null, seasonId: seasonId || null, cid: v.cid || null };
  return null;
}

function Sidebar({ activePage, onPreview, onSelect, user }) {
  const railRef = useRef(null);
  useEffect(() => onFocusChange(fid => {
    const rail = railRef.current, expanded = !!fid?.startsWith('sidebar-');
    if (!rail) return;
    rail.dataset.expanded = String(expanded);
    // Expanded help takes space at the bottom. Recheck after that geometry
    // changes; applyFocus's earlier scroll used the collapsed viewport.
    if (expanded && !isHoverDriven()) rail.querySelector(`[data-focus-id="${fid}"]`)?.scrollIntoView({ block: 'nearest' });
  }), []);
  // Arrowing onto a sidebar item previews that page (no refresh). Pointer hover
  // only highlights — it does NOT switch pages — so the Magic Remote cursor
  // drifting over the menu no longer rapid-switches pages (#11). Click still
  // selects via onSelect.
  useEffect(() => {
    let previewTimer;
    const unsubscribe = onFocusChange((fid) => {
      clearTimeout(previewTimer);
      if (!fid?.startsWith('sidebar-')) return;
      if (isPointerFocus()) return;
      const match = fid.match(/^sidebar-(\d+)-/);
      if (!match) return;
      const idx = parseInt(match[1]);
      if (idx < NAV_ITEMS.length) previewTimer = setTimeout(() => onPreview(NAV_ITEMS[idx].key), 180);
    });
    return () => { clearTimeout(previewTimer); unsubscribe(); };
  }, [onPreview]);

  return (
    <div className="sidebar" ref={railRef} data-expanded={String(!!getCurrentFocusId()?.startsWith('sidebar-'))}
      onMouseEnter={() => { if (railRef.current) railRef.current.dataset.expanded = 'true'; }}
      onMouseLeave={() => { if (railRef.current) railRef.current.dataset.expanded = String(!!getCurrentFocusId()?.startsWith('sidebar-')); }}>
      <div className="sidebar-logo">
        <Icon name="tv" size={34} /><div className="sidebar-wordmark">bili<span>webOS</span></div>
      </div>

      <nav className="sidebar-nav" aria-label={t('导航')}>
      {NAV_ITEMS.map((item, i) => (
        <React.Fragment key={item.key}>
          {item.dividerBefore && <div className="sidebar-divider" />}
          <SidebarItem
            id={`sidebar-${i}-0`}
            row={i}
            label={item.label()}
            icon={item.icon}
            active={activePage === item.key}
            onSelect={() => onSelect(item.key)}
          />
        </React.Fragment>
      ))}
      </nav>

      <div className="sidebar-user">
        <div className="sidebar-help"><span>→ {t('继续浏览')}</span><span>OK {t('刷新当前栏目')}</span></div>
        {user ? (
          <>
            <div className="sidebar-user-avatar">
              {user.face && <img src={thumbUrl(user.face, 4)} alt="" />}
            </div>
            <div className="sidebar-user-name"><span className="sidebar-user-label">{user.uname}</span><MembershipBadge membership={user.membership} /></div>
          </>
        ) : (
          <><div className="sidebar-user-avatar"><Icon name="follow" /></div><div className="sidebar-user-login">{t('未登录')}</div></>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const [page, setPage] = useState('recommend');
  const [user, setUser] = useState(null);
  const [loggedIn, setLoggedIn] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const logoutBusy = useRef(false);
  const [playerVideo, setPlayerVideoState] = useState(null);
  const playbackNavigationRef = useRef(null);
  const playbackSourceRef = useRef(null);
  // All ordinary entries/exits (including cast and logout) start a fresh trail.
  const setPlayerVideo = useCallback(next => {
    playbackNavigationRef.current = createPlaybackNavigation(next);
    playbackSourceRef.current = next;
    setPlayerVideoState(next);
  }, []);
  const playNextVideo = useCallback((source, video, transition) => {
    // An old player's delayed callback cannot reopen playback after exit or
    // replace a newer browse/cast entry in the same App instance.
    if (playbackSourceRef.current !== source) return;
    const next = normalizePlay(video);
    if (transition?.current && ['previous', 'next'].includes(transition.direction)) {
      playbackNavigationRef.current = recordAdjacentTransition(playbackNavigationRef.current, transition.current, next, transition.direction);
      playbackSourceRef.current = next;
      setPlayerVideoState(next);
    } else setPlayerVideo(next);
  }, [setPlayerVideo]);
  const [liveRoom, setLiveRoom] = useState(null);
  const [showLogin, setShowLogin] = useState(false);
  const [toast, setToast] = useState('');
  const [refreshKeys, setRefreshKeys] = useState({});
  const refreshKey = refreshKeys[page] || 0;
  const pendingCastAckRef = useRef(null);
  const enterPageRef = useRef(null);
  const toastTimerRef = useRef(null);
  const closePlayer = useCallback(() => { setPlayerVideo(null); setLiveRoom(null); }, []);

  useEffect(() => { if (playerVideo || liveRoom) cancelContentFocus(); }, [playerVideo, liveRoom]);

  useLayoutEffect(() => { setContentContext(page); }, [page]);
  useEffect(() => {
    if (enterPageRef.current === page) {
      enterPageRef.current = null;
      focusFirstContent();
    }
  }, [page, refreshKey]);

  useEffect(() => {
    initKeyboardNav();
    setLastSidebarFocus(sidebarIdForPage('recommend')); // home = 推荐, not 搜索(top)
    const auth = storage.getAuth();
    if (auth?.SESSDATA) {
      setLoggedIn(true);
      loadUserInfo();
    }
    setFocus(sidebarIdForPage('recommend'));
    focusFirstContent();
    return () => { cancelContentFocus(); clearTimeout(toastTimerRef.current); };
  }, []);

  useEffect(() => {
    const handleCastCommand = (command) => {
      if (!command) return;

      if (command.type === 'play') {
        pendingCastAckRef.current = command;
        if (command.contentType === 'live') {
          setPlayerVideo(null);
          setLiveRoom({
            roomid: command.roomId,
            title: command.title || t('投屏直播'),
            owner: { name: '' },
          });
        } else {
          setLiveRoom(null);
          setPlayerVideo(playAt({
            aid: command.aid,
            bvid: command.bvid,
            cid: command.cid,
            epid: command.epid,
            title: command.title || t('投屏视频'),
            owner: { name: '' },
            fromCast: true,
          }, Number(command.seekTs || 0)));
        }
        return;
      }

      if (command.type === 'playDirectUrl') {
        // DLNA cast (Huya/generic): play the sender's URL via the live player's
        // native <video> path (HLS/MP4; FLV isn't decodable on webOS).
        pendingCastAckRef.current = command;
        setPlayerVideo(null);
        setLiveRoom({
          roomid: 'dlna-' + Date.now(),
          directUrl: command.url,
          title: command.title || t('投屏视频'),
          owner: { name: '' },
        });
        return;
      }

      if (command.type === 'stop') {
        window.dispatchEvent(new CustomEvent('bili-cast-command', { detail: command }));
        setPlayerVideo(null);
        setLiveRoom(null);
        return;
      }

      window.dispatchEvent(new CustomEvent('bili-cast-command', { detail: command }));
    };

    const unsubscribe = castSubscribe(async (event) => {
      if (!event || event.kind !== 'command' || !event.command) return;
      handleCastCommand(event.command);
    }, (err) => {
      console.error('Cast subscribe error:', err);
    });

    // Claim a cast that arrived while we were NOT running/subscribed.
    // The service launches the app on a cast intent, but the intent itself was
    // already emitted by then — nobody was listening, so it was lost and the
    // sender just saw "loading" forever (owner 2026-07-30: "退到后台之后
    // 现在连投屏都失败"; reproduced from a Mac SOAP push: SetURI/Play both
    // answered 200, activeContent recorded, playState stuck at 'loading').
    castGetStatus().then((res) => {
      const st = res && res.status;
      const c = st && st.activeContent;
      if (!c || st.playState === 'playing') return;
      // Only recent commands — don't resurrect yesterday's cast on a cold start.
      const age = Date.now() - (st.lastCommandAt || 0);
      if (!(age >= 0 && age < 120000)) return;
      handleCastCommand(c);
    }).catch(() => {});

    return () => unsubscribe?.();
  }, []);

  useEffect(() => {
    const pending = pendingCastAckRef.current;
    if (!pending) return;
    if ((pending.contentType === 'video' && playerVideo) || (pending.contentType === 'live' && liveRoom)) {
      castAck({
        accepted: true,
        command: pending,
        at: Date.now(),
      }).catch(() => {});
      pendingCastAckRef.current = null;
    }
  }, [playerVideo, liveRoom]);

  useEffect(() => {
    const handleBack = () => {
      if (playerVideo) {
        setPlayerVideo(null);
      } else if (liveRoom) {
        setLiveRoom(null);
      } else if (showLogin) {
        setShowLogin(false);
      } else if (getCurrentFocusId()?.startsWith('content-')) {
        // First Back from inside a page returns to the sidebar, landing on THIS
        // page's own button (not sidebar[0], which is now 搜索).
        setFocus(sidebarIdForPage(page));
      } else if (page !== 'recommend') {
        // On a non-home sidebar item → go home (推荐) and highlight it. Switch
        // the page explicitly (a pointer-hovered item makes setFocus a no-op,
        // so the preview wouldn't fire and Back would wedge, #11).
        setPage('recommend');
        setFocus(sidebarIdForPage('recommend'));
      } else {
        try { window.webOS?.platformBack?.(); } catch { window.close(); }
      }
    };
    window.addEventListener('tv-back', handleBack);
    return () => window.removeEventListener('tv-back', handleBack);
  }, [playerVideo, liveRoom, showLogin, page]);

  const applyProfile = useCallback(data => {
    setUser({ mid: data.mid, uname: data.uname, face: data.face, membership: membership(data) });
    setLoggedIn(true);
  }, []);

  const loadUserInfo = useCallback(async () => {
    const generation = storage.getAuthGeneration();
    try {
      const res = await getNavInfo();
      if (generation !== storage.getAuthGeneration()) return;
      if (res?.data?.isLogin) {
        applyProfile(res.data);
      } else if (res?.code === 0 && res?.data?.isLogin === false) {
        setUser(null); setLoggedIn(false);
      }
    } catch (err) {
      console.error('Nav info error:', err);
    }
  }, [applyProfile]);

  const handleLogin = useCallback(data => {
    setShowLogin(false);
    applyProfile(data);
    showToastMsg(t('登录成功'));
    setPage('recommend');
  }, [applyProfile]);

  const handleLogout = useCallback(async () => {
    if (logoutBusy.current) return;
    logoutBusy.current = true; setLoggingOut(true);
    try {
      await logout();
      setUser(null); setLoggedIn(false);
      setPlayerVideo(null); setLiveRoom(null); setMenuVideo(null); setShowLogin(false);
      setRefreshKeys({}); resetContentMemory();
      showToastMsg(t('已退出登录'));
      setPage('recommend');
    } catch (err) {
      showToastMsg(t('退出登录失败，请重试'));
    } finally {
      logoutBusy.current = false; setLoggingOut(false);
    }
  }, []);

  const handlePlayVideo = useCallback((video) => {
    video = normalizePlay(video); // 续播 policy lives in playIntent.js
    if (video?.isLive && video?.roomid) {
      setPlayerVideo(null);
      setLiveRoom(video);
      return;
    }
    const bg = detectBangumi(video);
    if (bg) {
      setLiveRoom(null);
      setPlayerVideo({
        ...video, isBangumi: true,
        epid: bg.epid, seasonId: bg.seasonId, cid: video.cid || bg.cid,
      });
      return;
    }
    if (!video?.bvid) {
      // Order-play: a 失效 favorites item has no bvid — skip forward to the next
      // playable item in the playlist instead of just toasting (#11).
      const pl = video?.playlist;
      const idx = video?.playlistIndex;
      if (pl && Array.isArray(pl) && typeof idx === 'number') {
        for (let j = idx + 1; j < pl.length; j++) {
          if (pl[j]?.bvid) { setPlayerVideo({ ...pl[j], playlist: pl, playlistIndex: j }); return; }
        }
      }
      showToastMsg(t('无法播放此视频')); return;
    }
    setPlayerVideo(video);
  }, []);

  // Test deep-link: lets the CDP harness play an exact video without driving
  // the whole UI to it (tools/cases scripts; see tv-test skill "深链直达").
  // Same entry as a card press — everything downstream is production code.
  useEffect(() => {
    window.__openVideo = (v) => handlePlayVideo(v);
    // Live rooms take a different entry (they aren't videos) — same idea:
    // __openLive({roomid, title, owner}) drops straight into LivePlayerPage.
    window.__openLive = (r) => { setPlayerVideo(null); setLiveRoom(r); };
    return () => { delete window.__openVideo; delete window.__openLive; };
  }, [handlePlayVideo]);

  // 预热播放引擎。实测拆解(6× 降速,2026-08-30):首帧 1531ms 里有 288ms
  // 花在打开播放器那一刻才 import 768KB 的 shaka —— 这笔解析/编译完全可以
  // 挪到用户浏览列表的空闲时段。
  // 三条约束:①只做一次;②必须真的空闲(过预取闸门 + requestIdleCallback);
  // ③停留 2 秒后才做 —— 说明用户在浏览而不是路过,避免为"开机即退出"的人
  // 白付 2-3MB 常驻内存(owner:性能和硬件消耗要平衡)。
  useEffect(() => {
    if (!perfFlag('warmPlayer')) return;
    let done = false;
    const warm = () => {
      if (done || !canPrefetch()) return;
      done = true;
      import('shaka-player').catch(() => { done = false; });
    };
    const timer = setTimeout(() => {
      if (typeof requestIdleCallback === 'function') requestIdleCallback(warm, { timeout: 3000 });
      else setTimeout(warm, 0);
    }, 2000);
    return () => clearTimeout(timer);
  }, []);

  // 播放失败页上的「去网络诊断」:退出播放器 → 切到设置 → 诊断面板自动展开。
  // 出错时给用户一条能按下去的出路,而不是只让他"按返回键"(owner 2026-08-21)。
  useEffect(() => {
    const go = () => {
      setPlayerVideo(null);
      setLiveRoom(null);
      setPage('config');
      window.__autoOpenDiag = true;
      setTimeout(() => focusFirstContent(), 300);
    };
    window.addEventListener('goto-diag', go);
    return () => window.removeEventListener('goto-diag', go);
  }, []);

  // 界面字号:开机就把保存的倍数写进 <html>,否则重启后设置丢失(issue #22)。
  useEffect(() => {
    const s = storage.getSettings().uiScale;
    if (s && s !== 1) document.documentElement.style.setProperty('--ui-scale', String(s));
  }, []);

  // 卡片长按菜单:VideoCard 派 'card-menu' 事件,菜单挂在根节点(避免被
  // 页面容器的 overflow 裁掉,DESIGN.md §4)。播放器打开时也照常工作 ——
  // 菜单用捕获阶段监听键盘,不跟播放器抢 customKeyHandler。
  const [menuVideo, setMenuVideo] = useState(null);
  const [showAccountRepair, setShowAccountRepair] = useState(false);
  useEffect(() => {
    const open = () => setShowAccountRepair(true);
    window.addEventListener('account-repair', open);
    return () => window.removeEventListener('account-repair', open);
  }, []);
  useEffect(() => {
    const open = (e) => setMenuVideo(e.detail?.source === 'recommendation' && e.detail?.video
      ? e.detail : e.detail ? { video: e.detail } : null);
    window.addEventListener('card-menu', open);
    return () => window.removeEventListener('card-menu', open);
  }, []);

  // Once-a-day countable version check (see client.pingVersionAsset). The date
  // stamps regardless of outcome so a missing asset doesn't retry all day.
  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    if (storage.get('verPing') === today) return;
    storage.set('verPing', today);
    pingVersionAsset().catch(() => {});
  }, []);

  // Arrowing onto a sidebar item just previews its page — no refresh, no
  // jumping into the content.
  const previewPage = useCallback((key) => {
    if (key !== page) setPage(key);
  }, [page]);

  // OK/click on a sidebar item commits: switch (or refresh if already active)
  // and move focus into the content so the user doesn't need a second key.
  // 页面切换:从按下侧栏到内容画出来。用户在这一步等的是"白屏/旧内容"。
  const selectPage = useCallback((key, refresh = true) => {
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    setTimeout(() => markAfterPaint('page-switch', t0), 0);
    if ((key === 'follow' || key === 'favorites') && !loggedIn) { setShowLogin(true); return; }
    if (key === page) {
      if (refresh) {
        resetContentMemory(); enterPageRef.current = key;
        setRefreshKeys(keys => ({ ...keys, [key]: (keys[key] || 0) + 1 }));
      }
      // Refresh first, then request entry after the old cards unmount.
      else focusFirstContent();
    }
    else { enterPageRef.current = key; setPage(key); }
  }, [loggedIn, page]);

  useEffect(() => {
    const enter = (event) => {
      const index = Number((event.detail || '').split('-')[1]);
      if (NAV_ITEMS[index]) selectPage(NAV_ITEMS[index].key, false);
    };
    window.addEventListener('tv-enter-content', enter);
    return () => window.removeEventListener('tv-enter-content', enter);
  }, [selectPage]);

  const showToastMsg = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 3000);
  }, []);

  return (
    <>
      <div className="app-container" data-language={getLocale()} style={{ display: (playerVideo || liveRoom) ? 'none' : 'flex' }}>
        <Sidebar activePage={page} onPreview={previewPage} onSelect={selectPage} user={user} />
        <div className="main-content" key={loggedIn ? 'member' : 'guest'}>
          {['recommend', 'hot', 'live', 'follow'].includes(page) || PARTITION_KEYS[page] != null ? (
            page === 'follow' && !loggedIn ? <PageState title={t('关注的精彩，登录后继续')} description={t('扫码登录，同步你的关注与收藏')} action={t('扫码登录')} onAction={() => setShowLogin(true)} /> :
            <HomePage key={`${page}:${refreshKey}`} onPlayVideo={handlePlayVideo} refreshKey={refreshKey}
              mode={PARTITION_KEYS[page] != null ? 'partition' : page} rid={PARTITION_KEYS[page]}
              title={NAV_ITEMS.find(n => n.key === page)?.label()} />
          ) : null}
          {page === 'search' && <SearchPage onPlayVideo={handlePlayVideo} />}
          {page === 'favorites' && (loggedIn ? <FavoritesPage userMid={user?.mid} onPlayVideo={handlePlayVideo} /> :
            <PageState title={t('收藏的好内容，在电视上看')} description={t('扫码登录，同步你的关注与收藏')} action={t('扫码登录')} onAction={() => setShowLogin(true)} />)}
          {page === 'settings' && <SettingsPage user={user} onPlayVideo={handlePlayVideo} onRequestLogin={() => setShowLogin(true)} />}
          {page === 'config' && <ConfigPage onLogout={handleLogout} user={user} loggingOut={loggingOut} />}
        </div>
        {toast && <div className="toast" role="status">{toast}</div>}
      </div>

      {(playerVideo || liveRoom) && (
        <PlayerBoundary title={(playerVideo || liveRoom).title} onBack={closePlayer}>
        <Suspense fallback={<PlayerPlaceholder title={(playerVideo || liveRoom).title} onBack={closePlayer} />}>
          {playerVideo && <PlayerPage key={`${playerVideo.bvid || playerVideo.epid || playerVideo.aid || ''}-${playerVideo.cid || playerVideo.epid || ''}`} video={playerVideo} navigation={playbackNavigationRef.current} onBack={() => setPlayerVideo(null)} onPlayNext={(v, transition) => playNextVideo(playerVideo, v, transition)} />}
          {liveRoom && <LivePlayerPage key={liveRoom.roomid} room={liveRoom} onBack={() => setLiveRoom(null)} />}
        </Suspense>
        </PlayerBoundary>
      )}

      {menuVideo && <CardMenu key={menuVideo.video.bvid || menuVideo.video.id || menuVideo.video.aid || 'menu'}
        video={menuVideo.video} recommendation={menuVideo.source === 'recommendation'} onClose={() => setMenuVideo(null)} />}

      {showAccountRepair && <AccountRepairPanel onClose={() => setShowAccountRepair(false)}
        onRequestLogin={() => { setShowAccountRepair(false); setShowLogin(true); }} />}

      {showLogin && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: 1920, height: 1080, zIndex: 200, background: '#0d0d1a' }}>
          <LoginPage onLogin={handleLogin} onClose={() => setShowLogin(false)} />
        </div>
      )}
    </>
  );
}
