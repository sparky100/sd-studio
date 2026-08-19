// ui/shared/headerIcons.jsx — inline SVG icons matching DES Studio's icon
// language (src/ui/AppNavBar.jsx). Shared between TopBarActions.jsx's
// desktop icon-button row and HeaderAccountMenu.jsx's Support tier rows so
// both stay visually identical even though they render at different sizes
// (13px desktop buttons vs. the header-account-menu spec's 18px
// `--menu-support-icon-size` inside the dropdown).
import React from 'react';

function svgProps(size) {
  return {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
  };
}

export function FeedbackIcon({ size = 13 }) {
  return React.createElement('svg', svgProps(size),
    React.createElement('path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }),
  );
}

export function InfoIcon({ size = 13 }) {
  return React.createElement('svg', svgProps(size),
    React.createElement('circle', { cx: 12, cy: 12, r: 10 }),
    React.createElement('line', { x1: 12, y1: 16, x2: 12, y2: 12 }),
    React.createElement('line', { x1: 12, y1: 8, x2: 12.01, y2: 8 }),
  );
}

// Only used inside HeaderAccountMenu today — the desktop icon-button row
// keeps its existing plain "?" glyph button to minimize churn there.
export function HelpIcon({ size = 13 }) {
  return React.createElement('svg', svgProps(size),
    React.createElement('circle', { cx: 12, cy: 12, r: 10 }),
    React.createElement('path', { d: 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 2-3 4' }),
    React.createElement('line', { x1: 12, y1: 17, x2: 12.01, y2: 17 }),
  );
}

export function GearIcon({ size = 13 }) {
  return React.createElement('svg', svgProps(size),
    React.createElement('path', { d: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z' }),
    React.createElement('circle', { cx: 12, cy: 12, r: 3 }),
  );
}
