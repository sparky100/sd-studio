import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';

// The two small "header" recipes the inspectors share, so a label or a
// sub-heading cannot drift apart between surfaces (InspectorPanel's Field,
// SectorSelector, ExplainPanel's SubSection and its sub-model body).
//
// The one rule that keeps them distinct: HEADINGS are bright (d.text) and
// bold; LABELS are muted (d.textMuted) and semibold. Size and case are the
// same for both (11px, UPPERCASE, the shared letterspacing) — colour and
// weight carry the difference, so a heading never has to out-size a label
// to read as a heading, and the type ladder stays monotonic.

// A field label — names a single input or select. Muted + semibold, so it
// reads as a caption under the bright bold headings, never competing with
// them. Renders a <label> by default; pass `as` to change the element.
export function Caption({ children, as: Tag = 'label', style, ...rest }) {
  const { C: d } = useTheme();
  return (
    <Tag
      style={{
        display: 'block',
        fontSize: t.fontSize.xs,
        fontWeight: t.fontWeight.semibold,
        color: d.textMuted,
        textTransform: 'uppercase',
        letterSpacing: t.letterSpacing.label,
        marginBottom: t.space.xs,
        ...style,
      }}
      {...rest}
    >{children}</Tag>
  );
}

// A small bright heading inside a section ("HOW IT IS CALCULATED"). Bright +
// semibold is the split from Caption: it must read as a heading (bright) but
// stay subordinate to the 12px bold section header above it.
// `tone="warning"` keeps the validator subsection's existing colour.
// Renders a <span> (inline, for a fold header) by default; pass `as="div"`
// for the block form above a list.
export function SubHeading({ children, tone = 'text', as: Tag = 'span', style, ...rest }) {
  const { C: d } = useTheme();
  const color = tone === 'warning' ? d.warning : d.text;
  return (
    <Tag
      style={{
        fontSize: t.fontSize.xs,
        fontWeight: t.fontWeight.semibold,
        color,
        textTransform: 'uppercase',
        letterSpacing: t.letterSpacing.label,
        ...style,
      }}
      {...rest}
    >{children}</Tag>
  );
}
