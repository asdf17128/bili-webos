import { useCallback, useRef } from 'react';
import { getContentMemory, setContentMemory } from './useFocus';

// Search and creator uploads share one navigation context. Remember each
// surface separately while its DOM is gone, without focusing sidebar previews.
export function useSearchViewport() {
  const root = useRef(null);
  const saved = useRef(null);
  const attach = useCallback(node => {
    const previous = root.current;
    root.current = node;
    if (!node) {
      const id = getContentMemory('search');
      const grid = previous.querySelector('.search-results-grid');
      const card = grid?.querySelector(`[data-focus-id="${id}"]`);
      saved.current = {
        id, scroll: previous.scrollTop,
        index: card ? Array.prototype.indexOf.call(grid.children, card) : -1,
        top: card?.offsetTop,
      };
      return;
    }

    // Settings can change grid density while away. Follow the same result,
    // even if its row, column and vertical position are now different.
    const position = saved.current;
    const card = position?.index >= 0 && node.querySelector('.search-results-grid')?.children[position.index];
    setContentMemory('search', card?.dataset?.focusId || position?.id);
    if (!position) return;
    node.style.scrollBehavior = 'auto';
    node.scrollTop = position.scroll + (card ? card.offsetTop - position.top : 0);
    node.style.scrollBehavior = '';
  }, []);
  return [root, attach];
}
