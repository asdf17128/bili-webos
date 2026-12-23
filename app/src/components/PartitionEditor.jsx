import React, { useLayoutEffect, useRef, useState } from 'react';
import { setCustomKeyHandler } from '../hooks/useFocus';
import { t } from '../i18n';
import { DEFAULT_PARTITION_IDS, PARTITIONS } from '../utils/sidebarPartitions';
import Icon from './Icon';
import './PartitionEditor.css';

const byId = new Map(PARTITIONS.map(p => [p.rid, p]));
const clamp = (n, length) => Math.max(0, Math.min(n, length - 1));

export default function PartitionEditor({ initialIds, onClose, onSave }) {
  const [ids, setIds] = useState(initialIds);
  const [failed, setFailed] = useState(false);
  const shown = ids.map(id => byId.get(id));
  const hidden = PARTITIONS.filter(p => !ids.includes(p.rid));
  const [cursor, setCursor] = useState({ column: hidden.length ? 'hidden' : 'shown', row: 0 });
  const { column, row } = cursor;
  const panel = useRef(null);
  const pointer = useRef(false);
  const transferred = useRef(null);
  const focus = (column, row) => setCursor({ column, row });

  // Keep the source row selected so several channels can be transferred
  // without crossing the two lists after every press.
  function transfer(from, index) {
    const adding = from === 'hidden';
    const list = adding ? hidden : shown;
    const { rid } = list[index];
    transferred.current = rid;
    setIds(adding ? [...ids, rid] : ids.filter(id => id !== rid));
    if (list.length > 1) focus(from, clamp(index, list.length - 1));
    else focus(adding ? 'shown' : 'hidden', 0);
  }

  function move(index, delta) {
    const target = clamp(index + delta, ids.length);
    const next = ids.slice();
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    setIds(next);
    focus('move', target);
  }

  const actions = [
    { label: t('恢复默认'), run: () => { setIds(DEFAULT_PARTITION_IDS); setFailed(false); focus('actions', 2); } },
    { label: t('取消'), run: onClose },
    { label: t('保存'), run: () => { if (!onSave(ids)) setFailed(true); } },
  ];

  useLayoutEffect(() => {
    // Show where the transferred entry landed even when the destination
    // contains more than one screen. Keep the remote on its original side.
    if (transferred.current != null) {
      panel.current.querySelector(`[data-partition-id="${transferred.current}"]`)?.scrollIntoView({ block: 'nearest' });
      transferred.current = null;
    }
    if (!pointer.current) panel.current.querySelector('.is-current')?.scrollIntoView({ block: 'nearest' });
    setCustomKeyHandler(e => {
      e.preventDefault();
      e.stopPropagation();
      pointer.current = false;
      const back = e.keyCode === 461 || ['Backspace', 'GoBack', 'Escape'].includes(e.key);
      if (back || e.key === 'Enter') {
        if (e.repeat) return true;
        if (column === 'move') focus('shown', row);
        else if (back) onClose();
        else if (column === 'actions') actions[row].run();
        else transfer(column, row);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const delta = e.key === 'ArrowUp' ? -1 : 1;
        if (column === 'move') move(row, delta);
        else if (column === 'actions') {
          const left = row === 0 ? hidden.length > 0 : !shown.length;
          focus(left ? 'hidden' : 'shown', delta < 0 ? (left ? hidden : shown).length - 1 : 0);
        } else {
          const length = (column === 'hidden' ? hidden : shown).length;
          const target = row + delta;
          if (target < 0 || target >= length) focus('actions', column === 'hidden' ? 0 : 2);
          else focus(column, target);
        }
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const right = e.key === 'ArrowRight';
        if (column === 'actions') focus(column, clamp(row + (right ? 1 : -1), actions.length));
        else if (right && column === 'hidden' && shown.length) focus('shown', clamp(row, shown.length));
        else if (right && column === 'shown' && shown.length > 1) focus('move', row);
        else if (right) focus('actions', 2);
        else if (column === 'move') focus('shown', row);
        else if (column === 'shown' && hidden.length) focus('hidden', clamp(row, hidden.length));
      }
      return true;
    });
    return () => setCustomKeyHandler(null);
  });

  function target(name, index) {
    return {
      className: column === name && row === index ? 'is-current' : '',
      onMouseMove: () => {
        pointer.current = true;
        if (name !== column || index !== row) focus(name, index);
      },
    };
  }

  function list(name, entries, label) {
    const visible = name === 'shown';
    return <section className="partition-list" aria-label={label}>
      <h3>{label}<span>{entries.length}</span></h3>
      <div className="partition-scroll">
        {!entries.length && <p>{visible ? t('从左侧选择要展示的分区') : t('所有分区均已展示')}</p>}
        {entries.map(({ rid, label, icon }, i) => <div className="partition-entry" key={rid}
          data-partition-id={rid} data-sorting={visible && column === 'move' && row === i || undefined}>
          <button {...target(name, i)} aria-label={t(visible ? '隐藏{label}' : '展示{label}', { label: t(label) })}
            onClick={() => transfer(name, i)}>
            {visible && <span className="partition-order">{i + 1}</span>}
            <Icon name={icon} size={28} />
            <span className="partition-name">{t(label)}</span>
            <span className="partition-sign" aria-hidden="true">{visible ? '−' : '+'}</span>
          </button>
          {visible && entries.length > 1 && <div {...target('move', i)} role="group" aria-label={t('调整顺序')}>
            <button disabled={i === 0} aria-label={t('上移{label}', { label: t(label) })} onClick={() => move(i, -1)}>↑</button>
            <button disabled={i === entries.length - 1} aria-label={t('下移{label}', { label: t(label) })} onClick={() => move(i, 1)}>↓</button>
          </div>}
        </div>)}
      </div>
    </section>;
  }

  return <div className="partition-backdrop" onClick={onClose}>
    <section className="partition-editor" role="dialog" aria-modal="true" aria-label={t('侧栏分区')}
      ref={panel} onClick={e => e.stopPropagation()}>
      <header>
        <h2>{t('侧栏分区')}</h2>
        <p role="status">{failed ? t('保存失败，请检查存储空间后重试') : column === 'move'
          ? t('按 ↑ ↓ 移动分区，按 OK 完成排序')
          : t('按 OK 切换展示状态，在展示栏按 → 调整顺序')}</p>
      </header>
      <div className="partition-columns">
        {list('hidden', hidden, t('不展示'))}
        {list('shown', shown, t('展示'))}
      </div>
      <footer>
        {actions.map(({ label, run }, i) => <button key={label} {...target('actions', i)} onClick={run}>{label}</button>)}
      </footer>
    </section>
  </div>;
}
