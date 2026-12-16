import { useState } from 'react';
import { hintSeen, markSeen } from '../../shared/DismissibleHint.jsx';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { LAYOUT_QUALITY_HINT_KEY } from '../layoutQuality.js';
import { TIGHT_CLEARANCE_THRESHOLD } from '../layoutMetrics.js';

// A quiet, non-blocking canvas hint shown when the drawn layout has real
// overlaps, or enough crammed pairs to be worth tidying on a larger diagram.
// It never applies a layout by itself: Preview tidy opens the existing
// preview, and nothing is written until Apply. Dismissal shares the
// 'sd.hint.*' localStorage convention with DismissibleHint.
export default function LayoutQualityHint({ assessment, onPreviewTidy }) {
  const { C: d } = useTheme();
  const [dismissed, setDismissed] = useState(() => hintSeen(LAYOUT_QUALITY_HINT_KEY));
  if (!assessment?.show || dismissed) return null;

  const overlap = assessment.overlapCount;
  const cramped = assessment.crampedPairCount;
  const pairs = count => `${count} ${count === 1 ? 'pair' : 'pairs'}`;
  let message;
  if (assessment.pinnedOnly) {
    message = 'Pinned nodes overlap or sit too close. Tidy leaves pinned nodes where they are - unpin them or use Layout → Reset all.';
  } else {
    const facts = [];
    if (overlap > 0) facts.push(`${pairs(overlap)} overlap${overlap === 1 ? 's' : ''}`);
    if (cramped > 0) facts.push(`${pairs(cramped)} ${cramped === 1 ? 'sits' : 'sit'} closer than ${TIGHT_CLEARANCE_THRESHOLD} px`);
    if (facts.length === 0) {
      facts.push(`${pairs(assessment.tightPairCount)} ${assessment.tightPairCount === 1 ? 'sits' : 'sit'} closer than ${TIGHT_CLEARANCE_THRESHOLD} px`);
    }
    message = `${facts.join(' and ')}. Preview a tidy first - nothing moves until you apply it.`;
    if (assessment.pinnedProblemCount > 0) message += ' Pinned pairs will stay where they are.';
  }

  const buttonStyle = (primary) => ({
    flexShrink: 0, minHeight: 30, padding: '4px 10px',
    borderRadius: t.radius.sm, cursor: 'pointer', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold,
    border: `1px solid ${primary ? d.accent : d.border}`,
    background: primary ? d.accent : d.surfaceAlt,
    color: primary ? d.accentText : d.text,
  });

  return (
    <div
      role="note"
      aria-label="Layout quality"
      data-testid="layout-quality-hint"
      style={{
        position: 'absolute', bottom: t.space.lg, left: '50%', transform: 'translateX(-50%)', zIndex: 9,
        display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: t.space.sm,
        maxWidth: 'min(520px, calc(100% - 24px))', boxSizing: 'border-box',
        padding: `${t.space.sm} ${t.space.md}`,
        background: d.surfaceAlt, color: d.text, border: `1px solid ${d.border}`,
        borderRadius: t.radius.md, boxShadow: t.shadow.md, fontSize: t.fontSize.xs, lineHeight: 1.4,
      }}
    >
      <span style={{ flex: '1 1 220px', minWidth: 0 }}>{message}</span>
      {assessment.canPreview && onPreviewTidy && (
        <button type="button" onClick={onPreviewTidy} style={buttonStyle(true)}>Preview tidy</button>
      )}
      <button
        type="button"
        aria-label="Dismiss layout hint"
        title="Dismiss layout hint"
        onClick={() => { markSeen(LAYOUT_QUALITY_HINT_KEY); setDismissed(true); }}
        style={buttonStyle(false)}
      >Dismiss</button>
    </div>
  );
}
