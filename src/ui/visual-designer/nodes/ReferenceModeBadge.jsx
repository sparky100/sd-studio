import { useTheme } from '../../shared/ThemeContext.jsx';
import { IconTrendingUp } from '../../shared/Icon.jsx';

function makeSparkline(points, color) {
  if (!points || points.length < 2) return null;
  const sorted = [...points].sort((a, b) => a.time - b.time);
  const ts = sorted.map(p => p.time);
  const vs = sorted.map(p => p.value);
  const tMin = Math.min(...ts), tMax = Math.max(...ts);
  let vMin = Math.min(...vs), vMax = Math.max(...vs);
  if (vMin === vMax) { vMin -= 1; vMax += 1; }
  const W = 16, H = 16, pad = 2;
  const toX = t => pad + ((t - tMin) / (tMax - tMin || 1)) * (W - 2 * pad);
  const toY = v => pad + (1 - (v - vMin) / (vMax - vMin || 1)) * (H - 2 * pad);
  const d = sorted.map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.time).toFixed(1)} ${toY(p.value).toFixed(1)}`).join(' ');
  return (
    <svg width={W} height={H} style={{ display: 'block' }}>
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} />
    </svg>
  );
}

// Small corner badge shown on a stock/flow/auxiliary/constant node when a
// reference mode targets it — same 16px circle-badge visual language as the
// ghost-variable badge (top-right) and the causal-link polarity badge on
// CausalLinkEdge.jsx. Sits top-left so it never collides with the ghost
// badge. Clicking selects the reference mode in the Inspector rather than
// opening a separate list panel — see docs/decisions/ADR-017.
// If the reference mode has sketchData or linked empirical data, renders a
// tiny sparkline instead of the generic chart icon.
export default function ReferenceModeBadge({ referenceMode, evidenceById, onSelect }) {
  const { C: d } = useTheme();
  if (!referenceMode) return null;

  const empiricalPoints = referenceMode.evidenceId && evidenceById?.[referenceMode.evidenceId]?.dataPoints;
  const points = (referenceMode.sketchData && referenceMode.sketchData.length > 0)
    ? referenceMode.sketchData
    : empiricalPoints;
  const spark = makeSparkline(points, d.accent);

  function activate(e) { e.stopPropagation(); onSelect(referenceMode.id); }

  return (
    <div
      className="nodrag nopan"
      role="button"
      tabIndex={0}
      title="Reference mode — click to view"
      aria-label="View reference mode"
      onClick={activate}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(e); } }}
      style={{
        position: 'absolute', top: '-6px', left: '-6px', width: '16px', height: '16px',
        display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1,
        background: d.surfaceAlt, border: `1px solid ${d.accent}`, borderRadius: '50%', color: d.accent,
        cursor: 'pointer', overflow: 'hidden',
      }}
    >
      {spark || <IconTrendingUp size={10} />}
    </div>
  );
}
