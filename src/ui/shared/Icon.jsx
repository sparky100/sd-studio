// ui/shared/Icon.jsx — small inline-SVG icon set, replacing raw color emoji
// (🗑 🔗 📈 ✨ 📋 🔒 🔓 💾 🎯 ⬇ 📝 🔍) used as action/status glyphs across the
// app. Color emoji are drawn by the OS, not the app: the same glyph renders
// differently across iOS/Android/Windows/Linux, and it can't be recolored to
// track the app's dark/light/high-contrast themes the way `currentColor` can.
// Hand-authored, lucide-style (24x24 viewBox, 2px stroke, round caps/joins)
// rather than a new dependency — small enough to keep in one file, and it
// keeps every icon visually consistent by construction.
//
// Usage: <IconTrash size={16} /> — inherits `color` from CSS like any glyph,
// so existing `color: d.danger` etc. on the surrounding button/span still
// works unchanged.

function base(children, { size = 16, strokeWidth = 2, style, ...rest }) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round"
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, ...style }}
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export function IconTrash(props) {
  return base(<>
    <path d="M3 6h18" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
    <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    <line x1="10" y1="11" x2="10" y2="17" />
    <line x1="14" y1="11" x2="14" y2="17" />
  </>, props);
}

export function IconLink(props) {
  return base(<>
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
  </>, props);
}

export function IconSearch(props) {
  return base(<>
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </>, props);
}

export function IconSparkles(props) {
  return base(<>
    <path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.13-1.58a.5.5 0 0 1 0-.96l6.13-1.59A2 2 0 0 0 9.94 8.5l1.58-6.13a.5.5 0 0 1 .96 0l1.59 6.13a2 2 0 0 0 1.44 1.44l6.13 1.58a.5.5 0 0 1 0 .96l-6.13 1.59a2 2 0 0 0-1.44 1.44l-1.59 6.13a.5.5 0 0 1-.96 0z" />
    <path d="M20 3v4" />
    <path d="M22 5h-4" />
    <path d="M4 17v2" />
    <path d="M5 18H3" />
  </>, props);
}

export function IconClipboard(props) {
  return base(<>
    <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
  </>, props);
}

export function IconLock(props) {
  return base(<>
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </>, props);
}

export function IconUnlock(props) {
  return base(<>
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 9.9-1" />
  </>, props);
}

export function IconSave(props) {
  return base(<>
    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z" />
    <path d="M17 21v-8H7v8" />
    <path d="M7 3v5h8" />
  </>, props);
}

export function IconTarget(props) {
  return base(<>
    <circle cx="12" cy="12" r="10" />
    <circle cx="12" cy="12" r="6" />
    <circle cx="12" cy="12" r="2" />
  </>, props);
}

export function IconDownload(props) {
  return base(<>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </>, props);
}

// Used both for the "line chart" node-kind icon (table functions) and, at a
// larger size, its Inspector illustration/empty-state.
export function IconTrendingUp(props) {
  return base(<>
    <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
    <polyline points="16 7 22 7 22 13" />
  </>, props);
}

export function IconPencil(props) {
  return base(<>
    <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
    <path d="m15 5 4 4" />
  </>, props);
}

export function IconFile(props) {
  return base(<>
    <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
    <path d="M14 2v4a2 2 0 0 0 2 2h4" />
  </>, props);
}

export function IconAlertTriangle(props) {
  return base(<>
    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
    <path d="M12 9v4" />
    <path d="M12 17h.01" />
  </>, props);
}

export function IconX(props) {
  return base(<path d="m6 6 12 12M6 18 18 6" />, props);
}

export function IconCircleX(props) {
  return base(<>
    <circle cx="12" cy="12" r="10" />
    <path d="m15 9-6 6" />
    <path d="m9 9 6 6" />
  </>, props);
}

export function IconCheck(props) {
  return base(<path d="M20 6 9 17l-5-5" />, props);
}

export function IconTag(props) {
  return base(<>
    <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" />
    <circle cx="7.5" cy="7.5" r="0.5" fill="currentColor" />
  </>, props);
}

export function IconMoreHorizontal(props) {
  return base(<>
    <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    <circle cx="19" cy="12" r="1.5" fill="currentColor" />
    <circle cx="5" cy="12" r="1.5" fill="currentColor" />
  </>, props);
}

export function IconGhost(props) {
  return base(<>
    <path d="M9 10h.01" />
    <path d="M15 10h.01" />
    <path d="M12 2a8 8 0 0 0-8 8v12l3-3 2.5 2.5L12 19l2.5 2.5L17 19l3 3V10a8 8 0 0 0-8-8z" />
  </>, props);
}

export function IconStickyNote(props) {
  return base(<>
    <path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5z" />
    <path d="M15 3v6h6" />
  </>, props);
}

// Used for VariableExplorer's collapsed "expand panel" button — deliberately
// not a "+" (that glyph is already claimed by NodePalette's "Add a variable"
// button right next to it; a chevrons icon reads as "open/expand" instead of
// "add").
export function IconChevronsRight(props) {
  return base(<>
    <path d="m6 17 5-5-5-5" />
    <path d="m13 17 5-5-5-5" />
  </>, props);
}

// Mirror of IconChevronsRight — used for "Collapse" panel-header buttons
// (the panel closes back the way it opened from), so it reads as the
// opposite action to the "expand panel" chevrons above rather than reusing
// the destructive-leaning ✕ (UX-07).
export function IconChevronsLeft(props) {
  return base(<>
    <path d="m18 17-5-5 5-5" />
    <path d="m11 17-5-5 5-5" />
  </>, props);
}

export function IconUndo(props) {
  return base(<>
    <polyline points="9 14 4 9 9 4" />
    <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
  </>, props);
}

export function IconRedo(props) {
  return base(<>
    <polyline points="15 14 20 9 15 4" />
    <path d="M4 20v-7a4 4 0 0 1 4-4h12" />
  </>, props);
}

export function IconMenu(props) {
  return base(<>
    <line x1="4" y1="6" x2="20" y2="6" />
    <line x1="4" y1="12" x2="20" y2="12" />
    <line x1="4" y1="18" x2="20" y2="18" />
  </>, props);
}

export function IconGear(props) {
  return base(<>
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    <circle cx="12" cy="12" r="3" />
  </>, props);
}

export function IconHelp(props) {
  return base(<>
    <circle cx="12" cy="12" r="10" />
    <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 2-3 4" />
    <line x1="12" y1="17" x2="12.01" y2="17" />
  </>, props);
}

export function IconInfo(props) {
  return base(<>
    <circle cx="12" cy="12" r="10" />
    <line x1="12" y1="16" x2="12" y2="12" />
    <line x1="12" y1="8" x2="12.01" y2="8" />
  </>, props);
}

export function IconFeedback(props) {
  return base(<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />, props);
}

export function IconDuplicate(props) {
  return base(<>
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </>, props);
}

export function IconCloud(props) {
  return base(<path d="M17.5 19H9a7 7 0 1 1 6.71-9h.79a4.5 4.5 0 1 1 0 9Z" />, props);
}

export function IconPin(props) {
  return base(<>
    <path d="M12 17v5" />
    <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
  </>, props);
}

export function IconEye(props) {
  return base(<>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </>, props);
}

export function IconEyeOff(props) {
  return base(<>
    <path d="M9.9 4.24A9.1 9.1 0 0 1 12 4c6.5 0 10 8 10 8a17.6 17.6 0 0 1-2.16 3.19" />
    <path d="M6.61 6.61A17.4 17.4 0 0 0 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.39-1.61" />
    <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
    <line x1="2" y1="2" x2="22" y2="22" />
  </>, props);
}

export function IconChevronDown(props) {
  return base(<polyline points="6 9 12 15 18 9" />, props);
}

export function IconChevronRight(props) {
  return base(<polyline points="9 18 15 12 9 6" />, props);
}

export function IconPlay(props) {
  return base(<polygon points="6 3 20 12 6 21 6 3" />, props);
}

export function IconPause(props) {
  return base(<>
    <rect x="6" y="4" width="4" height="16" rx="1" />
    <rect x="14" y="4" width="4" height="16" rx="1" />
  </>, props);
}

// "Skip to start" — a single triangle against a bar, distinct from
// IconSkipBack's double-triangle "rewind".
export function IconSkipStart(props) {
  return base(<>
    <polygon points="19 20 9 12 19 4 19 20" />
    <line x1="5" y1="19" x2="5" y2="5" />
  </>, props);
}

export function IconSkipBack(props) {
  return base(<>
    <polygon points="11 19 2 12 11 5 11 19" />
    <polygon points="22 19 13 12 22 5 22 19" />
  </>, props);
}

export function IconSkipForward(props) {
  return base(<>
    <polygon points="13 19 22 12 13 5 13 19" />
    <polygon points="2 19 11 12 2 5 2 19" />
  </>, props);
}

// Node-kind mnemonics — small SVG glyphs replacing the ▭ ▶ ◯ ⊙ typographic
// stand-ins in NodePalette/GuidedAddFlow/VariableExplorer. Colour comes from
// `color` on the wrapping element (the existing sdStock/sdFlow/sdAuxiliary/
// sdConstant tokens), same as every other icon here.
export function IconKindStock(props) {
  return base(<rect x="4" y="7" width="16" height="10" rx="1" />, props);
}

// Bow-tie valve-on-pipe glyph — the classic SD flow/rate symbol.
export function IconKindFlow(props) {
  return base(<>
    <line x1="1" y1="12" x2="23" y2="12" />
    <path d="M7 6 12 12 7 18Z" />
    <path d="M17 6 12 12 17 18Z" />
  </>, props);
}

export function IconKindAux(props) {
  return base(<circle cx="12" cy="12" r="9" />, props);
}

export function IconKindConstant(props) {
  return base(<>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="2.5" fill="currentColor" />
  </>, props);
}

export function IconPrinter(props) {
  return base(<>
    <polyline points="6 9 6 2 18 2 18 9" />
    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
    <rect x="6" y="14" width="12" height="8" />
  </>, props);
}

// A list with a highlighted row: "find this in the Explorer list".
export function IconListLocate(props) {
  return base(<>
    <line x1="9" y1="6" x2="20" y2="6" />
    <line x1="9" y1="12" x2="20" y2="12" />
    <line x1="9" y1="18" x2="20" y2="18" />
    <circle cx="4.5" cy="12" r="1.5" fill="currentColor" />
    <line x1="4" y1="6" x2="5" y2="6" />
    <line x1="4" y1="18" x2="5" y2="18" />
  </>, props);
}
