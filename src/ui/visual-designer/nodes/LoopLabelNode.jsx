import { useTheme } from '../../shared/ThemeContext.jsx';
import { loopNameWithCode } from '../../shared/loopCodes.js';

// 2G4 (ADR-031/UX-05): the opt-in R/B loop-label chip itself — a small
// pill at a detected loop's node-centroid (loopLabelOverlay.js), coloured
// with 2D's polarityPositive/polarityNegative pair (the same R/B colour
// LoopsPanel's own list rows already use), click selects the loop
// (VisualDesigner's onNodeClick decodes the synthetic node id and calls
// select(stableId, 'feedbackLoop'), same as clicking its LoopsPanel row).
export default function LoopLabelNode({ data }) {
  const { C: d } = useTheme();
  const color = data.type === 'R' ? d.polarityPositive : d.polarityNegative;
  return (
    <div
      title={data.name
        ? `${loopNameWithCode(data.name, data.label)} (${data.type === 'R' ? 'reinforcing' : 'balancing'} loop)`
        : `${data.type === 'R' ? 'Reinforcing' : 'Balancing'} loop ${data.label}`}
      style={{
        width: '28px', height: '28px', borderRadius: '50%',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: color + '22', border: `1.5px solid ${color}`,
        color, fontSize: '10px', fontWeight: 700, lineHeight: 1,
        cursor: 'pointer', boxSizing: 'border-box',
      }}
    >
      {data.label}
    </div>
  );
}
