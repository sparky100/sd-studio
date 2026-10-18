import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { IconEyeOff } from '../../shared/Icon.jsx';

// Shown on a node linked to elements the modeller hid one at a time (right-
// click → Hide from canvas, or the Variable Explorer's eye), so the diagram
// doesn't read as if those links weren't there. Top-centre: the four corners
// already belong to ReferenceModeBadge, the ghost badge, HiddenDepsBadge and
// PinnedBadge. Tapping shows those elements again. The hit area is larger
// than the visible pill, as HiddenDepsBadge's is, for touch.
export default function HiddenLinksBadge({ hidden, onShow }) {
  const { C: d } = useTheme();
  if (!hidden || hidden.length === 0) return null;

  const label = `Linked to ${hidden.length} hidden element${hidden.length === 1 ? '' : 's'}: ${hidden.map(h => h.name).join(', ')}`;
  function activate(e) { e.stopPropagation(); onShow?.(); }

  return (
    <div
      className="nodrag nopan"
      role="button"
      tabIndex={0}
      title={`${label} — tap to show`}
      aria-label={`${label}. Show them`}
      onClick={activate}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(e); } }}
      style={{
        position: 'absolute', top: '-20px', left: '50%', transform: 'translateX(-50%)', height: '32px', minWidth: '36px',
        display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 1,
      }}
    >
      <div
        style={{
          height: '16px', display: 'flex', alignItems: 'center', gap: '2px', padding: '0 4px',
          fontSize: '9px', lineHeight: 1, background: d.surfaceAlt, border: `1px solid ${d.textMuted}`,
          borderRadius: t.radius.full, color: d.textMuted,
        }}
      ><IconEyeOff size={9} />{hidden.length}</div>
    </div>
  );
}
