import React, { forwardRef } from 'react';

// Lists own navigation and scrolling. All video grids share track sizing,
// spacing and the same column markers for the webOS 4 flex fallback.
export default forwardRef(function CardGrid({ cols, className = '', style, children }, ref) {
  return <div ref={ref} className={`video-grid cols-${cols}${className ? ' ' + className : ''}`}
    style={{ ...style, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
    {children}
  </div>;
});
