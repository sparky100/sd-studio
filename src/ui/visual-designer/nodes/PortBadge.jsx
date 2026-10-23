import { useTheme } from '../../shared/ThemeContext.jsx';

// A small tab on the side of a node that is one of its sub-model's
// declared ports (ADR-042): on the left edge for an input port, on the
// right for an output or flow port. Mid-edge, so it never meets the four
// corner badges (reference mode, ghost, hidden deps, pinned).
// Display-only, like PinnedBadge.
const PORT_TITLE = {
  in: 'Input port — carries a value into this sub-model from outside',
  out: 'Output port — can be read outside this sub-model',
  flow: 'Flow port — material crosses the sub-model boundary here',
};

export default function PortBadge({ port }) {
  const { C: d } = useTheme();
  if (!PORT_TITLE[port]) return null;
  const onLeft = port === 'in';

  return (
    <div
      title={PORT_TITLE[port]}
      aria-label={PORT_TITLE[port]}
      data-port={port}
      style={{
        position: 'absolute', top: '50%', [onLeft ? 'left' : 'right']: '-9px', transform: 'translateY(-50%)',
        width: '12px', height: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: d.surfaceAlt, border: `1px solid ${d.accent}`, borderRadius: '3px',
        color: d.accent, fontSize: '9px', lineHeight: 1, pointerEvents: 'none',
      }}
    >{port === 'flow' ? '≈' : '▸'}</div>
  );
}
