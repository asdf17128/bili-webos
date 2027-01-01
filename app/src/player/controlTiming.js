// Bounded numeric-only diagnostics. Timer/rAF delays are scheduling proxies,
// never physical display latency. No keys, video IDs, URLs or wall-clock times.
// Capture only the selected DASH format at load time. Never retain the
// representation (it contains signed media URLs) in the timing callbacks.
export function controlTrack(qn, rep, dolbyCodec, reduced) {
  const [n, d = '1'] = String(rep.frameRate || rep.frame_rate || '').split('/');
  const fps = reduced ? 60 : Math.round(Number(n) / Number(d));
  const family = String(dolbyCodec || rep.codecs || '').split('.')[0].toLowerCase();
  const codec = ['avc1', 'avc3'].includes(family) ? 7 : ['hvc1', 'hev1', 'dvh1', 'dvhe'].includes(family) ? 12 : family === 'av01' ? 13 : 0;
  return { qn, w: rep.width, h: rep.height, fps, codec };
}

export const CONTROL_ACTION = { buttons: 1, seek: 2, shelf: 3 };

// Keep a single worst sample per playback state. Avoid charging a slow
// callback to whatever quality happens to be active when it finally runs.
function noteDelay(row, ms, action, track) {
  if (!action || ms < 100 || ms <= (row.slowMs || 0)) return;
  row.slowMs = ms;
  row.action = action;
  for (const key of ['qn', 'w', 'h', 'fps', 'codec']) {
    if (Number.isInteger(track?.[key]) && track[key] > 0) row[key] = track[key];
    else delete row[key];
  }
}

export function createControlTiming(now, frame, timer = callback => setTimeout(callback, 0)) {
  let groups = {}, pending = false, generation = 0, handlerRow = null;
  return {
    reset() { groups = {}; pending = false; generation++; handlerRow = null; },
    record(result, age, paused, action, track) {
      const name = paused ? 'paused' : 'playing';
      const row = groups[name] || (groups[name] = { keys: 0, stale: 0, coalesced: 0, ageMax: 0, frameMax: 0, frames: 0, timerMax: 0, timers: 0, handlerMax: 0 });
      // handled() runs after record() incremented keys. Pair it with this
      // sample so key 120 counts and subsequent ignored events cannot alter it.
      handlerRow = row.keys < 120 ? row : null;
      if (!handlerRow) return;
      row.keys++;
      if (result === 'stale') row.stale++;
      if (result === 'repeat') row.coalesced++;
      if (Number.isFinite(age) && age >= 0 && age <= 60000) {
        row.ageMax = Math.max(row.ageMax, Math.round(age));
        noteDelay(row, Math.round(age), action, track);
      }
      if (pending) return;
      pending = true;
      const start = now(), current = generation;
      let completed = 0;
      const finish = type => {
        if (current !== generation) return;
        row[type === 'frame' ? 'frames' : 'timers']++;
        const elapsed = Math.min(60000, Math.round(now() - start));
        row[type + 'Max'] = Math.max(row[type + 'Max'], elapsed);
        noteDelay(row, elapsed, action, track);
        if (++completed === 2) pending = false;
      };
      frame(() => finish('frame'));
      timer(() => finish('timer'));
    },
    handled(ms, paused) {
      const row = handlerRow;
      handlerRow = null;
      if (row && row === groups[paused ? 'paused' : 'playing'] && Number.isFinite(ms)) row.handlerMax = Math.min(60000, Math.max(row.handlerMax, Math.round(ms)));
    },
    snapshot() { return Object.fromEntries(Object.entries(groups).map(([name,row]) => [name,{...row}])); },
  };
}
export const controlTiming = createControlTiming(() => performance.now(), callback => requestAnimationFrame(callback));
