import CollapsibleSection from './CollapsibleSection.jsx';
import FormulaReader, { useFormulaOutline } from '../../shared/FormulaReader.jsx';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// "How this formula is built" — the Inspector's wrapper around the reading
// view (src/ui/shared/FormulaReader.jsx).
//
// Open by default when the formula is over budget, closed below it: someone
// who selected a 27-variable formula has already said they need help with it,
// and someone who selected `price * 2` has not. The size is computed once
// here and handed to the reader, so opening the section does not parse the
// formula a second time.
//
// `overrides` is the count of per-element equations (exceptEquations). The
// outline reads the apply-to-all formula; per-element overrides are named
// rather than shown, because silently explaining one element's formula as if
// it were every element's is exactly the confident-and-wrong failure this
// panel exists to avoid.
export default function FormulaStructureSection({ model, equationText, overrides = 0, onSelect, label }) {
  const { C: d } = useTheme();
  const content = useFormulaOutline(model, equationText);

  if (!equationText || !String(equationText).trim()) return null;
  // A single name or a number is already as readable as it gets: the
  // section would add a header, a size line and one leaf. Show it only for
  // an actual expression.
  if (content.ok && content.size.operators === 0 && content.size.functions === 0) return null;

  const over = content.ok && content.budget.over;
  const reading = label || 'How this formula is built';

  return (
    <CollapsibleSection
      title={reading}
      defaultOpen={over}
      badge={over ? { text: 'long', tone: 'warning' } : null}
    >
      <FormulaReader model={model} equationText={equationText} content={content} onSelect={onSelect} />
      {overrides > 0 && (
        <div style={{ marginTop: t.space.xs, fontSize: t.fontSize.xs, color: d.textMuted, fontStyle: 'italic' }}>
          {`${overrides} element${overrides === 1 ? '' : 's'} of this variable use a different formula. The outline above shows the one that applies to the rest.`}
        </div>
      )}
    </CollapsibleSection>
  );
}
