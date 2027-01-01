// Synchronous player-local value for high-frequency input. Components can
// subscribe to just the part they display without rendering the whole page.
export function createControlValue(initial) {
  let current = initial;
  const listeners = new Set();
  return {
    getSnapshot: () => current,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    set(value) {
      const next = typeof value === 'function' ? value(current) : value;
      if (next === current) return;
      current = next;
      listeners.forEach(listener => listener());
    },
  };
}
