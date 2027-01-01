import React, { useState, useEffect, useRef } from 'react';
import { getNavInfo, qrCodeGenerate, qrCodePoll } from '../api/client';
import { clearLoginTrace, recordLoginFailure } from '../utils/loginTrace';
import { storage } from '../utils/storage';
import { cancelContentFocus } from '../hooks/useFocus';
import { holdPrefetch } from '../utils/perfFlags';
import QRCode from 'qrcode';
import { t } from '../i18n';

const POLL_INTERVAL = 2000;
const MAX_INVALID_POLLS = 2;
const hasText = value => typeof value === 'string' && value.trim().length > 0;
const apiFailure = code => Number.isInteger(code) && code !== 0 ? 'api_error' : 'invalid_response';
const transportFailure = error => /timeout|timed out/i.test(error?.message) ? 'timeout' : 'network';

export default function LoginPage({ onLogin, onClose }) {
  const [status, setStatus] = useState('loading');
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState(0);
  const canvasRef = useRef(null);
  useEffect(() => holdPrefetch(), []);

  useEffect(() => {
    let alive = true, timer;
    const started = Date.now();
    const generation = storage.getAuthGeneration();
    const initial = storage.getAuth() || {};
    const matches = expected => {
      const auth = storage.getAuth() || {};
      return alive && generation === storage.getAuthGeneration() &&
        auth.SESSDATA === expected.SESSDATA && auth.DedeUserID === expected.DedeUserID;
    };
    const guard = expected => () => {
      if (!matches(expected)) throw new Error('Login session changed');
    };
    clearLoginTrace();
    cancelContentFocus();
    setStatus('loading'); setSelected(0);
    const later = (fn, ms) => { if (alive) timer = setTimeout(fn, ms); };
    const fail = (stage, reason, code) => {
      if (!alive) return;
      recordLoginFailure(stage, reason, code, Date.now() - started);
      setStatus('error-' + stage); setSelected(0);
    };

    // The phone has approved the code. Only recheck the new session, never
    // poll a consumed QR again or accept the previous account's profile.
    const confirm = refreshToken => {
      const session = storage.getAuth() || {};
      if (!hasText(session.SESSDATA) || !session.DedeUserID || session.SESSDATA === initial.SESSDATA) {
        return fail('confirm', 'missing_session');
      }
      setStatus('confirming');
      const check = async retry => {
        if (!matches(session)) return fail('confirm', 'session_changed');
        let nav, failure;
        try { nav = await getNavInfo(guard(session)); }
        catch (error) { failure = transportFailure(error); }
        if (!matches(session)) return fail('confirm', 'session_changed');
        const guest = nav?.code === -101 || (nav?.code === 0 && nav.data?.isLogin === false);
        if (retry && (guest || failure === 'network')) return later(() => check(false), 1000);
        if (nav?.code !== 0 || nav.data?.isLogin !== true) return fail('confirm', failure || apiFailure(nav?.code), nav?.code);
        if (String(nav.data.mid) !== String(session.DedeUserID)) return fail('confirm', 'session_changed');
        if (hasText(refreshToken)) storage.setAuth({ ...storage.getAuth(), refresh_token: refreshToken });
        clearLoginTrace();
        onLogin(nav.data);
      };
      check(true);
    };

    const generate = async () => {
      let res;
      try { res = await qrCodeGenerate(guard(initial)); }
      catch (error) { return fail('generate', matches(initial) ? transportFailure(error) : 'session_changed'); }
      if (!alive) return;
      if (res?.code !== 0 || !hasText(res.data?.url) || !hasText(res.data?.qrcode_key)) {
        return fail('generate', apiFailure(res?.code), res?.code);
      }
      try {
        await QRCode.toCanvas(canvasRef.current, res.data.url, {
          width: 320, margin: 2, color: { dark: '#000', light: '#fff' },
        });
      } catch { return fail('render', 'unknown'); }
      if (!alive) return;
      setStatus('waiting');
      let invalid = 0, stage = 'poll';
      const poll = async () => {
        let result;
        try { result = await qrCodePoll(res.data.qrcode_key, guard(initial)); }
        catch (error) { return fail(stage, matches(initial) ? transportFailure(error) : 'session_changed'); }
        if (!alive) return;
        const code = result?.code === 0 ? result.data?.code : undefined;
        if (code === 0) return confirm(result.data.refresh_token);
        if (code === 86038) {
          if (stage === 'scanned') recordLoginFailure(stage, 'expired', code, Date.now() - started);
          setStatus('expired');
          return later(generate, 1000);
        }
        if (code === 86101 || code === 86090) {
          invalid = 0;
          stage = code === 86090 ? 'scanned' : 'poll';
          setStatus(stage === 'scanned' ? 'scanned' : 'waiting');
        } else if (++invalid >= MAX_INVALID_POLLS) {
          const failureCode = result?.code === 0 ? code : result?.code;
          return fail(stage, apiFailure(failureCode), failureCode);
        }
        later(poll, POLL_INTERVAL);
      };
      later(poll, POLL_INTERVAL);
    };
    generate();
    return () => { alive = false; clearTimeout(timer); };
  }, [retry, onLogin]);

  const failed = status.startsWith('error-');
  const actions = failed
    ? [{ label: t('重试'), run: () => setRetry(n => n + 1) }, { label: t('暂不登录'), run: onClose }]
    : [{ label: t('暂不登录'), run: onClose }];
  // Capture at the modal boundary so arrows, OK and the wheel cannot operate
  // the still-mounted page underneath. Closing keeps its previous focus intact.
  useEffect(() => {
    const handler = e => {
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Backspace', 'GoBack'].includes(e.key) && e.keyCode !== 461) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.keyCode === 461 || ['Escape', 'Backspace', 'GoBack'].includes(e.key)) onClose?.();
      else if (e.key === 'Enter') actions[Math.min(selected, actions.length - 1)].run?.();
      else setSelected(i => (i + 1) % actions.length);
    };
    const blockWheel = e => { e.preventDefault(); e.stopImmediatePropagation(); };
    window.addEventListener('keydown', handler, true);
    window.addEventListener('wheel', blockWheel, { capture: true, passive: false });
    return () => { window.removeEventListener('keydown', handler, true); window.removeEventListener('wheel', blockWheel, true); };
  }, [status, selected, onClose]);

  const text = {
    waiting: t('请使用哔哩哔哩手机客户端扫描二维码'), scanned: t('已扫描，请在手机上确认登录'),
    loading: t('正在获取二维码…'), confirming: t('正在确认登录，请稍候…'),
    expired: t('二维码已过期，正在刷新...'),
    'error-generate': t('无法获取二维码，请重试'),
    'error-render': t('无法显示二维码，请重试'),
    'error-poll': t('无法获取扫码状态，请重试'),
    'error-scanned': t('已扫码，但未收到确认结果，请重试'),
    'error-confirm': t('电视未能确认登录，请重新扫码'),
  };
  const showQr = status === 'waiting' || status === 'scanned';
  return <div className="login-page" role="dialog" aria-modal="true" aria-labelledby="login-title">
    <h1 id="login-title">{t('扫码登录')}</h1>
    <p className="login-subtitle">{t('扫码登录，同步你的关注与收藏')}</p>
    <div className="login-qr">
      <canvas ref={canvasRef} style={{ display: showQr ? 'block' : 'none' }} />
      {!showQr && (failed ? <span className="login-qr-error">◇</span> : <div className="loading-spinner" />)}
    </div>
    <div className="login-tip" role="status">{text[status] || text.waiting}</div>
    <div className="login-actions">{actions.map((action, index) => <button type="button" key={action.label}
      className={`tv-action${Math.min(selected, actions.length - 1) === index ? ' focused' : ''}`}
      onMouseEnter={() => setSelected(index)} onClick={action.run}>{action.label}</button>)}</div>
    <p className="login-back-hint">{t('返回键关闭，继续浏览')}</p>
  </div>;
}
