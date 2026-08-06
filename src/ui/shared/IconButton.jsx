import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';

// Shared icon-only button primitive (R9) — a 44px minimum hit area baked
// in by default, so new components don't have to hand-roll touch-target
// sizing the way several places in this codebase already had to (fixed
// ad hoc, one at a time, this session: ContextMenu rows, panel resize
// handles, SelectionToolbar buttons). Renders one of Icon.jsx's icons;
// `label` doubles as both the tooltip (title) and the accessible name
// (aria-label), so every caller gets a real name for free — icon-only
// buttons are otherwise a common a11y gap.
//
// `size` is the hit area; `iconSize` (via the icon element's own `size`
// prop) is independent, so a visually small icon can still sit in a full
// 44px target — same pattern ContextMenu/SelectionToolbar already used by
// hand before this existed.
export default function IconButton({
  icon, label, onClick, danger = false, size = 44, active = false, style, disabled = false, ...rest
}) {
  const { C: d } = useTheme();
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      style={{
        width: size, height: size, minWidth: size, minHeight: size, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0,
        background: active ? d.accent + '18' : 'none',
        border: 'none', borderRadius: t.radius.sm,
        color: disabled ? d.textMuted + '80' : danger ? d.danger : active ? d.accent : d.textMuted,
        cursor: disabled ? 'default' : 'pointer',
        ...style,
      }}
      {...rest}
    >
      {icon}
    </button>
  );
}
