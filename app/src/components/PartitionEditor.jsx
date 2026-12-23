import React, { useLayoutEffect, useRef, useState } from 'react';
import { setCustomKeyHandler } from '../hooks/useFocus';
import { getLocale, t } from '../i18n';
import { DEFAULT_PARTITION_IDS, PARTITIONS } from '../utils/sidebarPartitions';
import Icon from './Icon';
import usePartitionDrag from './usePartitionDrag';
import './PartitionEditor.css';

const byId = new Map(PARTITIONS.map(p => [p.rid, p]));
const clamp = (i, length) => Math.max(0, Math.min(i, length - 1));
const equal = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);
function place(ids, rid, index) {
  const next = ids.filter(id => id !== rid);
  next.splice(index, 0, rid);
  return next;
}

export default function PartitionEditor({ initialIds, onClose, onSave }) {
  const panel = useRef(null);
  const [history, setHistory] = useState([initialIds]);
  const ids = history[history.length - 1];
  const [moving, setMoving] = useState(null);
  const [failed, setFailed] = useState(false);
  const [pointer, setPointer] = useState(false);
  const [cursor, setCursor] = useState({ area: ids.length ? 'shown' : 'hidden', index: 0 });
  const { area, index } = cursor;
  const last = useRef({ shown: 0, hidden: 0 });
  const lastList = useRef(area);
  const [recent, setRecent] = useState(null);
  const columns = getLocale() === 'zh' ? 4 : 3;
  const order = moving ? place(ids, moving.rid, moving.index) : ids;
  const hidden = PARTITIONS.filter(p => !ids.includes(p.rid));
  const dirty = !equal(initialIds, order);
  const { drag, startDrag, cancelDrag } = usePartitionDrag(panel, drop);

  function focus(area, index) {
    if (area === 'shown' || area === 'hidden') {
      last.current[area] = index;
      lastList.current = area;
    }
    setCursor({ area, index });
  }
  function goToList(side = lastList.current) {
    const shown = side === 'shown' ? ids.length > 0 : !hidden.length;
    focus(shown ? 'shown' : 'hidden', shown ? clamp(last.current.shown, ids.length) : clamp(last.current.hidden, hidden.length));
  }
  function change(next, rid) {
    setMoving(null);
    setFailed(false);
    if (equal(ids, next)) return;
    setHistory(prev => [...prev.slice(-49), next]);
    setRecent(rid);
  }
  function undo() {
    if (history.length < 2) return;
    setHistory(history.slice(0, -1));
    setRecent(null);
    setFailed(false);
    if (history.length === 2) {
      const previous = history[0];
      focus(previous.length ? 'shown' : 'hidden', 0);
    }
  }
  function reset() {
    change(DEFAULT_PARTITION_IDS, null);
    last.current = { shown: 0, hidden: 0 };
    focus('shown', 0);
  }
  function save() {
    if (!dirty) return onClose();
    if (!onSave(order)) {
      if (moving) change(order, moving.rid);
      setFailed(true);
      focus('footer', 1);
    }
  }
  // Leave the cursor in the source list for repeated clicks. The opposite
  // list remembers the transferred item so a single crossing finds it again.
  function hide(rid) {
    const next = order.filter(id => id !== rid);
    change(next, rid);
    const dest = PARTITIONS.filter(p => !next.includes(p.rid)).findIndex(p => p.rid === rid);
    last.current.hidden = dest;
    if (next.length) focus('shown', clamp(order.indexOf(rid), next.length));
    else focus('hidden', dest);
  }
  function add(rid, i) {
    change([...order, rid], rid);
    last.current.shown = ids.length;
    if (hidden.length > 1) focus('hidden', clamp(i, hidden.length - 1));
    else focus('shown', ids.length);
  }
  function drop({ rid, over, index }) {
    const source = ids.indexOf(rid);
    if (over === 'hidden') {
      if (source >= 0) hide(rid);
    } else {
      const dest = source >= 0 && source < index ? index - 1 : index;
      change(place(ids, rid, dest), rid);
      focus('shown', dest);
    }
  }
  function moveTo(i) {
    const dest = clamp(i, ids.length);
    setMoving({ rid: moving.rid, index: dest });
    focus('shown', dest);
  }
  function finishMove(commit, dest = moving.index) {
    const i = commit ? dest : ids.indexOf(moving.rid);
    if (commit) change(place(ids, moving.rid, i), moving.rid);
    else setMoving(null);
    focus('shown', i);
  }
  function selectShown(i) {
    if (moving) return finishMove(true, i);
    focus('shown', i);
    setMoving({ rid: ids[i], index: i });
  }

  const actions = {
    header: [
      { label: t('撤销'), icon: 'undo', run: undo, disabled: history.length === 1 },
      { label: t('恢复默认'), icon: 'refresh', run: reset },
    ],
    footer: [
      { label: t('取消'), run: onClose },
      { label: t('保存'), icon: 'check', run: save },
    ],
  };
  function navigate(key) {
    const back = ['Backspace', 'GoBack', 'Escape'].includes(key);
    if (moving) {
      if (back) finishMove(false);
      if (key === 'Enter') finishMove(true);
      if (key === 'ArrowRight') hide(moving.rid);
      if (key === 'ArrowLeft') moveTo(0);
      if (key === 'ArrowDown') moveTo(moving.index + 1);
      if (key === 'ArrowUp') moveTo(moving.index - 1);
      return;
    }
    if (back) {
      if (!dirty) onClose();
      else if (area === 'footer') goToList();
      else focus('footer', 1);
      return;
    }
    if (key === 'Enter') {
      if (area === 'shown') selectShown(index);
      else if (area === 'hidden') add(hidden[index].rid, index);
      else actions[area][index].run();
      return;
    }
    const dy = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
    const dx = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
    if (actions[area]) {
      if (dy) goToList();
      const next = actions[area][index + dx];
      if (dx && next && !next.disabled) focus(area, index + dx);
    } else if (dy) {
      const width = area === 'shown' ? 1 : columns;
      const length = area === 'shown' ? ids.length : hidden.length;
      if (index + dy * width < 0) focus('header', history.length > 1 ? 0 : 1);
      else if ((Math.floor(index / width) + dy) * width >= length) focus('footer', 1);
      else focus(area, clamp(index + dy * width, length));
    } else if (area === 'shown') {
      if (dx > 0 && hidden.length) goToList('hidden');
      if (dx < 0 && history.length > 1) focus('header', 0);
    } else if (dx < 0 && index % columns === 0) {
      if (ids.length) goToList('shown');
    } else if (dx && (dx < 0 || index % columns < columns - 1) && hidden[index + dx]) {
      focus('hidden', index + dx);
    }
  }
  useLayoutEffect(() => {
    setCustomKeyHandler(e => {
      e.preventDefault();
      e.stopPropagation();
      if (drag) { cancelDrag(); return true; }
      const key = e.keyCode === 461 ? 'GoBack' : e.key;
      if (e.repeat && (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(key) ||
          actions[area] || (moving && key === 'ArrowRight'))) return true;
      setPointer(false);
      navigate(key);
      return true;
    });
    return () => setCustomKeyHandler(null);
  });

  // Scroll only the list that changed. Never move the page under a pointer.
  useLayoutEffect(() => {
    const n = panel.current.querySelector('[data-recent]');
    n?.scrollIntoView({ block: 'nearest' });
  }, [recent]);
  useLayoutEffect(() => {
    if (!pointer) panel.current.querySelector('.is-current')?.scrollIntoView({ block: 'nearest' });
  }, [cursor, pointer, moving]);

  function target(name, i) {
    const current = area === name && index === i;
    return {
      className: current && !drag ? 'is-current' : '',
      onMouseMove: () => {
        if (!pointer) setPointer(true);
        if (!current && !moving && !drag) focus(name, i);
      },
    };
  }
  function buttons(name) {
    return <div className="partition-actions">
      {actions[name].map(({ label, icon, run, disabled }, i) => (
        <button key={label} {...target(name, i)} disabled={disabled || (!!moving && name === 'header')} onClick={run}>
          {icon && <Icon name={icon} size={28} />}{label}
        </button>
      ))}
    </div>;
  }
  function list(side, entries, title) {
    const shown = side === 'shown';
    const hides = !shown && drag?.over === side && ids.includes(drag.rid);
    return <section className="partition-list" data-list={side} aria-label={title} data-hiding={hides || undefined}>
      <h3>{title}<span>{entries.length}</span></h3>
      <div className="partition-scroll">
        {!entries.length && <div className="partition-empty">
          <Icon name={shown ? 'sidebar' : 'check'} size={56} />
          {shown ? t('从右侧添加分区') : t('所有分区均已展示')}
        </div>}
        {entries.map(({ rid, label, icon }, i) => {
          const name = t(label);
          const picked = moving?.rid === rid;
          const item = target(side, i);
          return <div className="partition-entry" key={rid} data-partition-id={rid}
            onMouseMove={item.onMouseMove}
            data-recent={recent === rid || undefined} data-sorting={picked || undefined}
            data-dragging={drag?.rid === rid || undefined}
            data-insert={shown && drag?.over === side ? (drag.index === i ? 'before' : i === entries.length - 1 && drag.index === i + 1 ? 'after' : undefined) : undefined}>
            <button className={item.className}
              aria-label={t(shown ? '移动{label}' : '展示{label}', { label: name })}
              onMouseDown={e => { if (!moving) startDrag(e, rid); }}
              onClick={() => shown ? selectShown(i) : add(rid, i)}>
              {shown && <span className="partition-order">{i + 1}</span>}
              <Icon name={icon} size={32} />
              <span className="partition-name">{name}</span>
              <Icon name={shown ? (picked ? 'check' : 'grip') : 'plus'} size={28} className="partition-mark" />
            </button>
            {shown && (picked || (pointer && !moving && area === 'shown' && index === i && !drag)) &&
              [-1, 1].map(step => <button key={step} className="partition-step"
              aria-label={t(step < 0 ? '上移{label}' : '下移{label}', { label: name })}
              disabled={!entries[i + step]} onClick={() => {
                if (picked) moveTo(i + step);
                else { change(place(ids, rid, i + step), rid); focus('shown', i + step); }
              }}>
              <Icon name="arrow" size={26} />
            </button>)}
            {shown && <button className="partition-minus" aria-label={t('隐藏{label}', { label: name })}
              onClick={() => hide(rid)}><Icon name="minus" size={28} /></button>}
          </div>;
        })}
      </div>
      {hides && <div className="partition-drop">{t('松开即可隐藏')}</div>}
    </section>;
  }

  const hints = moving
    ? [['↑ ↓','移动'], ['←','置顶'], ['→','隐藏'], ['OK','放下'], ['返回','取消']]
    : area === 'footer' && dirty ? [['OK', actions.footer[index].label], ['返回','继续编辑']]
    : pointer ? [['±','添加或隐藏'], ['grip','按住拖动可排序或移到另一栏']]
    : area === 'shown' ? [['OK','排序或隐藏'], ...(hidden.length ? [['→','添加分区']] : []), ['返回',dirty ? '去保存' : '退出']]
    : area === 'hidden' ? [['OK','添加到侧栏'], ['返回',dirty ? '去保存' : '退出']]
    : [['OK', actions[area][index].label], ['返回',dirty ? '去保存' : '退出']];
  return <div className="partition-editor" role="dialog" aria-modal="true" aria-label={t('侧栏分区')}
    ref={panel} data-columns={columns} data-drag={drag ? true : undefined} data-pointer={pointer || undefined}>
    <header>
      <h2><Icon name="sidebar" size={48} />{t('侧栏分区')}</h2>
      {buttons('header')}
    </header>
    <div className="partition-columns">
      {list('shown', order.map(id => byId.get(id)), t('展示'))}
      {list('hidden', hidden, t('不展示'))}
    </div>
    <footer>
      <div className="partition-hints" role="status">
        {failed ? t('保存失败，请检查存储空间后重试') : hints.map(([key, label]) =>
          <span key={key}><kbd>{key === 'grip' ? <Icon name="grip" /> : t(key)}</kbd>{t(label)}</span>)}
      </div>
      {buttons('footer')}
    </footer>
    {drag && <div className="partition-ghost"><Icon name={byId.get(drag.rid).icon} size={30} />{t(byId.get(drag.rid).label)}</div>}
  </div>;
}
