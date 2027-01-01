import { useCallback, useEffect, useRef, useState } from 'react';
import { getFollowedSeries } from '../api/client';
import { parseFollowedSeriesPage } from '../utils/followedSeries';
import { onFocusChange } from './useFocus';

const empty = { items: [], page: 0, hasMore: true, loading: false, error: null };

// SettingsPage is keyed by account. Keep one page cursor per list for as
// long as My Library is open, including while the player covers it.
export default function useFollowedSeries(mid, type, cols) {
  const [lists, setLists] = useState({});
  const current = lists[type] || empty;
  const pending = useRef(new Set());

  const load = useCallback(async () => {
    if (!mid || !type || !current.hasMore || pending.current.has(type)) return;
    pending.current.add(type);
    const page = current.page + 1;
    const update = next => setLists(old => ({ ...old, [type]: next }));
    update({ ...current, loading: true, error: null });
    try {
      const response = await getFollowedSeries(mid, type, page);
      const result = parseFollowedSeriesPage(response, page, current.items, mid);
      update({ ...result, page, loading: false, error: null });
    } catch (error) {
      update({ ...current, loading: false, error });
    } finally {
      pending.current.delete(type);
    }
  }, [mid, type, current]);

  useEffect(() => {
    if (current === empty) load();
  }, [current, load]);

  useEffect(() => {
    if (!type || current.loading || current.error || !current.hasMore || !current.items.length) return;
    // Hovering the footer must not fetch the next page and unmount the
    // focused Load more button before the viewer can click it.
    const lastCardRow = Math.ceil(current.items.length / cols);
    return onFocusChange(id => {
      const match = id?.match(/^content-(\d+)-/);
      if (match && +match[1] === lastCardRow) load();
    });
  }, [current, type, cols, load]);

  return { ...current, loading: current === empty || current.loading, load };
}
