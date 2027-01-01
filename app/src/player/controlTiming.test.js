import test from 'node:test';
import assert from 'node:assert/strict';
import {createControlTiming, controlTrack, CONTROL_ACTION} from './controlTiming.js';
test('control timings bound paired callbacks and separate timer from frame delay',()=>{
 let time=0;const frames=[],timers=[];const t=createControlTiming(()=>time,f=>frames.push(f),f=>timers.push(f));
 t.record('accept',2,false);t.handled(4,false);time=10;timers.shift()();time=1400;frames.shift()();
 assert.deepEqual(t.snapshot().playing,{keys:1,stale:0,coalesced:0,ageMax:2,frameMax:1400,frames:1,timerMax:10,timers:1,handlerMax:4});
 for(let i=0;i<200;i++)t.record('stale',300,false);
 assert.equal(frames.length,1);assert.equal(timers.length,1);assert.equal(t.snapshot().playing.keys,120);
 time=1450;frames.shift()();timers.shift()();
 t.record('accept',2,true);time=1466;frames.shift()();timers.shift()();assert.equal(t.snapshot().paused.frameMax,16);
 const copy=t.snapshot();copy.playing.keys=0;assert.equal(t.snapshot().playing.keys,120);
});
test('reset invalidates both pending callbacks without contaminating next video',()=>{
 const frames=[],timers=[];const t=createControlTiming(()=>0,f=>frames.push(f),f=>timers.push(f));t.record('accept',0,false);t.reset();frames.shift()();timers.shift()();assert.deepEqual(t.snapshot(),{});
 t.record('accept',Infinity,true);assert.equal(frames.length,1);assert.equal(timers.length,1);assert.equal(t.snapshot().paused.ageMax,0);
});

test('control timing includes the last accepted sample and freezes after the cap', () => {
  const timing = createControlTiming(() => 0, fn => fn(), fn => fn());
  for (let i = 1; i <= 121; i++) {
    timing.record('accept', 1, false);
    timing.handled(i === 121 ? 2000 : i === 120 ? 1500 : 5, false);
    if (i >= 119) {
      const { keys, handlerMax } = timing.snapshot().playing;
      assert.equal(keys, Math.min(120, i));
      assert.equal(handlerMax, i < 120 ? 5 : 1500);
    }
  }
});

test('slow input keeps the action and track at dispatch, even through a quality change', () => {
  let time = 0;
  const frames = [], timers = [];
  const timing = createControlTiming(() => time, fn => frames.push(fn), fn => timers.push(fn));
  const track = controlTrack(80, { width: 1920, height: 960, frameRate: '30000/1001', codecs: 'avc1.640033', baseUrl: 'private' });
  assert.deepEqual(track, { qn: 80, w: 1920, h: 960, fps: 30, codec: 7 });
  const next = controlTrack(126, { width: 3840, height: 2160, frame_rate: '120' }, 'dvh1.08', true);
  assert.equal(next.fps, 60);
  assert.equal(next.codec, 12);
  timing.record('accept', 1, false, CONTROL_ACTION.buttons, track);
  time = 12; timers.shift()();
  assert.equal(timing.snapshot().playing.action, undefined);
  timing.record('repeat', 3, false, CONTROL_ACTION.seek, next);
  time = 1500; frames.shift()();
  const row = timing.snapshot().playing;
  assert.equal(row.action, CONTROL_ACTION.buttons);
  assert.equal(row.slowMs, 1500);
  assert.equal(row.qn, 80);
  assert.equal(row.h, 960);
  timing.record('stale', 1800, false, CONTROL_ACTION.shelf, null);
  assert.equal(timing.snapshot().playing.action, CONTROL_ACTION.shelf);
  assert.equal(timing.snapshot().playing.qn, undefined);
  assert.ok(Object.values(timing.snapshot().playing).every(Number.isFinite));
});
