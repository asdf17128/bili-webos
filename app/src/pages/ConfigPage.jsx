import React, { useState, useEffect, useRef } from 'react';
import { storage } from '../utils/storage';
import { PARTITIONS } from '../utils/sidebarPartitions';
import { getPlaybackMode } from '../player/playbackMode';
import { claimRemoteFocus, useFocusable, setCustomKeyHandler, setFocus } from '../hooks/useFocus';
import { getLatestVersion } from '../api/client';
import { APP_VERSION, BUILD_VERSION, compareVersions } from '../version';
import DanmakuSettings from '../components/DanmakuSettings';
import Icon from '../components/Icon';
import PartitionEditor from '../components/PartitionEditor';
import DiagPanel from '../components/DiagPanel';
import { t, getLocale, setLanguage, availableLanguages } from '../i18n';

const CONTACT_EMAIL = 'asdf17128@gmail.com';

const UI_SCALES = [
  { v: 1, label: '标准' },
  { v: 1.12, label: '大' },
  { v: 1.25, label: '特大' },
];

export default function ConfigPage({ onLogout, user, loggingOut = false, partitionIds, onPartitionsSaved }) {
  const [proxyUrl] = useState(() => storage.getProxyUrl());
  const [updateMsg, setUpdateMsg] = useState('');
  const [hasUpdate, setHasUpdate] = useState(false);
  const checking = useRef(false);
  const optionsRef = useRef(null);
  const [settings] = useState(() => storage.getSettings());
  const [gridCols, setGridCols] = useState(() => storage.getGridCols());
  const [editPartitions, setEditPartitions] = useState(false);
  const [showDanmakuSettings, setShowDanmakuSettings] = useState(false);
  const [cdnRoute, setCdnRoute] = useState(() => settings.cdnRoute || 'auto');

  // useFocus already steps one row per wheel notch. A second, native scroll
  // can move a different control under a stationary pointer and steal focus.
  // Keep native wheel scrolling for the dialogs and the About text.
  useEffect(() => {
    const options = optionsRef.current;
    const onWheel = e => { if (e.target.closest('.settings-row')) e.preventDefault(); };
    options.addEventListener('wheel', onWheel, { passive: false });
    return () => options.removeEventListener('wheel', onWheel);
  }, []);

  const [nerdInfo, setNerdInfo] = useState(() => settings.nerdInfo === true);
  const { props: nerdProps } = useFocusable({
    id: `content-${user ? 12 : 11}-0`, row: user ? 12 : 11, col: 0, group: 'content',
    onSelect: () => {
      const next = !nerdInfo;
      setNerdInfo(next);
      storage.setSettings({ ...storage.getSettings(), nerdInfo: next });
    },
  });

  // Query GitHub for the latest release and compare with the running version.
  // Shared by the auto-check on mount and the manual OK press.
  async function checkForUpdate() {
    if (checking.current) return;
    checking.current = true;
    setUpdateMsg(t('检查中…'));
    try {
      const latest = await getLatestVersion();
      if (!latest) { setUpdateMsg(t('检查失败,请稍后再试')); return; }
      if (compareVersions(latest, APP_VERSION) > 0) {
        setHasUpdate(true);
        setUpdateMsg(t('发现新版 v{v} — 按 OK 打开应用商店更新', { v: latest }));
      } else {
        setUpdateMsg(t('已是最新 (v{v})', { v: APP_VERSION }));
      }
    } catch {
      setUpdateMsg(t('检查更新失败,请检查网络后重试'));
    } finally {
      checking.current = false;
    }
  }

  // Auto-check once when the 设置 page opens, so the row shows the status
  // without the user having to trigger it.
  useEffect(() => { checkForUpdate(); }, []);

  // Updates are installed by the webosbrew Homebrew Channel (it pulls the new
  // ipk from the GitHub release). When an update exists, open it for the user.
  function openHomebrewChannel() {
    const fallback = () => setUpdateMsg(t('请在 Homebrew Channel 中更新'));
    try {
      if (!window.webOS?.service?.request) { fallback(); return; }
      // Launch via the public applicationManager bus. webOS.service.request
      // builds the URI as base + method, so the method goes in its own field
      // (matching how the app's own service calls are made).
      window.webOS.service.request('luna://com.webos.applicationManager/', {
        method: 'launch',
        parameters: { id: 'org.webosbrew.hbchannel', params: {} },
        onSuccess: () => {},
        onFailure: fallback,
      });
    } catch { fallback(); }
  }

  // ── Generic modal picker (owner rule: >2 options = a selection LIST, not
  // press-to-cycle). One picker state serves every multi-option row; booleans
  // render as switches instead. ──
  const [picker, setPicker] = useState(null); // {title, options:[{v,label}], current, onPick}
  const [pickerIdx, setPickerIdx] = useState(0);
  const openPicker = (title, options, current, onPick) => {
    setPickerIdx(Math.max(0, options.findIndex(o => o.v === current)));
    setPicker({ title, options, current, onPick });
  };

  // Modal key handling: swallow everything while open so the grid/sidebar
  // underneath doesn't move.
  useEffect(() => {
    if (!picker) return undefined;
    const handler = (e) => {
      if (e.key === 'ArrowUp') { e.preventDefault(); setPickerIdx(p => Math.max(0, p - 1)); return true; }
      if (e.key === 'ArrowDown') { e.preventDefault(); setPickerIdx(p => Math.min(picker.options.length - 1, p + 1)); return true; }
      if (e.key === 'Enter') {
        e.preventDefault();
        const o = picker.options[pickerIdx];
        setPicker(null);
        if (o) picker.onPick(o.v);
        return true;
      }
      if (e.keyCode === 461 || e.key === 'Backspace' || e.key === 'GoBack' || e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        setPicker(null);
        return true;
      }
      return true;
    };
    setCustomKeyHandler(handler);
    return () => setCustomKeyHandler(null);
  }, [picker, pickerIdx]);

  // Stateful so the row VALUE flips on the same OK press — writing storage
  // alone left the label stale until some unrelated re-render (read: "按了没反应").
  const [danmakuOn, setDanmakuOn] = useState(() => settings.danmaku !== false);
  const { props: danmakuProps } = useFocusable({
    id: 'content-0-0', row: 0, col: 0, group: 'content',
    onSelect: () => {
      const s = storage.getSettings();
      const next = !(s.danmaku !== false);
      storage.setSettings({ ...s, danmaku: next });
      setDanmakuOn(next);
    },
  });

  // 看完自动移出稍后再看。默认关 —— 这是个破坏性动作(会改服务端列表),
  // 默认不替用户做主;只对从稍后再看点开的视频生效(见 PlayerPage 的 ended)。
  const [autoRm, setAutoRm] = useState(() => !!settings.toviewAutoRemove);
  const { props: autoRmProps } = useFocusable({
    id: 'content-1-0', row: 1, col: 0, group: 'content',
    onSelect: () => {
      const s = storage.getSettings();
      const next = !s.toviewAutoRemove;
      storage.setSettings({ ...s, toviewAutoRemove: next });
      setAutoRm(next);
    },
  });

  // #41: stop and repeat are separate choices. Keep this at the existing row
  // so all font-size and grid settings retain their remote navigation order.
  const [playbackMode, setPlaybackMode] = useState(() => getPlaybackMode(settings));
  const PLAYBACK_MODES = [
    { v: 'next', label: t('自动连播') },
    { v: 'stop', label: t('播完停止') },
    { v: 'repeat', label: t('单集循环') },
  ];
  const { props: playbackModeProps } = useFocusable({
    id: 'content-2-0', row: 2, col: 0, group: 'content',
    onSelect: () => openPicker(t('播放结束后'), PLAYBACK_MODES, playbackMode, v => {
      storage.setSettings({ ...storage.getSettings(), playbackMode: v, autoplayNext: v === 'next' });
      setPlaybackMode(v);
    }),
  });

  // Keep the existing focus IDs and Right shortcut. Up/Down now visit
  // Sidebar categories in the same order as the full-width settings rows.
  const { props: gridProps } = useFocusable({
    id: 'content-3-0', row: 3, col: 0, group: 'content',
    onNavigate: direction => direction === 'down' ? 'content-3-1' : null,
    onSelect: () => openPicker(t('每行视频'), [2, 3, 4].map(n => ({ v: n, label: t('{n} 个', { n }) })), gridCols,
      (v) => { setGridCols(v); storage.setSettings({ ...storage.getSettings(), gridCols: v }); }),
  });

  const { props: partitionProps } = useFocusable({
    id: 'content-3-1', row: 3, col: 1, group: 'content',
    onNavigate: direction => direction === 'up' ? 'content-3-0' : null,
    onSelect: () => setEditPartitions(true),
  });
  const closePartitions = () => {
    // Keep the row under the closing button from claiming a stationary cursor.
    claimRemoteFocus();
    setEditPartitions(false);
    setFocus('content-3-1');
  };

  const { props: danmakuScaleProps } = useFocusable({
    id: 'content-4-0', row: 4, col: 0, group: 'content',
    onNavigate: direction => direction === 'up' ? 'content-3-1' : null,
    onSelect: () => setShowDanmakuSettings(true),
  });

  // 字幕字号 — same ladder as danmaku. Takes effect on the next video.
  const [subtitleScale, setSubtitleScale] = useState(() => settings.subtitleScale || 1);
  const SUB_SCALES = [
    { v: 0.85, label: t('小') }, { v: 1, label: t('标准') }, { v: 1.2, label: t('大') }, { v: 1.4, label: t('特大') },
  ];
  const { props: subtitleScaleProps } = useFocusable({
    // Match the visible order: danmaku size -> subtitle size -> UI size.
    id: 'content-5-0', row: 5, col: 0, group: 'content',
    onSelect: () => openPicker(t('字幕字号'), SUB_SCALES, subtitleScale,
      (v) => { setSubtitleScale(v); storage.setSettings({ ...storage.getSettings(), subtitleScale: v }); }),
  });

  // 界面字号(issue #22)。一个全局倍数,写进 <html> 的 --ui-scale;
  // 所有 font-size 都是 calc(基准 * var(--ui-scale))。只动字号不动布局。
  const [uiScale, setUiScale] = useState(() => settings.uiScale || 1);
  const { props: uiScaleProps } = useFocusable({
    id: 'content-6-0', row: 6, col: 0, group: 'content',
    onSelect: () => openPicker(t('界面字号'), UI_SCALES.map(s => ({ v: s.v, label: t(s.label) })), uiScale, (v) => {
      setUiScale(v);
      storage.setSettings({ ...storage.getSettings(), uiScale: v });
      document.documentElement.style.setProperty('--ui-scale', String(v));
    }),
  });

  // Auto benchmarks eligible DASH routes in the background; manual selection
  // takes priority on the next video load and retains native fallbacks.
  // 没有「海外 Akamai」:它要自己的 token,强制换 host 必 403(#29 查出来
  // 的,这个选项从上线起就没工作过)。海外用户给腾讯云/阿里云的海外镜像。
  // 老用户存的 'akam' 找不到选项 → 按「自动」显示和生效。
  const CDN_OPTS = [
    { v: 'auto', label: t('自动择优') }, { v: 'ali', label: t('阿里云') },
    { v: 'cos', label: t('腾讯云') }, { v: 'ks3', label: t('金山云') },
    { v: 'cosov', label: t('腾讯云海外') }, { v: 'aliov', label: t('阿里云海外') },
    { v: 'hwo1', label: t('华为云 HWO1') },
  ];
  const { props: cdnProps } = useFocusable({
    id: 'content-7-0', row: 7, col: 0, group: 'content',
    onSelect: () => openPicker(t('CDN 线路'), CDN_OPTS, cdnRoute,
      (v) => { setCdnRoute(v); storage.setSettings({ ...storage.getSettings(), cdnRoute: v }); }),
  });

  const { props: checkUpdateProps } = useFocusable({
    id: 'content-8-0', row: 8, col: 0, group: 'content',
    onSelect: () => {
      // Once an update is known, OK opens the Homebrew Channel to install it;
      // otherwise re-run the check manually.
      if (hasUpdate) { openHomebrewChannel(); return; }
      checkForUpdate();
    },
  });

  // 网络诊断 (#10/#13) — OK toggles the inline panel; remounting it re-runs
  // the whole test suite.
  // 从播放失败页跳进来时自动展开诊断(App 设的一次性标记)。
  const [showDiag, setShowDiag] = useState(() => {
    if (typeof window !== 'undefined' && window.__autoOpenDiag) { window.__autoOpenDiag = false; return true; }
    return false;
  });
  useEffect(() => { if (showDiag) setFocus('content-9-0'); }, []);
  const { props: diagProps } = useFocusable({
    id: 'content-9-0', row: 9, col: 0, group: 'content',
    onNavigate: direction => showDiag && direction === 'down' ? 'content-9-1' : null,
    onSelect: () => setShowDiag(v => !v),
  });

  // 语言 / Language (#14) — OK opens a picker LIST (cycling reloaded the app on
  // every press, brutal for a low-frequency setting). OK in the list applies
  // (persist + reload, only if actually changed); Back cancels with no reload.
  // Names stay endonyms (each language in itself) — standard for language
  // pickers, so users can find their way back from a language they can't read.
  const LANG_LABELS = { auto: t('自动'), zh: '中文', en: 'English', es: 'Español' };
  const langPref = settings.language || 'zh';
  // Label: the LOCALIZED word first + fixed "Language" as the wayfinding
  // anchor (deduped on the English UI, where they'd be identical).
  const LANG_ROW_LABEL = t('语言') === 'Language' ? 'Language' : `${t('语言')} / Language`;
  const LANG_OPTS = availableLanguages().map(code => ({
    v: code,
    label: (LANG_LABELS[code] || code) + (code === 'auto' ? ` (${LANG_LABELS[getLocale()] || getLocale()})` : ''),
  }));
  const { props: langProps } = useFocusable({
    id: 'content-10-0', row: 10, col: 0, group: 'content',
    onNavigate: direction => showDiag && direction === 'up' ? 'content-9-1' : null,
    onSelect: () => openPicker(LANG_ROW_LABEL, LANG_OPTS, langPref,
      (v) => { if (v !== langPref) setLanguage(v); /* persists + reloads */ }),
  });

  const { props: logoutProps } = useFocusable({
    id: user ? 'content-11-0' : 'settings-logout-hidden', row: 11, col: 0, group: 'content',
    onSelect: () => { if (user && !loggingOut) onLogout(); },
  });
  const { props: repairProps } = useFocusable({
    id: 'content-13-0', row: 13, col: 0, group: 'content',
    onSelect: () => window.dispatchEvent(new CustomEvent('account-repair')),
  });

  const cdnLabel = (CDN_OPTS.find(o => o.v === cdnRoute) || CDN_OPTS[0]).label;

  return (
    <div className="config-page">
      <header className="config-intro page-heading"><div className="page-eyebrow">PREFERENCES</div><h1>{t('设置')}</h1><p>{t('把观看体验，调成你喜欢的样子')}</p><div className="config-preview" aria-hidden="true"><span /><span /><span /><i /><i /><i /></div></header>
      <div className="config-options" ref={optionsRef}><h2 className="config-section-title">{t('播放与显示')}</h2>

      <div className="settings-row" {...danmakuProps}>
        <span>{t('弹幕')}</span>
        <span className="settings-row-value" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {danmakuOn ? t('开') : t('关')}
          <span className={`settings-switch ${danmakuOn ? 'on' : ''}`}><span className="settings-switch-knob" /></span>
        </span>
      </div>

      <div className="settings-row" {...autoRmProps}>
        <span>{t('看完移出稍后再看')}</span>
        <span className="settings-row-value" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {autoRm ? t('开') : t('关')}
          <span className={`settings-switch ${autoRm ? 'on' : ''}`}><span className="settings-switch-knob" /></span>
        </span>
      </div>

      <div className="settings-row" {...playbackModeProps}>
        <span>{t('播放结束后')}</span>
        <span className="settings-row-value">{PLAYBACK_MODES.find(o => o.v === playbackMode).label}</span>
      </div>

      <div className="settings-row" {...gridProps}>
        <span>{t('每行视频')}</span>
        <span className="settings-row-value">{t('{n} 个', { n: gridCols })}</span>
      </div>

      <div className="settings-row settings-partitions" {...partitionProps}
        role="button" aria-haspopup="dialog" aria-expanded={editPartitions}>
        <span>{t('侧栏分区')}</span>
        <span className="settings-row-value">
          {partitionIds.slice(0, 3).map(id => <Icon key={id} name={PARTITIONS.find(p => p.rid === id).icon} />)}
          {t('已展示 {n} 个', { n: partitionIds.length })}
          <span className="settings-partitions-edit">{t('编辑')} <span aria-hidden="true">›</span></span>
        </span>
      </div>

      <div className="settings-row" {...danmakuScaleProps}>
        <span>{t('弹幕设置')}</span>
        <span className="settings-row-value">{t('字号、透明度、显示区域与类型')}</span>
      </div>

      <div className="settings-row" {...subtitleScaleProps}>
        <span>{t('字幕字号')}</span>
        <span className="settings-row-value">{(SUB_SCALES.find(s => s.v === subtitleScale) || SUB_SCALES[0]).label}</span>
      </div>

      <div className="settings-row" {...uiScaleProps}>
        <span>{t('界面字号')}</span>
        <span className="settings-row-value">{t((UI_SCALES.find(s => s.v === uiScale) || UI_SCALES[0]).label)}</span>
      </div>

      <h2 className="config-section-title">{t('应用与账户')}</h2>
      <div className="settings-row" {...cdnProps}>
        <span>{t('CDN 线路')}</span>
        <span className="settings-row-value">{cdnLabel}</span>
      </div>

      <div className="settings-row" {...checkUpdateProps}>
        <span>{t('检查更新')}</span>
        <span className="settings-row-value">{updateMsg || `v${BUILD_VERSION}`}</span>
      </div>

      <div className="settings-row" {...diagProps}>
        <span>{t('网络诊断')}</span>
        <span className="settings-row-value">{showDiag ? t('按 OK 收起') : t('检测网络与服务状态')}</span>
      </div>

      {showDiag && <DiagPanel />}

      <div className="settings-row" {...langProps}>
        <span>{LANG_ROW_LABEL}</span>
        <span className="settings-row-value">
          {LANG_LABELS[langPref] || langPref}{langPref === 'auto' ? ` (${getLocale() === 'zh' ? '中文' : getLocale()})` : ''}
        </span>
      </div>


      {editPartitions && <PartitionEditor initialIds={partitionIds} onClose={closePartitions}
        onSave={ids => {
          if (!storage.setSettings({ ...storage.getSettings(), sidebarPartitions: ids })) return false;
          onPartitionsSaved(ids);
          closePartitions();
          return true;
        }} />}
      {showDanmakuSettings && <DanmakuSettings onClose={() => { setShowDanmakuSettings(false); setFocus('content-4-0'); }} />}

      {picker && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)',
          zIndex: 90, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          onClick={() => setPicker(null)}>
          <div className="settings-picker" style={{ background: 'var(--tv-surface)', borderRadius: 12, padding: '18px 0', minWidth: 360,
            boxShadow: '0 18px 60px rgba(0,0,0,0.7)', border: '1px solid rgba(255,255,255,0.08)' }}
            onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: 'calc(20px * var(--ui-scale))', color: '#9aa0a8', padding: '0 26px 12px' }}>{picker.title}</div>
            {picker.options.map((o, i) => (
              <div key={String(o.v)} style={{
                padding: '12px 26px', fontSize: 'calc(22px * var(--ui-scale))', display: 'flex', justifyContent: 'space-between', gap: 48,
                cursor: 'pointer',
                color: i === pickerIdx ? '#17181b' : '#c6cad2',
                background: i === pickerIdx ? '#f4f4f6' : 'transparent',
              }}
                onMouseEnter={() => setPickerIdx(i)}
                onClick={() => { setPicker(null); picker.onPick(o.v); }}>
                <span>{o.label}</span>
                {o.v === picker.current && <span>✓</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {user && (
        <div className="settings-row settings-row-danger" {...logoutProps} aria-disabled={loggingOut} aria-busy={loggingOut}>
          <span>{t(loggingOut ? '正在退出登录…' : '退出登录')}</span>
          <span className="settings-row-value">{user.uname}</span>
        </div>
      )}

      <div className="settings-row" {...nerdProps} role="switch" aria-checked={nerdInfo}>
        <span>{t('Nerd 信息')}</span>
        <span className="settings-row-value">{nerdInfo ? t('开') : t('关')}</span>
      </div>

      <div className="settings-row" {...repairProps}>
        <span>{t('账号修复')}</span>
        <span className="settings-row-value">{t('检查登录、刷新缓存与设备标识')}</span>
      </div>

      <div style={{ marginTop: 28, color: '#888', fontSize: 'calc(18px * var(--ui-scale))', lineHeight: 2 }}>
        <div style={{ fontSize: 'calc(20px * var(--ui-scale))', color: '#aaa', marginBottom: 6 }}>{t('关于')}</div>
        <div>{t('哔哩哔哩 webOS · 版本 v{v}', { v: BUILD_VERSION })}</div>
        <div>{t('联系 / 反馈：')}{CONTACT_EMAIL}</div>
        <div>{t('项目主页：')}github.com/asdf17128/bili-webos</div>
        <div style={{ fontSize: 'calc(16px * var(--ui-scale))', color: '#9b9da7', marginTop: 8 }}>{t('代理: ')}{proxyUrl}</div>
      </div>
      </div>
    </div>
  );
}
