import { useMemo, useRef, useState, useEffect } from 'react';
import { validateModel } from '../../../engine/validator.js';
import ModelHealthPanel, { summariseHealth } from './ModelHealthPanel.jsx';
import EvidenceCoveragePanel, { hasCoverageItems, unbackedCount } from './EvidenceCoveragePanel.jsx';
import ReadabilitySection from './ReadabilitySection.jsx';
import { readabilityFindings } from '../../../engine/formulaShape.js';
import CollapsibleSection from './CollapsibleSection.jsx';
import LinksSection from './LinksSection.jsx';
import LoopsSection from './LoopsSection.jsx';
import { ExplainSubModelSection } from './ExplainPanel.jsx';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { legacyGhosts } from '../ghosts.js';

// The Model tab's body — RightPanel.jsx's "model-level diagnostics" side of
// the unified right panel. Health and Coverage always show, as stacked
// collapsible sections; Links and Loops are inserted ABOVE Health, but only
// while `showCausalLinks` is on (Step 4, design-panel-consolidation sprint)
// — gated by the overlay itself, not by canvas view, so the panel's data
// stays in lockstep with whether the arrows they describe are even visible
// on canvas (see CLAUDE.md's Active Sprint Notes: "gated by view" was
// corrected to "gated by the overlay"). Each is just a thin wrapper around
// content that used to be its own floating overlay — no pill, no
// independent open state of its own kind — the containing RightPanel is the
// single scroll container for all of them.
// The former "Patterns" (archetype hints) and "Leverage points" sections are
// gone: both restated loops/coverage/health under borrowed names and read as
// noise (ADR-018's October 2026 amendment). Their panel components were deleted
// with them. The engines remain — leveragePoints.js still feeds the AI's
// grounding, and archetypes.js waits on a one-line caption in the loop
// inspector. Read that amendment before remounting anything here.
// `focusHealth` (Step 5) is a one-shot signal (a changing counter, not a
// boolean — see ModelDetail.jsx's own comment on why) from the model-
// health banner's "review in Model panel" link: forces Health open and
// scrolls it into view. Every other section here keeps its plain
// uncontrolled CollapsibleSection default.
export default function ModelTab({
  model, onSelect,
  showCausalLinks, allLoops = [], causalLinks = [], variables = [],
  onHoverLoop, onSelectLoop, selectedLoopId, nameOf, onDeleteLink,
  focusHealth,
  onAskAboutModel,
  validation,
  fixedConflicts = [],
  subModelConflicts = [],
}) {
  const { C: d } = useTheme();

  // ModelDetail.jsx already validates the model (its own validationResult,
  // also used by the warnings banner), and VisualDesigner forwards it here.
  // Reusing it avoids a second full validateModel pass — the 50-300ms cost
  // that made opening Design slow on large models. The useMemo fallback
  // keeps ModelTab usable on its own (a caller that omits the prop), and
  // is skipped whenever the prop is supplied.
  const resolvedValidation = useMemo(
    () => validation || validateModel(model),
    [validation, model],
  );
  const { errors, warningCount } = summariseHealth(resolvedValidation);
  const healthWarningCount = warningCount + legacyGhosts(model).length + fixedConflicts.length + subModelConflicts.length;

  // Health is the one section that needs to be forced open + scrolled to
  // on demand (the model-health banner's "review in Model panel" link,
  // Step 5) — lifted out of CollapsibleSection's own uncontrolled default
  // for just this section; every other section here stays uncontrolled.
  const [healthOpen, setHealthOpen] = useState(true);
  const healthRef = useRef(null);
  useEffect(() => {
    if (!focusHealth) return;
    setHealthOpen(true);
    healthRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [focusHealth]);

  const hasCoverage = hasCoverageItems(model);
  const unbacked = hasCoverage ? unbackedCount(model) : 0;
  // Computed once here and handed to the section: a selection re-render must
  // not re-parse every formula in the model.
  const readability = useMemo(() => readabilityFindings(model), [model]);
  const subModels = model.subModels || [];

  const emptyStyle = { fontSize: t.fontSize.sm, color: d.textMuted, padding: `${t.space.xs} 0` };

  return (
    <div>
      {showCausalLinks && causalLinks.length > 0 && (
        <CollapsibleSection title="Links" defaultOpen={false} badge={{ text: String(causalLinks.length), tone: 'muted' }}>
          <LinksSection model={model} causalLinks={causalLinks} variables={variables} onSelect={onSelect} onDeleteLink={onDeleteLink} />
        </CollapsibleSection>
      )}
      {showCausalLinks && allLoops.length > 0 && (
        <CollapsibleSection title="Loops" defaultOpen={false} badge={{ text: String(allLoops.length), tone: 'muted' }}>
          <LoopsSection allLoops={allLoops} model={model} nameOf={nameOf} onHoverLoop={onHoverLoop} onSelectLoop={onSelectLoop} selectedLoopId={selectedLoopId} />
        </CollapsibleSection>
      )}
      <CollapsibleSection
        title="Health" sectionRef={healthRef}
        open={healthOpen} onOpenChange={setHealthOpen}
        badge={{ text: String(healthWarningCount), tone: errors.length > 0 ? 'danger' : healthWarningCount > 0 ? 'warning' : 'muted' }}
      >
        <ModelHealthPanel validation={resolvedValidation} model={model} fixedConflicts={fixedConflicts} subModelConflicts={subModelConflicts} />
      </CollapsibleSection>

      <CollapsibleSection
        title="Coverage"
        defaultOpen={false}
        badge={{ text: String(unbacked), tone: unbacked > 0 ? 'danger' : 'muted' }}
      >
        {hasCoverage
          ? <EvidenceCoveragePanel model={model} onSelect={onSelect} />
          : <div style={emptyStyle}>Nothing to back yet — add stocks, flows, or causal links first.</div>}
      </CollapsibleSection>

      <CollapsibleSection
        title="Readability"
        defaultOpen={false}
        badge={{
          text: String(readability.findings.length),
          tone: readability.findings.length > 0 ? 'warning' : 'muted',
        }}
      >
        <ReadabilitySection report={readability} onSelect={onSelect} />
      </CollapsibleSection>

      {/* Sub-models: the other half of "how does this work?". A sub-model
          has no single node on the canvas to select, so its explanation
          lives here — the boundary (what it takes in, what it feeds out),
          the stocks it holds and what moves them, and the loops it sits
          in. */}
      {subModels.length > 0 && (
        <CollapsibleSection title="Sub-models" defaultOpen={false} badge={{ text: String(subModels.length), tone: 'muted' }}>
          <div style={emptyStyle}>
            {`${subModels.length} sub-model${subModels.length === 1 ? '' : 's'}. Open one to see its boundary and what it holds.`}
          </div>
          {subModels.map(sm => (
            <ExplainSubModelSection key={sm.id} model={model} subModelId={sm.id} onSelect={onSelect} onAskAbout={onAskAboutModel} validation={resolvedValidation} />
          ))}
        </CollapsibleSection>
      )}
    </div>
  );
}
