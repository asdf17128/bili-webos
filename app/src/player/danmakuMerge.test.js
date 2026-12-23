import assert from 'node:assert/strict';
import test from 'node:test';
import { appendDanmaku, normalizeDanmaku } from './danmakuSettings.js';
import { createDanmakuMerger } from './danmakuMerge.js';

// Minimal DOM for the actual shared VOD/live renderer. Browser tests cover
// layout, animations and the remote-control settings flow.
function fixture(t, options = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  function element() {
    return {
      style: { setProperty(name, value) { this[name] = value; } },
      children: [], classList: new Set(), addEventListener() {},
      get childElementCount() { return this.children.length; },
      appendChild(node) { node.parentNode = this; this.children.push(node); },
      getContext() { return { measureText: text => ({ width: text.length * 20 }) }; },
    };
  }
  const saved = globalThis.document;
  globalThis.document = { createElement: element };
  const container = element(), lanes = [], merger = createDanmakuMerger();
  t.after(() => {
    merger.clear();
    if (saved === undefined) delete globalThis.document;
    else globalThis.document = saved;
  });
  const insert = (dm, now, text = dm.text) => appendDanmaku(container, lanes, dm, text, now,
    { danmakuMerge: true, ...options }, merger);
  return { nodes: container.children, lanes, merger, insert, tick: ms => t.mock.timers.tick(ms) };
}

test('merging is opt-in and rejects malformed stored preferences', () => {
  assert.equal(normalizeDanmaku().danmakuMerge, false);
  assert.equal(normalizeDanmaku({ danmakuMerge: 'true' }).danmakuMerge, false);
  assert.equal(normalizeDanmaku({ danmakuMerge: true }).danmakuMerge, true);
});

test('a burst holds the same node and increments in steps, pausing and clearing pending updates', t => {
  const { nodes, lanes, merger, insert, tick } = fixture(t);
  const dm = { text: '高能弹幕', time: 0 };
  insert(dm, 10);
  assert.equal(nodes[0].textContent, '高能弹幕');
  assert.equal(nodes[0].children.length, 0);
  for (let i = 1; i < 42; i++) insert({ ...dm, time: i / 20 }, 10 + i / 20);
  assert.equal(nodes.length, 1);
  assert.ok(nodes[0].classList.has('danmaku-merged'));
  assert.equal(lanes[0].kind, 'fixed');
  assert.equal(lanes[0].end, 15.05, 'repeats cannot extend the hold indefinitely');
  tick(33);
  const [label, badge] = nodes[0].children;
  assert.equal(label.textContent, dm.text);
  assert.equal(badge.textContent, ' ×2');
  merger.setPaused(true);
  tick(4000);
  assert.equal(badge.textContent, ' ×2');
  merger.setPaused(false);
  for (let i = 3; i <= 42; i++) {
    tick(33);
    assert.equal(badge.textContent, ' ×' + i);
  }
  insert({ ...dm, time: 2.9 }, 12.9);
  merger.clear();
  tick(200);
  assert.equal(badge.textContent, ' ×42');
  assert.equal(merger.add(dm.text, 2.95, 12.95), false);
});

test('group by original source after filters, anchored to first video timestamp across playback speeds', t => {
  const { nodes, insert, tick } = fixture(t, { danmakuColor: false, danmakuTop: false });
  const dm = { time: 359, text: '好' };
  assert.ok(insert(dm, 0, 'Great'));
  assert.equal(insert({ ...dm, color: '#ff0000' }, 0.1, 'Great'), false);
  assert.equal(insert({ ...dm, mode: 5 }, 0.2, 'Great'), false);
  assert.ok(insert({ ...dm, text: '棒' }, 0.3, 'Great'));
  assert.equal(nodes.length, 2);
  assert.ok(insert({ ...dm, time: 362 }, 6, 'Great'));
  tick(33);
  assert.equal(nodes[0].children[1].textContent, ' ×2');
  assert.ok(insert({ ...dm, time: 362.1 }, 6.2, 'Great'));
  tick(33);
  assert.equal(nodes.length, 2, 'no second copy while held, even after the first three seconds');
  assert.equal(nodes[0].children[1].textContent, ' ×3');
  assert.ok(insert({ ...dm, time: 364.5 }, 11.1, 'Great'));
  assert.equal(nodes.length, 3);
});

test('an isolated message cannot trigger a hold after the three-second window', t => {
  const { nodes, insert } = fixture(t);
  insert({ time: 0, text: 'single' }, 0);
  insert({ time: 3.1, text: 'single' }, 1.6);
  assert.equal(nodes.length, 2);
  assert.ok(nodes.every(node => !node.classList.has('danmaku-merged')));
});

test('live arrival time, full lanes, expiry and detached nodes are handled independently', t => {
  const { nodes, insert, tick } = fixture(t, { danmakuArea: 0.25, danmakuDensity: 12, danmakuScale: 1.6 });
  assert.ok(insert({}, 1, 'live'));
  assert.ok(insert({}, 2, 'live'));
  tick(33);
  assert.equal(nodes[0].children[1].textContent, ' ×2');
  assert.equal(insert({}, 3, 'unrelated'), false, 'the sole lane is held');
  assert.ok(insert({}, 3, 'live'));
  nodes[0].parentNode = null;
  tick(33);
  assert.equal(nodes[0].children[1].textContent, ' ×2');
  assert.ok(insert({}, 7.1, 'live'));
  assert.equal(nodes.length, 2);
});

test('an unmerged lane can be shared after its window and the next center footprint clear', t => {
  const { nodes, insert } = fixture(t, { danmakuArea: 0.25, danmakuDensity: 12, danmakuScale: 1.6 });
  assert.ok(insert({ time: 0, text: '1' }, 0));
  assert.equal(insert({ time: 4, text: '2' }, 2), false, 'fast playback, previous text approaching center');
  assert.equal(insert({ time: 3, text: '2' }, 6), false, 'slow playback, previous text still eligible');
  assert.ok(insert({ time: 3.1, text: '2' }, 6.2));
  assert.equal(nodes.length, 2);
  assert.equal(nodes[0].style.top, nodes[1].style.top);
});
