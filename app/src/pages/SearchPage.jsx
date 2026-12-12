import CardGrid from '../components/CardGrid';
import React, { useState, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { fetchSearchPage, searchSuggest, getHotSearches } from '../api/client';
import { SEARCH_CATEGORIES, searchCategory } from '../api/searchCategories';
import { storage } from '../utils/storage';
import { useFocusable, setFocus, onFocusChange, getCurrentFocusId, getContentMemory, isHoverDriven, registerFocusable, unregisterFocusable } from '../hooks/useFocus';
import { useSearchViewport } from '../hooks/useSearchViewport';
import VideoCard from '../components/VideoCard';
import Icon from '../components/Icon';
import { CreatorCard, CreatorVideos } from '../components/SearchCreator';
import PageState, { FocusButton, GridSkeleton } from '../components/PageState';
import { t } from '../i18n';

// YouTube-style search: the box is a real <input> — selecting it raises the
// webOS system keyboard (typing + its built-in mic). Below the box is a
// recommendation list: autocomplete suggestions while typing, and 搜索历史 +
// 热门搜索 when idle. No custom on-screen keyboard.

// A focusable full-width recommendation row (suggestion / history / trending).
const RecItem = React.memo(function RecItem({ id, row, col = 0, icon, rank, label, onPress }) {
  const handleSelect = useCallback(() => { onPress?.(); }, [onPress]);
  const { props, isFocused } = useFocusable({ id, row, col, group: 'content', onSelect: handleSelect });
  return (
    <div {...props} role="button" className={`search-rec-item${isFocused ? ' focused' : ''}`}>
      <span className={`rec-ico${rank && rank < 4 ? ' rec-top' : ''}`}>{rank ? String(rank).padStart(2, '0') : <Icon name={icon} size={22} />}</span>
      <span className="rec-label">{label}</span><Icon name="arrow" className="rec-arrow" size={20} />
    </div>
  );
});

function FilterButton({ id, row, col, selected, className, label, onSelect, onNavigate }) {
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const handleSelect = useCallback(() => { onSelectRef.current?.(); }, []);
  const { props } = useFocusable({ id, row, col, onSelect: handleSelect, onNavigate });
  useLayoutEffect(() => onFocusChange(focused => {
    if (focused === id && !isHoverDriven()) onSelectRef.current?.();
  }), [id]);
  return <button type="button" {...props} aria-pressed={selected} className={`tv-action ${className}`}>{label}</button>;
}

// Keep the last search in this account's React state. Leaving removes the
// actual controls, images and observers, so other pages can reuse focus IDs.
export default React.memo(function SearchPage({ active, onPlayVideo, backRef }) {
  const RESULT_COLS = storage.getGridCols();
  const [creator, setCreator] = useState(null);
  const returning = useRef(false);
  const closeCreator = useCallback(() => { returning.current = true; setCreator(null); }, []);
  const [scrollRef, attachScroll] = useSearchViewport();
  const [keyword, setKeyword] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [mode, setMode] = useState('browse'); // 'browse' (recs) | 'results'
  const [suggestions, setSuggestions] = useState([]);
  const [history, setHistory] = useState(() => storage.getSearchHistory());
  const [trending, setTrending] = useState([]);
  const inputRef = useRef(null);
  const requestRef = useRef(0);
  const resultFocusRef = useRef(false);
  useEffect(() => () => { requestRef.current++; }, []);

  const keywordRef = useRef('');
  keywordRef.current = keyword;
  const lastSearchedRef = useRef('');

  const focusInput = useCallback(() => { try { inputRef.current?.focus(); } catch (e) { /* ignore */ } }, []);

  // Register the search box as a focus cell (col 0, row 0); OK raises the
  // system keyboard. Manual registration keeps the native <input> focus ring
  // without useFocusable's click-preventDefault (which blocks input focus).
  // Match useFocusable's commit phase so unmount cannot unregister the next
  // page's content-0-0 after that page has already registered it.
  useLayoutEffect(() => {
    if (!active) return;
    if (creator) {
      if (backRef) backRef.current = closeCreator;
      return () => { if (backRef) backRef.current = null; };
    }
    // NB: do NOT setFocus here — the search page also mounts on sidebar *preview*
    // (arrowing onto 搜索), and stealing focus into the box would break sidebar
    // navigation. App's selectPage → focusFirstContent moves focus in on OK.
    registerFocusable('content-0-0', { row: 0, col: 0, group: 'content', onSelect: focusInput });
    if (returning.current) {
      returning.current = false;
      setFocus(getContentMemory('search'), { restore: true });
    }
    return () => unregisterFocusable('content-0-0');
  }, [active, focusInput, creator, closeCreator, backRef]);

  // Trending searches for the idle state.
  useEffect(() => {
    if (!active || mode !== 'browse' || trending.length) return;
    let alive = true;
    getHotSearches(10).then(list => { if (alive) setTrending(list); });
    return () => { alive = false; };
  }, [active, mode, trending.length]);

  const [nextPage, setNextPage] = useState(null);
  const [moreStatus, setMoreStatus] = useState('');
  const pageLock = useRef(null);
  const [searchType, setSearchType] = useState(SEARCH_CATEGORIES[0].type);
  const category = searchCategory(searchType);
  const sortOptions = category.sorts || [];
  const activeType = useRef(searchType);
  const [orders, setOrders] = useState({});
  const order = orders[searchType] ?? sortOptions[0]?.[0] ?? '';
  const activeOrder = useRef(order);
  const currentQuery = useRef(null);
  const [composing, setComposing] = useState(false);
  const activeTypeIndex = Math.max(0, SEARCH_CATEGORIES.findIndex(({type}) => type === searchType));
  const activeOrderIndex = Math.max(0, sortOptions.findIndex(([v]) => v === order));
  const resultsStartRow = sortOptions.length ? 3 : 2;
  const filterFocus = sortOptions.length ? `content-2-${activeOrderIndex}` : `content-1-${activeTypeIndex}`;
  const toFilter = direction => direction === 'up' ? filterFocus : undefined;
  const Card = category.target === 'creator' ? CreatorCard : VideoCard;
  const selectResult = category.target === 'creator' ? setCreator : onPlayVideo;

  const doSearch = useCallback(async (term, preview = false, requestedOrder = order, requestedType = searchType) => {
    const q = (term != null ? term : keywordRef.current).trim();
    if (!q) return;
    const requestId = ++requestRef.current;
    const query = { keyword: q, type: requestedType, order: requestedOrder };
    currentQuery.current = query;
    resultFocusRef.current = false;
    pageLock.current = null;
    setNextPage(null);
    setMoreStatus('');
    lastSearchedRef.current = q;
    activeType.current = requestedType;
    activeOrder.current = requestedOrder;
    setKeyword(q);
    setLoading(true);
    setError(false); setResults([]);
    setMode('results');
    setSuggestions([]);
    if (!preview) {
      storage.addSearchHistory(q);
      setHistory(storage.getSearchHistory());
      inputRef.current?.blur();
      setFocus('content-0-0');
    }
    try {
      const page = await fetchSearchPage(query);
      if (requestId !== requestRef.current) return;
      setNextPage(page.nextPage);
      setResults(page.items);
    } catch (err) {
      if (requestId !== requestRef.current) return;
      setError(err?.code === -412 || err?.code === -352 ? 'restricted' : 'failed');
    }
    resultFocusRef.current = !preview && !!inputRef.current && getCurrentFocusId() === 'content-0-0';
    setLoading(false);
  }, [order, searchType]);

  useEffect(() => {
    if (loading || mode !== 'results' || !resultFocusRef.current) return;
    resultFocusRef.current = false;
    if (inputRef.current && getCurrentFocusId() === 'content-0-0') setFocus(results.length || error ? `content-${resultsStartRow}-0` : 'content-0-0');
  }, [loading, mode, results, error, resultsStartRow]);

  useEffect(() => {
    const q = keyword.trim();
    if (!active || composing || !q || mode !== 'browse') return;
    const timer = setTimeout(() => {
      if (inputRef.current && getCurrentFocusId() === 'content-0-0') doSearch(q, true);
    }, 900);
    return () => clearTimeout(timer);
  }, [active, keyword, composing, mode, doSearch]);

  // An observer callback queued before a filter change must not fetch a page
  // for the new filter or append old results to it.
  const query = currentQuery.current;
  const loadMore = useCallback(async () => {
    if (!scrollRef.current || !nextPage || query !== currentQuery.current || pageLock.current !== null) return;
    const generation = requestRef.current;
    pageLock.current = generation;
    setMoreStatus('正在加载更多…');
    try {
      const page = await fetchSearchPage({ ...query, page: nextPage }, results);
      if (generation !== requestRef.current) return;
      setResults(page.items);
      setNextPage(page.nextPage);
      setMoreStatus('');
    } catch {
      if (generation === requestRef.current) setMoreStatus('重试');
    } finally {
      if (pageLock.current === generation) pageLock.current = null;
    }
  }, [nextPage, query, results]);

  useEffect(() => {
    if (!active || creator || mode !== 'results' || !nextPage || moreStatus || loading) return;
    const root = scrollRef.current;
    const card = root?.querySelector('.search-results-grid > :last-child');
    if (!card) return;
    if (typeof IntersectionObserver === 'function') {
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.intersectionRatio > 0)) loadMore();
      }, { root, threshold: [0, 0.001] });
      observer.observe(card);
      return () => observer.disconnect();
    }
    let frame = 0;
    const check = () => {
      frame = 0;
      const row = card.getBoundingClientRect();
      const viewport = root.getBoundingClientRect();
      if (row.top < viewport.bottom && row.bottom > viewport.top) loadMore();
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    schedule();
    root.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [active, creator, mode, nextPage, moreStatus, loading, loadMore]);

  // Debounced autocomplete as the user types / dictates.
  const suggestTimer = useRef(null);
  useEffect(() => {
    if (!active) return;
    const q = keyword.trim();
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    if (!q || q === lastSearchedRef.current) { setSuggestions([]); return; }
    suggestTimer.current = setTimeout(() => {
      searchSuggest(q).then(s => {
        if (keywordRef.current.trim() === q) setSuggestions(s);
      });
    }, 250);
    return () => { if (suggestTimer.current) clearTimeout(suggestTimer.current); };
  }, [active, keyword]);

  const onInputChange = useCallback((e) => {
    currentQuery.current = null;
    requestRef.current++; // An older search must never replace this newer edit.
    setLoading(false); setError(false); resultFocusRef.current = false;
    setKeyword(e.target.value);
    setMode('browse'); // editing → show recommendations again
  }, []);

  const onInputKeyDown = useCallback((e) => {
    if (composing || e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      e.nativeEvent.stopImmediatePropagation?.();
      if (e.repeat || e.nativeEvent.repeat) return;
      doSearch();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.nativeEvent.stopImmediatePropagation?.();
      if (inputRef.current) { try { inputRef.current.blur(); } catch (err) { /* ignore */ } }
      const typeIdx = Math.max(0, SEARCH_CATEGORIES.findIndex(({type}) => type === activeType.current));
      setFocus(mode === 'results' ? `content-1-${typeIdx}` : 'content-1-0');
    }
  }, [doSearch, composing, mode]);

  const clearHistory = useCallback(() => {
    storage.clearSearchHistory();
    setHistory([]);
    setFocus('content-0-0');
  }, []);

  if (creator) return <CreatorVideos active={active} creator={creator} onClose={closeCreator} onPlayVideo={onPlayVideo} />;
  if (!active) return null;

  const kw = keyword.trim();
  const historyItems = history.map(h => ({ key: h, icon: 'history', label: h, onPress: () => doSearch(h) }));
  if (history.length) historyItems.push({ key: 'clear', icon: 'trash', label: t('清除历史'), onPress: clearHistory });
  const columns = kw ? [{ title: t('搜索建议'), items: suggestions.map(s => ({ key: s, icon: 'search', label: s, onPress: () => doSearch(s) })) }]
    : [{ title: t('热门搜索'), items: trending.map((h, i) => ({ key: h, rank: i + 1, label: h, onPress: () => doSearch(h) })) },
      { title: t('搜索历史'), items: historyItems }];

  return (
    <div ref={attachScroll} className="search-container" style={{ overflowY: 'auto' }}>
      <header className="page-heading"><h1>{t('搜索')}</h1></header>

      <div className="search-bar"><Icon name="search" size={30} />
        <input
          ref={inputRef}
          type="text"
          className="search-input"
          data-focus-id="content-0-0"
          value={keyword}
          placeholder={t('搜索视频、番剧、影视、直播或 UP 主')}
          aria-label={t('搜索视频、番剧、影视、直播或 UP 主')}
          onChange={onInputChange}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
          onKeyDown={onInputKeyDown}
          onFocus={() => setFocus('content-0-0')}
        />
        <FocusButton id="content-0-1" col={1} className="search-submit" onSelect={() => doSearch()}
          onNavigate={direction => direction === 'down' && mode === 'results' ? `content-1-${activeTypeIndex}` : undefined}>{t('搜索')}</FocusButton>
      </div>
      {mode === 'browse' && <p className="search-help">{t('按确认输入，支持系统键盘与语音输入')}</p>}

      {mode === 'results' && <div className="search-types" role="group" aria-label={t('搜索类型')}>
        {SEARCH_CATEGORIES.map(({type: value, label}, index) => <FilterButton
          key={value}
          id={`content-1-${index}`}
          row={1}
          col={index}
          selected={searchType === value}
          className="search-type"
          label={t(label)}
          onNavigate={direction => {
            if (direction === 'up') return 'content-0-0';
            if (direction === 'down' && sortOptions.length) return filterFocus;
          }}
          onSelect={() => {
            if (activeType.current === value) return;
            activeType.current = value;
            setSearchType(value);
            const saved = orders[value] ?? searchCategory(value).sorts?.[0]?.[0] ?? '';
            doSearch(lastSearchedRef.current, true, saved, value);
          }} />)}
      </div>}
      {mode === 'results' && sortOptions.length > 0 && <div className="search-sorts" role="group" aria-label={t('搜索排序')}>
        {sortOptions.map(([value, label], index) => <FilterButton
          key={value}
          id={`content-2-${index}`}
          row={2}
          col={index}
          selected={order === value}
          className="search-sort"
          label={t(label)}
          onNavigate={direction => (direction === 'up' ? `content-1-${activeTypeIndex}` : undefined)}
          onSelect={() => {
            if (activeOrder.current === value) return;
            activeOrder.current = value;
            setOrders(previous => ({ ...previous, [searchType]: value }));
            doSearch(lastSearchedRef.current || keywordRef.current, true, value, activeType.current);
          }} />)}
      </div>}
      {loading ? (
        <GridSkeleton cols={RESULT_COLS} />
      ) : mode === 'results' ? (
        error ? <PageState row={resultsStartRow} title={t('搜索暂时不可用')}
          description={error === 'restricted' ? t('当前搜索请求受限，请稍后重试') : t('请检查网络连接后重试')}
          action={t('重试')} onNavigate={toFilter} onAction={() => doSearch(lastSearchedRef.current)} /> : results.length > 0 ? (
          <div style={{ marginTop: 18 }}>
            <CardGrid className="search-results-grid" cols={RESULT_COLS} style={{ paddingBottom: 40 }}>
              {results.map((v, i) => {
                const gridRow = Math.floor(i / RESULT_COLS);
                const isFirstRow = gridRow === 0;
                const isLastRow = gridRow === Math.floor((results.length - 1) / RESULT_COLS);
                const needsNav = isFirstRow || (moreStatus === '重试' && isLastRow);
                return (
                  <Card
                    cols={RESULT_COLS}
                    key={v.searchKey}
                    video={v}
                    focusId={`content-${resultsStartRow + gridRow}-${i % RESULT_COLS}`}
                    row={resultsStartRow + gridRow}
                    col={i % RESULT_COLS}
                    group="content"
                    onNavigate={needsNav ? direction => {
                      if (direction === 'up' && isFirstRow) return filterFocus;
                      if (direction === 'down' && moreStatus === '重试' && isLastRow) {
                        const origin = getCurrentFocusId();
                        loadMore();
                        return origin;
                      }
                    } : undefined}
                    onSelect={selectResult}
                  />
                );
              })}
            </CardGrid>
            {moreStatus === '重试' ? <button className="tv-action" onClick={loadMore}>{t('重试')}</button> : moreStatus && <span role="status">{t(moreStatus)}</span>}
          </div>
        ) : (
          <div className="empty-state">{t(category.empty)}</div>
        )
      ) : (
        <div className="search-discovery">
          {columns.map((section, col) => <section className="search-recs" key={section.title}>
            <h2 className="search-rec-section">{section.title}</h2>
            {section.items.length ? section.items.map((it, i) => <RecItem key={it.key} id={`content-${i + 1}-${col}`}
              row={i + 1} col={col} icon={it.icon} rank={it.rank} label={it.label} onPress={it.onPress} />)
              : <p className="search-empty">{kw ? t('输入关键词，按确认搜索') : col ? t('搜过的内容会出现在这里') : t('输入关键词，发现更多内容')}</p>}
          </section>)}
        </div>
      )}
    </div>
  );
});
