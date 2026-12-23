import { useCallback, useLayoutEffect, useRef, useState } from 'react';

// Keep insertion indices in the original list until release. Moving the rows
// during a drag would shift the drop targets underneath the pointer.
function target(panel, { rid, x, y }) {
  const section = document.elementFromPoint(x, y)?.closest('[data-list]');
  const over = section && panel.contains(section) ? section.dataset.list : null;
  let index = 0;
  if (over === 'shown') {
    const entries = section.querySelectorAll('.partition-entry[data-partition-id]');
    for (let i = 0; i < entries.length; i++) {
      const rect = entries[i].getBoundingClientRect();
      if (y < (rect.top + rect.bottom) / 2) break;
      index++;
    }
  }
  return { rid, over, index };
}

function positionGhost(panel, { x, y }) {
  const ghost = panel.querySelector('.partition-ghost');
  if (!ghost) return;
  const left = x + ghost.offsetWidth + 16 > window.innerWidth ? x - ghost.offsetWidth - 16 : x + 16;
  const top = Math.max(0, Math.min(window.innerHeight - ghost.offsetHeight, y - ghost.offsetHeight / 2));
  ghost.style.transform = `translate3d(${left}px,${top}px,0)`;
}

export default function usePartitionDrag(panelRef, onDrop) {
  const [drag, setDrag] = useState(null);
  const active = useRef(null);
  const suppressClick = useRef(false);
  const drop = useRef(onDrop);
  useLayoutEffect(() => {
    drop.current = onDrop;
    if (drag && active.current) positionGhost(panelRef.current, active.current);
  });

  const cancelDrag = useCallback(() => {
    const p = active.current;
    if (!p) return;
    cancelAnimationFrame(p.frame);
    active.current = null;
    // Back can cancel before the mouse button is released.
    suppressClick.current = true;
    setDrag(null);
  }, []);

  function startDrag(e, rid) {
    if (e.button !== 0) return;
    e.preventDefault();
    active.current = { rid, startX: e.clientX, startY: e.clientY };
  }

  useLayoutEffect(() => {
    function paint(now) {
      const p = active.current;
      const panel = panelRef.current;
      if (!p || !panel) return;
      p.frame = null;
      const next = target(panel, p);
      if (next.over !== p.over || next.index !== p.index) {
        p.over = next.over;
        p.index = next.index;
        setDrag(next);
      }
      positionGhost(panel, p);
      if (p.over !== 'shown') return;
      const list = panel.querySelector('[data-list="shown"] .partition-scroll');
      if (!list || list.scrollHeight <= list.clientHeight) return;
      const { top, bottom } = list.getBoundingClientRect();
      const dir = p.y < top + 44 ? -1 : p.y > bottom - 44 ? 1 : 0;
      if (!dir) return;
      const before = list.scrollTop;
      list.scrollTop += dir * Math.min(24, (now - (p.last || now - 16)) * 0.55);
      p.last = now;
      if (list.scrollTop !== before) p.frame = requestAnimationFrame(paint);
    }
    function move(e) {
      const p = active.current;
      if (!p) return;
      if (!p.moving && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < 14) return;
      e.stopPropagation();
      p.moving = true;
      p.x = e.clientX;
      p.y = e.clientY;
      if (!p.frame) p.frame = requestAnimationFrame(paint);
    }
    function up(e) {
      const p = active.current;
      if (!p || e.button !== 0) return;
      if (!p.moving) { active.current = null; return; }
      const end = target(panelRef.current, { rid: p.rid, x: e.clientX, y: e.clientY });
      cancelDrag();
      if (end.over) drop.current(end);
    }
    function down() {
      cancelDrag();
      suppressClick.current = false;
    }
    function click(e) {
      if (!suppressClick.current) return;
      suppressClick.current = false;
      e.preventDefault();
      e.stopPropagation();
    }
    const events = { mousedown: down, mousemove: move, mouseup: up, click, blur: cancelDrag };
    Object.keys(events).forEach(k => window.addEventListener(k, events[k], k !== 'blur'));
    return () => {
      Object.keys(events).forEach(k => window.removeEventListener(k, events[k], k !== 'blur'));
      if (active.current) cancelAnimationFrame(active.current.frame);
    };
  }, [panelRef, cancelDrag]);
  return { drag, startDrag, cancelDrag };
}
