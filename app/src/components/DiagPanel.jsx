import React, { useState, useEffect, useRef } from 'react';
import qrcode from 'qrcode-generator';
import { apiFetch, wbiFetch, getPlayUrl, probeLegacyPlayUrl, getRecommend, getServiceDiagnostics, mediaProxyBase } from '../api/client';
import { diagnosticUrls, probeRange } from '../player/cdnProbe';
import { getPlaybackReport } from '../player/playbackHealth';
import { controlTiming } from '../player/controlTiming';
import { getErrors } from '../utils/errlog';
import { getLoginTrace } from '../utils/loginTrace';
import { storage } from '../utils/storage';
import { BUILD_VERSION } from '../version';
import { t } from '../i18n';
import { useFocusable } from '../hooks/useFocus';
import { describePlayResponse, diagnosticError, diagnosticDetail, buildDiagnosticFeedback, buildDiagnosticReport } from '../utils/diagnosticReport';

// 网络诊断 (#10/#13): one screen that tells us WHY the app fails on a TV we
// can't touch. Runs the full chain (Luna service → api → wbi/risk-control →
// playurl → image proxy), shows safe error codes, and offers a local QR
// that opens a PREFILLED GitHub issue with the report — the user just scans
// with a phone and taps submit. Zero servers, nothing uploads by itself.

const KEY = { '后台服务': 'svc', 'API 连通': 'api', '推荐流(风控)': 'rcmd', '视频信息 view': 'view', '取流 playurl': 'playurl', '旧接口对照': 'playurl_legacy', '视频 CDN': 'cdn', 'CDN 测速': 'cdnspeed', '图片代理': 'imgproxy' };

// A well-known stable video for the playurl probe (B站 first video, av2).
const PROBE_BVID = 'BV1xx411c7mD';

export default function DiagPanel() {
  const [rows, setRows] = useState([]);   // {name, status: 'run'|'ok'|'fail'|'skip'|'warn', detail}
  const [{ text: reportText, url: reportUrl }, setFeedback] = useState({ text: '', url: '' });
  const [exportVisible, setExportVisible] = useState(false);
  const qrRef = useRef(null);
  useEffect(() => {
    if (exportVisible) qrRef.current?.scrollIntoView({ block: 'center' });
  }, [exportVisible, reportUrl]);
  const [lastPlayback] = useState(getPlaybackReport);
  const { props: exportProps } = useFocusable({
    id: 'content-9-1', row: 9, col: 1, group: 'content',
    onNavigate: direction => direction === 'up' ? 'content-9-0' : direction === 'down' ? 'content-10-0' : null,
    onSelect: () => { if (reportUrl) setExportVisible(v => !v); },
  });

  useEffect(() => {
    let dead = false;
    const active = new Set();
    const route = storage.getSettings().cdnRoute || 'auto';
    const results = [];
    const started = {};
    let cdnSource = 'reference';
    const push = (name, status, detail, evidence = {}) => {
      if (dead) return;
      const i = results.findIndex(r => r.name === name);
      if (status === 'run') started[name] = Date.now();
      const row = { name, stage: KEY[name], status, detail: String(detail || '').slice(0, 140),
        ...((KEY[name] === 'cdn' || KEY[name] === 'cdnspeed') ? { source: cdnSource } : {}),
        ...evidence, ms: status === 'run' ? undefined : Math.max(0, Date.now() - (started[name] || Date.now())) };
      if (i >= 0) results[i] = row; else results.push(row);
      setRows(results.slice());
    };

    const fail = (name, error) => { const safe = diagnosticError(error); push(name, 'fail', diagnosticDetail(safe), safe); };

    (async () => {
      let svc = null;

      // 1. Luna service reachable?
      push('后台服务', 'run', '');
      try {
        svc = await getServiceDiagnostics();
        push('后台服务', 'ok',
          'Node ' + buildDiagnosticReport({ nodeVersion: svc.nodeVersion }).environment.node);
      } catch (e) { fail('后台服务', e); }

      // 2. Plain API connectivity (nav: -101 when logged out still means the
      // network path is fine).
      push('API 连通', 'run', '');
      try {
        const j = await apiFetch('/x/web-interface/nav');
        const code = j && j.code;
        if (code === 0) push('API 连通', 'ok', 'code=0', { code });
        else if (code === -101) push('API 连通', 'ok', 'code=-101', { code });
        else push('API 连通', 'fail', diagnosticDetail({code, reason: 'api_error'}), {code, reason: 'api_error'});
      } catch (e) { fail('API 连通', e); }

      let rcmdPick = null;
      // 3. WBI-signed feed — the risk-control (-352) probe.
      push('推荐流(风控)', 'run', '');
      try {
        const j = await getRecommend(4, 6);
        const code = j && j.code;
        const n = j && j.data && j.data.item ? j.data.item.length : 0;
        // 顺手记一个热门长视频给下面的 CDN 探针用:av2 那个 2009 年的小视频在边缘节点
        // 是冷的(首次触碰要回源,8s 都不够)而且文件太小(测速块只剩几十 KB),
        // 拿它测出来的"超时"和"并发比值"都不可信。热门视频边缘有缓存、文件够大,
        // 测的才是这条线路本身。
        if (code === 0 && n > 0) rcmdPick = (j.data.item || []).find(it => it && it.goto === 'av' && it.bvid && it.cid && (it.duration || 0) >= 300) || null;
        if (code === 0 && n > 0) push('推荐流(风控)', 'ok', t('返回 {n} 条', { n }), { code });
        else if (code === -352) push('推荐流(风控)', 'fail', 'code=-352', { code, reason: 'api_error' });
        else push('推荐流(风控)', 'fail', diagnosticDetail({code, reason: 'invalid_response'}), {code, reason: 'invalid_response'});
      } catch (e) { fail('推荐流(风控)', e); }

      // 4. view + playurl — can we actually get a stream?
      // 探针必须走**和播放器完全一样**的路径:playurl 用 wbiFetch(带 WBI 签名)。
      // 之前这里用的是不签名的 apiFetch —— 在被风控盯上的网络里,不签名的请求
      // 比真实取流更容易被拦,于是诊断报红而视频其实能放(issue #20)。
      // 探针比生产链路脆弱 = 假警报,和测试夹具必须贴合生产是同一个道理。
      // view 单列一行 —— 以前它的失败被记成 `playurl view code=…`,看着像取流
      // 挂了,其实取流根本没跑(issue #25 就是这样误导了排查方向)。
      // 走 wbiFetch 和播放器同路径;失败时和播放器一样试 pagelist 兜底。
      push('视频信息 view', 'run', '');
      let probeCid = null;
      let probeRepresentation = null;
      try {
        const v = await wbiFetch('/x/web-interface/view', { bvid: PROBE_BVID });
        if (v && v.code === 0 && v.data?.cid) { probeCid = v.data.cid; push('视频信息 view', 'ok', 'code=0', {code: 0}); }
        else {
          const pl = await apiFetch('/x/player/pagelist', { bvid: PROBE_BVID });
          if (pl && pl.code === 0 && pl.data && pl.data.length) {
            probeCid = pl.data[0].cid;
            push('视频信息 view', 'warn', diagnosticDetail({code: v?.code}) + ' ' + t('已用 pagelist 获取视频信息'), {code: v?.code});
          } else {
            push('视频信息 view', 'fail', diagnosticDetail({code: v?.code, reason: 'no_cid'}), {code: v?.code, reason: 'no_cid'});
          }
        }
      } catch (e) { fail('视频信息 view', e); }

      push('取流 playurl', 'run', '');
      if (!probeCid) {
        push('取流 playurl', 'skip', t('缺少视频信息，未尝试取流'), { reason: 'no_cid' });
      } else try {
        const p = await getPlayUrl(PROBE_BVID, probeCid, 127, { diagnostic: true });
        const evidence = describePlayResponse(p);
        push('取流 playurl', evidence.status, diagnosticDetail(evidence), { ...evidence, source: 'reference', endpoint: 'wbi' });
        if (evidence.status === 'ok') probeRepresentation = p.data?.dash?.video?.[0] || null;
        else if (!dead) {
          // Same video, quality and flags; both requests are observational.
          push('旧接口对照', 'run', '');
          try {
            const legacy = describePlayResponse(await probeLegacyPlayUrl(PROBE_BVID, probeCid, 127));
            push('旧接口对照', legacy.status, diagnosticDetail(legacy), { ...legacy, source: 'reference', endpoint: 'legacy' });
          } catch (error) { fail('旧接口对照', error); }
        }
      } catch (e) { fail('取流 playurl', e); }

      // 4b. 视频 CDN (#29):接口全通但拉不到流,以前只能对着一堆 E: 猜。
      // 用刚拿到的真实签名 URL,经本地代理向「B站 分配的主备地址 + 兜底镜像」
      // 各拉 200KB，优先测用户所选线路。探针只报告可达性，不代表实际播放已切换。
      push('视频 CDN', 'run', '');
      try {
        let representation = probeRepresentation;
        if (rcmdPick) {
          try {
            const p2 = await getPlayUrl(rcmdPick.bvid, rcmdPick.cid, 64, { diagnostic: true });
            const v2 = p2 && p2.code === 0 && p2.data && p2.data.dash && p2.data.dash.video && p2.data.dash.video[0];
            if (describePlayResponse(p2).status === 'ok' && v2) {
              representation = v2; cdnSource = 'recommendation';
            }
          } catch (e) { /* 热门视频取流失败就退回 av2 */ }
        }
        if (!representation) {
          push('视频 CDN', 'skip', t('未取得可测媒体流，CDN 未测试'), { reason: 'no_stream' });
        } else {
          const urls = diagnosticUrls(representation, route);
          const base = mediaProxyBase();
          const one = async (url) => {
            const x = new URL(url), host = x.host;
            try {
              const r = await probeRange(`${base}/proxy/${x.host}${x.pathname}${x.search}`, 0, 200000, { active });
              return { host, url, ok: !r.timedOut, ms: r.ms, total: r.total, why: r.timedOut ? t('超时(15s)') : '' };
            } catch (e) { return { host, ok: false, why: diagnosticDetail(diagnosticError(e)) }; }
          };
          const rs = [];
          for (const url of urls) { if (dead) return; rs.push(await one(url)); }
          if (dead) return;
          const short = h => t('节点 {n}', { n: urls.findIndex(url => new URL(url).host === h) + 1 });
          const text = rs.map(r => short(r.host) + (r.ok ? ' ' + (r.ms / 1000).toFixed(1) + 's' : ' ✗' + (r.why ? '(' + r.why + ')' : ''))).join(' · ');
          if (rs[0]?.ok) push('视频 CDN', 'ok', text);
          else if (rs.some(r => r.ok)) push('视频 CDN', 'warn', text + ' — ' + t('所选节点连不上，其他镜像可用'));
          else push('视频 CDN', 'fail', text + ' — ' + t('视频节点全部连不上,试试设置里换 CDN 线路'));

          // 4c. 单连接 vs 4 并发测速。在能连上的那家镜像上,先拉一块 2MB(单连接),
          // 再在另一个偏移拆成 4 个子块并发拉,看聚合吞吐是不是明显高于单连接。
          // 这是为了搞清楚"分块并发拉流"(线程撕裂者那套)对海外用户到底有没有用:
          // 从 LA 测是负收益,但欧洲/东南亚的家庭宽带可能被按连接限速 —— 没观测点,
          // 就让用户的诊断报告替我们测。比值 ≥3 的报告多了再做代理层分块拉取。
          const good = rs.find(r => r.ok);
          if (good) {
            push('CDN 测速', 'run', '');
            try {
              const gx = new URL(good.url);
              const proxied = `${base}/proxy/${gx.host}${gx.pathname}${gx.search}`;
              const total = good.total || 0;
              const BLK = total ? Math.max(256 * 1024, Math.min(2 * 1024 * 1024, Math.floor(total / 8))) : 1024 * 1024;
              // 拉 [start,end],最多 budgetMs;超时就按已收到的字节算(慢线路也要出数)。
              const pull = (start, end, budgetMs) => probeRange(proxied, start, end, { timeoutMs: budgetMs, active });
              const s0 = total ? Math.floor(total * 0.25) : BLK;
              const p0 = total ? Math.floor(total * 0.5) : BLK * 3;
              const single = await pull(s0, s0 + BLK - 1, 10000);
              const q = Math.floor(BLK / 4);
              if (dead) return;
              const tp = Date.now();
              const parts = await Promise.all([0, 1, 2, 3].map(i => pull(p0 + i * q, p0 + (i + 1) * q - 1, 10000)));
              const parMs = Math.max(1, Date.now() - tp);
              const sMB = single.bytes / single.ms / 1000;           // bytes/ms = KB/s → /1000 = MB/s
              const pMB = parts.reduce((a, r) => a + r.bytes, 0) / parMs / 1000;
              const ratio = sMB > 0 ? (pMB / sMB) : 0;
              const detail = short(good.host) + ' ' + t('单连接(1x) {s} MB/s · 4 并发(4x) {p} MB/s (x{r})', { s: sMB.toFixed(2), p: pMB.toFixed(2), r: ratio.toFixed(1) });
              if (sMB < 0.4) push('CDN 测速', 'warn', detail + ' — ' + t('单连接偏慢,1080p 可能卡顿'));
              else push('CDN 测速', 'ok', detail);
            } catch (e) { fail('CDN 测速', e); }
          }
        }
      } catch (e) { fail('视频 CDN', e); }

      if (dead) return;
      // 5. Local image proxy (:7654) — thumbnails/segments path.
      push('图片代理', 'run', '');
      const port = (svc && svc.localProxyPort) || 7654;
      await new Promise((resolve) => {
        if (typeof window.webOS === 'undefined') { push('图片代理', 'skip', t('浏览器模式跳过')); resolve(); return; }
        const img = new Image();
        const timer = setTimeout(() => { push('图片代理', 'fail', t('超时(8s)'), {reason: 'timeout'}); resolve(); }, 8000);
        img.onload = () => { clearTimeout(timer); push('图片代理', 'ok', ':' + port); resolve(); };
        img.onerror = () => { clearTimeout(timer); push('图片代理', 'fail', t('加载失败'), {reason: 'network'}); resolve(); };
        img.src = 'http://127.0.0.1:' + port + '/proxy/i0.hdslb.com/bfs/face/member/noface.jpg?_t=' + Date.now();
      });

      // Only this allowlisted snapshot crosses into preview / QR. Do not
      // export raw service objects, error text, hosts, timestamps or content.
      const chrome = /Chrome\/(\d+)/.exec(navigator.userAgent);
      const report = { version: BUILD_VERSION, chromeMajor: chrome ? Number(chrome[1]) : null,
        nodeVersion: svc?.nodeVersion, platform: window.PalmServiceBridge ? 'tv' : 'browser',
        route, controls: controlTiming.snapshot(), checks: results, service: svc, login: getLoginTrace(),
        playback: lastPlayback, startup: lastPlayback?.startup, qualitySwitch: lastPlayback?.qualitySwitch,
        errors: [...(svc?.recentErrors || []).slice(-4), ...getErrors().slice(-4)] };
      if (!dead) setFeedback(buildDiagnosticFeedback(report));

    })();

    return () => { dead = true; active.forEach(xhr => xhr.abort()); active.clear(); };
  }, []);

  // Render the QR as an SVG string (qrcode-generator is ES5-safe for old TVs).
  let qrSvg = '', qrWidth = 340;
  if (exportVisible && reportUrl) {
    try {
      const qr = qrcode(0, 'L');
      qr.addData(reportUrl);
      qr.make();
      qrSvg = qr.createSvgTag({ cellSize: 3, margin: 12 });
      qrWidth = qr.getModuleCount() * 3 + 24 + 12; // modules + quiet zone + container padding
    } catch (e) { /* URL too long for QR — text fallback below */ }
  }

  const ICON = { ok: '✅', fail: '❌', run: '⏳', skip: '⏭️', warn: '⚠️' };
  const startup = lastPlayback?.startup;
  const seconds = ms => ms == null ? '—' : (ms / 1000).toFixed(2) + 's';
  const stageNames = { engine: t('播放器初始化'), attach: t('媒体连接'), view: t('视频信息'), resume: t('续播查询'), url: t('获取播放地址'), probe: t('杜比检测'), load: t('媒体加载') };
  return (
    <div className="diagnostic-panel" style={{ marginTop: 18, padding: '16px 20px', background: 'rgba(255,255,255,0.05)', borderRadius: 10 }}>
      <div style={{ display: 'flex', gap: 24 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="startup-summary" style={{ marginBottom: 16, fontSize: 'calc(18px * var(--ui-scale))', lineHeight: 1.7, color: '#ccc' }}>
            <div style={{ color: '#fff' }}>{t('最近一次起播')} · {seconds(lastPlayback?.startupMs ?? startup?.elapsedMs)}
              {startup && startup.state !== 'ready' && ' · ' + (startup.state === 'failed' ? t('加载失败') : startup.state === 'cancelled' ? t('已退出') : t('加载中…'))}
            </div>
            {!lastPlayback && <div>{t('先播放一个视频，再打开诊断查看起播耗时')}</div>}
            {startup && <>
              <div>{t('阶段耗时（并行执行，不相加）')}：{Object.keys(stageNames).filter(k => startup.stages[k]).map(k => {
                const s = startup.stages[k];
                return stageNames[k] + ' ' + seconds(s.ms) + (s.count > 1 ? ' ×' + s.count : '') + (s.pending ? '…' : '') + (s.errors ? ' !' + s.errors : '');
              }).join(' · ')}</div>
              <div>{t('从打开视频开始')}：{t('首个媒体响应')} {seconds(startup.points.response)} · {t('媒体就绪')} {seconds(startup.points.data)} · {t('播放事件')} {seconds(startup.points.playing)}</div>
            </>}
          </div>
          <div style={{ color: '#aaa', marginBottom: 8, fontSize: 'calc(16px * var(--ui-scale))' }}>{t('下方探针使用测试视频，不代表刚才播放的视频；请结合上方最近一次起播判断。')}</div>
          {rows.map(r => (
            <div key={r.name} style={{ fontSize: 'calc(18px * var(--ui-scale))', lineHeight: 1.9, color: r.status === 'fail' ? '#ff7a7a' : '#ccc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {ICON[r.status] || ''} {t(r.name)}{r.detail ? ` — ${r.detail}` : ''}
            </div>
          ))}
          <div style={{ marginTop: 16, fontSize: 'calc(16px * var(--ui-scale))' }}>
            <div>{t('诊断报告预览（仅本机）')}</div>
            <div style={{ color: '#aaa', margin: '8px 0' }}>{t('报告仅含版本、阶段、错误码和计数，不含账号、IP、设备标识或观看内容。')}</div>
            <div className="settings-row diagnostic-export" role="button" aria-disabled={!reportUrl} {...exportProps}>
              {exportVisible ? t('隐藏反馈二维码') : t('生成反馈二维码')}
            </div>
            <div style={{ color: '#aaa', marginTop: 8 }}>{t('扫码后会把预览内容带到 GitHub；只有提交 issue 后才会公开。')}</div>
            {exportVisible && !qrSvg && <p role="alert">{t('二维码生成失败，请拍摄下方诊断报告反馈。')}</p>}
            {reportText && <pre className="diagnostic-preview" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'break-word', lineHeight: 1.5 }}>{reportText}</pre>}

          </div>
        </div>
        {qrSvg && (
          <div ref={qrRef} className="diagnostic-report" style={{ width: qrWidth, flexShrink: 0, textAlign: 'center' }}>
            <div style={{ background: '#fff', borderRadius: 8, padding: 6, display: 'inline-block' }}
              dangerouslySetInnerHTML={{ __html: qrSvg }} />
            <div style={{ fontSize: 'calc(16px * var(--ui-scale))', color: '#ccc', marginTop: 8, lineHeight: 1.5 }}>
              {t('扫码后会把预览内容带到 GitHub；只有提交 issue 后才会公开。')}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
