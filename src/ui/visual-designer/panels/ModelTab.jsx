import { useMemo, useRef, useState, useEffect } from 'react';
import { validateModel } from '../../../engine/validator.js';
import { classifyModelLevers } from '../../../engine/leveragePoints.js';
import ModelHealthPanel, { summariseHealth } from './ModelHealthPanel.jsx';
import EvidenceCoveragePanel, { hasCoverageItems, unbackedCount } from './EvidenceCoveragePanel.jsx';
import LeveragePointsPanel, { hasLeverageData } from './LeveragePointsPanel.jsx';
import CollapsibleSection from './CollapsibleSection.jsx';
import LinksSection from './LinksSection.jsx';
import LoopsSection from './LoopsSection.jsx';
import PatternsSection from './PatternsSection.jsx';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// The Model tab's body — RightPanel.jsx's "model-level diagnostics" side of
// the unified right panel. Health, Coverage, Leverage points always show,
// as stacked collapsible sections; Links, Loops and Patterns are inserted
// ABOVE Health, but only while `showCausalLinks` is on (Step 4,
// design-panel-consolidation sprint) — gated by the overlay itself, not by
// canvas view, so the panel's data stays in lockstep with whether the
// arrows they describe are even visible on canvas (see CLAUDE.md's Active
// Sprint Notes: "gated by view" was corrected to "gated by the overlay").
// Each is just a thin wrapper around content that used to be its own
// floating overlay — no pill, no independent open state of its own kind —
// the containing RightPanel is the single scroll container for all six.
// `focusHealth` (Step 5) is a one-shot signal (a changing counter, not a
// boolean — see ModelDetail.jsx's own comment on why) from the model-
// health banner's "review in Model panel" link: forces Health open and
// scrolls it into view. Every other section here keeps its plain
// uncontrolled CollapsibleSection default.
export default function ModelTab({
  model, onSelect, onNavigateToRun,
  showCausalLinks, allLoops = [], causalLinks = [], archetypeHints = [], variables = [],
  onHoverLoop, onSelectLoop, selectedLoopId, onHoverPattern, nameOf, onDeleteLink,
  focusHealth,
}) {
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

  // Health is the one section that needs to be forced open + scrolled to
  // on demand (the model-health banner's "review in Model panel" link,
  // Step 5) — lifted out of CollapsibleSection's own uncontrolled default
  // for just this section; every other section here stays uncontrolled.
  const [healthOpen, setHealthOpen] = useState(true);
  const healthRef = useRef(null);
  useEffect(() => {
    if (!focusHealth) return;
    setHealthOpen(true);
    healthRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focusHealth]);

  const hasCoverage = hasCoverageItems(model);
  const unbacked = hasCoverage ? unbackedCount(model) : 0;

  const leverageResult = useMemo(() => classifyModelLevers(model), [model]);
  const hasLeverage = hasLeverageData(model);
  const goalCount = leverageResult.tiers.goals.count;

  const emptyStyle = { fontSize: t.fontSize.sm, color: d.textMuted, padding: `${t.space.xs} 0` };

  return (
    <div>
      {showCausalLinks && causalLinks.length > 0 && (
        <CollapsibleSection title="Links" badge={{ text: String(causalLinks.length), tone: 'muted' }}>
          <LinksSection causalLinks={causalLinks} variables={variables} onSelect={onSelect} onDeleteLink={onDeleteLink} />
        </CollapsibleSection>
      )}
      {showCausalLinks && allLoops.length > 0 && (
        <CollapsibleSection title="Loops" badge={{ text: String(allLoops.length), tone: 'muted' }}>
          <LoopsSection allLoops={allLoops} model={model} nameOf={nameOf} onHoverLoop={onHoverLoop} onSelectLoop={onSelectLoop} selectedLoopId={selectedLoopId} />
        </CollapsibleSection>
      )}
      {showCausalLinks && archetypeHints.length > 0 && (
        <div style={{ borderBottom: `1px solid ${d.border}`, padding: `${t.space.sm} ${t.space.md} ${t.space.md}` }}>
          <PatternsSection archetypeHints={archetypeHints} onHoverPattern={onHoverPattern} />
        </div>
      )}
      <CollapsibleSection
        title="Health" sectionRef={healthRef}
        open={healthOpen} onOpenChange={setHealthOpen}
        badge={{ text: String(warningCount), tone: errors.length > 0 ? 'danger' : warningCount > 0 ? 'warning' : 'muted' }}
      >
        <ModelHealthPanel validation={validation} />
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
              model={model} onNavigateToRun={onNavigateToRun}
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
