import { useMemo } from 'react';
import { validateModel } from '../../../engine/validator.js';
import { classifyModelLevers } from '../../../engine/leveragePoints.js';
import ModelHealthPanel, { summariseHealth } from './ModelHealthPanel.jsx';
import EvidenceCoveragePanel, { hasCoverageItems, unbackedCount } from './EvidenceCoveragePanel.jsx';
import LeveragePointsPanel, { hasLeverageData } from './LeveragePointsPanel.jsx';
import CollapsibleSection from './CollapsibleSection.jsx';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// The Model tab's body — RightPanel.jsx's "model-level diagnostics" side of
// the unified right panel. Three stacked collapsible sections (Health,
// Coverage, Leverage points), each just a thin wrapper around a panel that
// used to be its own floating overlay (ModelHealthPanel/
// EvidenceCoveragePanel/LeveragePointsPanel, all previously bundled behind
// one shared "Analysis" pill — see AnalysisPanel's retirement). No pill,
// no independent open state of its own kind — the containing RightPanel is
// the single scroll container for all three.
//
// Links/Loops/Patterns (LoopsPanel.jsx's content) get added above Health
// here in a later step, conditional on the causal-links overlay being on —
// deliberately not attempted yet (see CLAUDE.md's Active Sprint Notes for
// why "gated by view" was corrected to "gated by the overlay").
export default function ModelTab({ model, onSelect, onNavigateToRun }) {
  const { C: d } = useTheme();

  // Same validateModel(model) call ModelHealthPanel's old AnalysisPanel
  // wrapper made — memoised per model identity (CR-32) so canvas
  // drags/re-renders don't re-validate an unchanged model. This is a
  // SEPARATE useMemo from ModelDetail.jsx's own validationResult (which
  // feeds the warnings banner) — both call the same deterministic
  // function over the same model, so they can never disagree, but they
  // aren't literally the same computation instance. See CLAUDE.md if this
  // ever needs to become a single shared source.
  const validation = useMemo(() => validateModel(model), [model]);
  const { errors, warningCount } = summariseHealth(validation);

  const hasCoverage = hasCoverageItems(model);
  const unbacked = hasCoverage ? unbackedCount(model) : 0;

  const leverageResult = useMemo(() => classifyModelLevers(model), [model]);
  const hasLeverage = hasLeverageData(model);
  const goalCount = leverageResult.tiers.goals.count;

  const emptyStyle = { fontSize: t.fontSize.sm, color: d.textMuted, padding: `${t.space.xs} 0` };

  return (
    <div>
      <CollapsibleSection
        title="Health"
        badge={{ text: String(warningCount), tone: errors.length > 0 ? 'danger' : warningCount > 0 ? 'warning' : 'muted' }}
      >
        <ModelHealthPanel validation={validation} embedded />
      </CollapsibleSection>

      <CollapsibleSection
        title="Coverage"
        badge={{ text: String(unbacked), tone: unbacked > 0 ? 'danger' : 'muted' }}
      >
        {hasCoverage
          ? <EvidenceCoveragePanel model={model} onSelect={onSelect} />
          : <div style={emptyStyle}>Nothing to back yet — add stocks, flows, or causal links first.</div>}
      </CollapsibleSection>

      {/* Not wrapped in CollapsibleSection like the two sections above —
          LeveragePointsPanel already draws its own title, description, and
          collapse toggle (a deliberate difference from ModelHealthPanel/
          EvidenceCoveragePanel, which have never had a title of their own
          and always got one from whatever embedded them). Wrapping it in a
          second, generic section header would put two "Leverage points"
          titles and two collapse chevrons stacked on top of each other.
          The `badge` prop lets it fold the same count pill INTO its own
          header instead. Just the bottom-border padding for rhythm, to
          match the visual spacing CollapsibleSection gives its siblings. */}
      <div style={{ borderBottom: `1px solid ${d.border}`, padding: `${t.space.sm} ${t.space.md} ${t.space.md}` }}>
        {hasLeverage
          ? (
            <LeveragePointsPanel
              model={model} embedded onNavigateToRun={onNavigateToRun}
              badge={{ text: goalCount === 0 ? 'no goals' : `${goalCount} goal${goalCount === 1 ? '' : 's'}`, tone: goalCount === 0 ? 'warning' : 'muted' }}
            />
          )
          : (
            <>
              <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, color: d.text, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Leverage points</div>
              <div style={emptyStyle}>Add stocks, flows, or causal links to see leverage-point analysis.</div>
            </>
          )}
      </div>
    </div>
  );
}
