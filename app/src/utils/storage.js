import { qualityPreference } from './qualityPreference.js';
// Persistent storage for auth tokens and settings
const PREFIX = 'bili_';
let authGeneration = 0;

export const storage = {
  get(key) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
      return true;
    } catch { return false; /* quota errors on TV */ }
  },

  remove(key) {
    localStorage.removeItem(PREFIX + key);
  },

  // Auth helpers
  getAuthGeneration() { return authGeneration; },
  invalidateAuthRequests() { authGeneration++; },
  getAuth() {
    return this.get('auth') || null;
  },

  setAuth(auth) {
    this.set('auth', auth);
    this.notifyAuthChange();
  },

  clearAuth() {
    this.invalidateAuthRequests();
    this.remove('auth');
    this.notifyAuthChange();
  },

  // Account-scoped recommendation preferences must update in this document;
  // the browser's storage event is only delivered to other documents.
  _authSubs: new Set(),
  onAuthChange(fn) {
    this._authSubs.add(fn);
    return () => this._authSubs.delete(fn);
  },
  notifyAuthChange() {
    for (const fn of Array.from(this._authSubs)) {
      if (!this._authSubs.has(fn)) continue;
      try { fn(); } catch (error) { /* Isolate listeners from authentication. */ }
    }
  },

  getProxyUrl() {
    return this.get('proxyUrl') || 'http://192.168.50.242:9527';
  },

  setProxyUrl(url) {
    this.set('proxyUrl', url);
  },

  getGridCols() {
    const cols = Number(this.getSettings().gridCols);
    return cols === 2 || cols === 4 ? cols : 3;
  },

  getSettings() {
    // Merge stored settings over the defaults so newly-added keys always have a
    // value even for users who saved settings before the key existed.
    const defaults = {
      // Default CHINESE (owner decision 2026-07-11): the audience is bilibili
      // users — a zh UI on an en-US system TV is less surprising than the
      // reverse. 'auto' (follow system) stays available in 设置 → 语言.
      language: 'zh',
      danmaku: true,
      // 片尾倒计时自动播下一个 (#27)。关闭后播完只展示推荐列表等手动选。
      autoplayNext: true,
      quality: 'auto',
      gridCols: 3,
      // Danmaku font scale (#11: the danmaku text was a bit small on 42").
      danmakuScale: 1,
      // CC subtitles default off (B站 web default); the player button persists it.
      subtitle: false,
      subtitleScale: 1,
      // Auto uses cached spare-buffer probes; named routes keep that mirror first.
      cdnRoute: 'auto',
      nerdInfo: false,
    };
    const settings = { ...defaults, ...(this.get('settings') || {}) };
    return { ...settings, quality: qualityPreference(settings) };
  },

  setSettings(settings) {
    return this.set('settings', settings);
  },

  // Local watch-progress map (bvid → [seconds, duration, ts, cid?, account?]) so EVERY list's
  // cards can draw the resume bar — the server history API only annotates its
  // own rows. Written by the player, read per card render (parsed once, cached).
  _progressCache: null,
  getProgressMap() {
    if (!this._progressCache) this._progressCache = this.get('progress') || {};
    return this._progressCache;
  },
  getProgress(bvid) {
    if (!bvid) return null;
    const e = this.getProgressMap()[bvid];
    return e && e[1] > 0 ? { progress: e[0], duration: e[1] } : null;
  },
  // Briefly prefer this device's latest part/position while the server's
  // final heartbeat catches up. Old card-only entries have no part identity
  // and must never override resume, especially for a different P/account.
  getRecentProgress(bvid) {
    const e = bvid && this.getProgressMap()[bvid];
    const auth = this.getAuth();
    if (auth?.SESSDATA && !auth.DedeUserID) return null;
    const account = String(auth?.DedeUserID || '');
    const age = e && Date.now() - e[2];
    if (!e || !(Number(e[3]) > 0) || e[4] !== account || !(age >= 0 && age <= 120000)
      || !Number.isFinite(e[0]) || e[0] < 0 || !Number.isFinite(e[1]) || e[1] <= 0) return null;
    return { progress: e[0], duration: e[1], cid: e[3] };
  },
  setProgress(bvid, progress, duration, cid) {
    if (!bvid || !(duration > 0) || !(progress >= 0)) return;
    const entry = [Math.floor(progress), Math.floor(duration), Date.now()];
    if (Number(cid) > 0) {
      const auth = this.getAuth();
      entry.push(cid, auth?.SESSDATA && !auth.DedeUserID ? null : String(auth?.DedeUserID || ''));
    }
    this.saveProgressEntry(bvid, entry);
  },
  // A followed season has no single BV. Keep the episode checkpoint in
  // the same bounded cache, scoped to the signed-in library that opened it.
  getSeriesProgress({ followMid, seasonId, progressText }) {
    if (!followMid || !seasonId) return null;
    const entry = this.getProgressMap()['pgc:' + followMid + ':' + seasonId];
    return entry && entry.source === progressText ? entry : null;
  },
  setSeriesProgress({ followMid, seasonId, progressText }, episode, position, duration) {
    if (!followMid || !seasonId || !episode?.epid || !Number.isFinite(duration) || duration <= 0 ||
        !Number.isFinite(position) || position < 1) return;
    this.saveProgressEntry('pgc:' + followMid + ':' + seasonId, {
      ts: Date.now(), source: progressText, remote: episode.remote, label: episode.episodeLabel, last_ep_id: episode.epid,
      last_time: position >= duration ? -1 : Math.floor(position), fraction: Math.min(1, position / duration),
    });
  },
  saveProgressEntry(key, entry) {
    const m = this.getProgressMap();
    m[key] = entry;
    const keys = Object.keys(m);
    if (keys.length > 300) {
      const stamp = k => m[k].ts || m[k][2] || 0;
      keys.sort((a, b) => stamp(a) - stamp(b));
      for (let i = 0; i < keys.length - 300; i++) delete m[keys[i]];
    }
    this.set('progress', m);
  },
  // Cards subscribe so their resume bars refresh the moment the player exits —
  // pages stay mounted and cards are memo()'d, so nothing else re-renders them.
  _progressSubs: new Set(),
  onProgressChange(fn) {
    this._progressSubs.add(fn);
    return () => this._progressSubs.delete(fn);
  },
  notifyProgressChange() {
    this._progressSubs.forEach(fn => { try { fn(); } catch (e) { /* ignore */ } });
  },

  // Search history (most-recent-first, deduped). Remote-control typing is the
  // most painful TV interaction, so a one-tap "search it again" list matters.
  getSearchHistory() {
    return this.get('searchHistory') || [];
  },
  addSearchHistory(term) {
    var q = (term || '').trim();
    if (!q) return;
    var list = this.getSearchHistory().filter(function (x) { return x !== q; });
    list.unshift(q);
    if (list.length > 12) list = list.slice(0, 12);
    this.set('searchHistory', list);
  },
  removeSearchHistory(term) {
    this.set('searchHistory', this.getSearchHistory().filter(function (x) { return x !== term; }));
  },
  clearSearchHistory() {
    this.remove('searchHistory');
  },

  // Locally-tracked recently watched live rooms (B站's history API doesn't
  // record live viewing without its obfuscated heartbeat, so we keep our own).
  getRecentLive() {
    return this.get('recentLive') || [];
  },

  addRecentLive(room) {
    if (!room || !room.roomid) return;
    let list = this.getRecentLive().filter(r => r.roomid !== room.roomid);
    list.unshift({
      roomid: room.roomid,
      title: room.title || '',
      cover: room.cover || room.pic || '',
      uname: room.uname || (room.owner && room.owner.name) || '',
      ts: Math.floor(Date.now() / 1000), // for time-ordering against video history
    });
    if (list.length > 8) list = list.slice(0, 8);
    this.set('recentLive', list);
  }
};

// Test hook (like window.__openVideo): lets the CDP/Playwright harness drive
// the REAL storage paths (incl. in-memory caches + subscriptions) instead of
// poking localStorage underneath them.
if (typeof window !== 'undefined') window.__appStorage = storage;
