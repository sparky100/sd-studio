import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';

// The loop's code (R2, B4) as a small tag after its name, in the loop's
// colour, matching the chip on the diagram. Its text is preceded by a
// visually hidden " · " so copied or read-out text says "Name · B4".
export default function LoopCodeTag({ code, type, style }) {
  const { C: d } = useTheme();
  if (!code) return null;
  const kind = type || String(code)[0];
  const color = kind === 'R' ? d.polarityPositive : kind === 'B' ? d.polarityNegative : d.textMuted;
  return <span data-testid="loop-code" style={{
    display: 'inline-block', marginLeft: 6, padding: '0 5px', borderRadius: t.radius.sm,
    border: `1px solid ${color}`, color, background: color + '18',
    fontSize: '10px', fontWeight: t.fontWeight.bold, lineHeight: '15px', verticalAlign: 'baseline', whiteSpace: 'nowrap',
    ...style,
  }}><span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>{' · '}</span>{code}</span>;
}
