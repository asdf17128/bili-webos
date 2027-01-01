// Keep only the latest failed QR attempt until the next attempt. No QR contents,
// session material, response text or account information crosses this boundary.
let lastFailure = null;

export function sanitizeLoginFailure(value) {
  const { stage, reason, code, ms } = value || {};
  if (!['generate', 'render', 'poll', 'scanned', 'confirm'].includes(stage)) return null;
  if (!['api_error', 'invalid_response', 'network', 'timeout', 'expired', 'session_changed', 'missing_session', 'unknown'].includes(reason)) return null;
  const failure = { stage, reason };
  if (Number.isInteger(code) && Math.abs(code) <= 100000) failure.code = code;
  if (Number.isFinite(ms)) failure.ms = Math.max(0, Math.min(3600000, Math.round(ms)));
  return failure;
}

export function recordLoginFailure(stage, reason, code, ms) {
  lastFailure = sanitizeLoginFailure({ stage, reason, code, ms });
}
export function clearLoginTrace() { lastFailure = null; }
export function getLoginTrace() { return lastFailure && { ...lastFailure }; }
