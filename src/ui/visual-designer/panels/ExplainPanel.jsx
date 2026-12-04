import { useMemo, useState } from 'react';
import { explainVariable, explainSubModel } from '../../../engine/modelExplanation.js';
import CollapsibleSection from './CollapsibleSection.jsx';
import t from '../../shared/tokens.js';
import { SubHeading } from '../../shared/Heading.jsx';
import { useTheme } from '../../shared/ThemeContext.jsx';

// A token whose identity changes only when the model's STRUCTURE changes —
// its variables, links, goals and evidence — and not when the canvas
// moves.
//
// This matters because the Inspector re-renders on every frame of a
// canvas drag, and the explanation runs the loop detection over the
// causal-link graph. Measured on a 300-variable model, that is 33 ms per
// frame — enough to make dragging feel sticky. A drag replaces
// `model.graph` but keeps the same variable arrays, so keying on those
// array identities keeps the explanation stable while the user drags.
//
// (The codebase's contract is that a model is replaced, never mutated —
// see the AGENTS.md note on WeakMap caching in evidenceCoverageCache — so
// array identity is a sound proxy for "the structure changed".)
export function useModelContentToken(model) {
  return useMemo(() => ({}), [
    model.stocks, model.flows, model.auxiliaries, model.constants,
    model.tableFunctions, model.subModels, model.causalLinks, model.goals,
    model.evidence, model.assumptions, model.backingLinks, model.subscriptRanges,
  ]);
}

// The Explain panel — the deterministic half of Phase 2 ("Make the model
// comprehensible").
//
// It answers the two questions a modeller actually asks, from the model
// itself: "how is this calculated?" (the derivation tree) and "how does
// this sub-model work?" (the boundary).
//
// **No AI, no tokens, no hallucination risk.** Every line here is
// assembled by src/engine/modelExplanation.js from the model's own
// machinery, so what you read cannot disagree with what will run. The
// conversational surface in a later slice narrates THIS, rather than
// being asked to work out a mechanism of its own.
//
// The derivation tree doubles as navigation: clicking a name in it
// selects that element on the canvas, so the Inspector re-renders with
// that element's explanation. Reading the model and exploring it are the
// same gesture.

// ── Small shared pieces ──────────────────────────────────────────────────────

function Fact({ label, children }) {
  const { C: d } = useTheme();
  return (
    <div style={{ display: 'flex', gap: t.space.sm, alignItems: 'baseline', fontSize: t.fontSize.xs, padding: '2px 0' }}>
      <span style={{ color: d.textMuted, minWidth: '86px', flexShrink: 0 }}>{label}</span>
      <span style={{ color: d.text, flex: 1, minWidth: 0 }}>{children}</span>
    </div>
  );
}

function Bullets({ items, tone = 'muted' }) {
  const { C: d } = useTheme();
  const color = tone === 'danger' ? d.danger : tone === 'warning' ? d.warning : d.textMuted;
  if (!items.length) return null;
  return (
    <ul style={{ margin: '2px 0 0', paddingLeft: 16, fontSize: t.fontSize.xs, color: d.text }}>
      {items.map((item, i) => (
        <li key={i} style={{ marginBottom: 2, color: i === 0 && tone !== 'muted' ? color : d.text }}>{item}</li>
      ))}
    </ul>
  );
}

// The one type ladder inside "How this works", so the headings read in order:
//   1. the section title ("How this works") — 12px bold, from CollapsibleSection;
//   2. a part label ("HOW IT IS CALCULATED", "USED BY", "INFLOWS") — 10px
//      UPPERCASE, muted. Small capitals with letterspacing read as large as
//      12px mixed case, so at the shared 11px bright recipe they out-shouted
//      the section title above them; 10px muted keeps them a label;
//   3. a variable's name — 12px semibold link, the thing each row is about;
//   4. its details (kind, units, equation, value) — 11px muted, indented under
//      the name so it is clear which row they belong to.
const LABEL_SIZE = '10px';
const DETAIL_INDENT = 16; // the derivation chevron's 12px + its 4px gap

function PartLabel({ children, tone = 'text', as = 'div', style }) {
  const { C: d } = useTheme();
  return (
    <SubHeading
      as={as}
      tone={tone}
      style={{ fontSize: LABEL_SIZE, ...(tone === 'warning' ? null : { color: d.textMuted }), ...style }}
    >{children}</SubHeading>
  );
}

// A foldable sub-heading inside "How this works". Each starts collapsed so the
// explanation opens as a list of headings and the reader unfolds the one part
// they want, instead of a wall — the derivation tree below is then its own
// further, per-level folding.
function SubSection({ title, tone = 'muted', children, defaultOpen = false, testId }) {
  const { C: d } = useTheme();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div data-testid={testId} style={{ paddingLeft: t.space.md }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-label={`${open ? 'Collapse' : 'Expand'} ${title}`}
        style={{
          display: 'flex', alignItems: 'center', gap: 4, width: '100%', padding: 0,
          background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left',
          marginBottom: open ? t.space.xs : 0,
        }}
      >
        <span style={{ fontSize: '9px', color: d.textMuted, width: 10, flexShrink: 0, textAlign: 'center' }}>{open ? '▾' : '▸'}</span>
        <PartLabel as="span" tone={tone === 'warning' ? 'warning' : 'text'}>{title}</PartLabel>
      </button>
      {open && children}
    </div>
  );
}

// A node in the derivation tree. Clicking the name selects the element
// on the canvas, which is what makes the tree a navigation control
// rather than a picture. A node with parts underneath folds them away by
// default; clicking the chevron reveals one level, so a deep formula is
// read a level at a time instead of all at once.
function DerivationNode({ node, onSelect }) {
  const { C: d } = useTheme();
  const [open, setOpen] = useState(false);
  const selectable = !!node.id && node.kind !== 'unknown';
  const hasParts = node.children.length > 0 || node.inflows.length > 0 || node.outflows.length > 0;
  // Details sit under the name, not under the chevron, so each equation is
  // visibly part of the row above it.
  const detailStyle = {
    fontSize: t.fontSize.xs, color: d.textMuted, wordBreak: 'break-word',
    marginTop: 1, paddingLeft: DETAIL_INDENT, lineHeight: 1.45,
  };

  return (
    <div style={{ marginBottom: t.space.xs }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, flexWrap: 'wrap' }}>
        {hasParts ? (
          <button
            type="button"
            onClick={() => setOpen(o => !o)}
            aria-expanded={open}
            aria-label={`${open ? 'Collapse' : 'Expand'} ${node.name}`}
            style={{
              flexShrink: 0, width: 12, background: 'none', border: 'none', padding: 0,
              cursor: 'pointer', color: d.textMuted, fontSize: t.fontSize.xs, lineHeight: 1.5,
            }}
          >{open ? '▾' : '▸'}</button>
        ) : (
          <span style={{ flexShrink: 0, width: 12 }} />
        )}

        {selectable ? (
          <button
            onClick={() => onSelect?.(node.id, node.kind)}
            title={`Select ${node.name} on the canvas`}
            style={{
              background: 'none', border: 'none', padding: 0, cursor: 'pointer',
              fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.accent,
              textAlign: 'left', textDecoration: 'underline', textDecorationColor: d.accent + '55',
            }}
          >{node.name}</button>
        ) : (
          <span style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.textMuted }}>{node.name}</span>
        )}
        <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>{node.kind}</span>
        {node.units && <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>({node.units})</span>}
      </div>

      {node.source && node.source.label !== 'Value' && (
        <div style={{ ...detailStyle, fontFamily: t.fontMono }}>
          <span style={{ fontFamily: t.fontFamily }}>{node.source.label}:</span> {node.source.text}
        </div>
      )}
      {node.source && node.source.label === 'Value' && (
        <div style={{ ...detailStyle, fontFamily: t.fontMono }}>
          = {node.source.text}
        </div>
      )}

      {node.note && (
        <div style={{ ...detailStyle, color: node.parseError ? d.danger : d.textMuted, fontStyle: 'italic' }}>
          {node.note}
        </div>
      )}

      {open && node.children.length > 0 && (
        <div style={{ borderLeft: `1px solid ${d.border}`, marginLeft: 5, paddingLeft: 10, marginTop: 3 }}>
          {node.children.map((child, i) => <DerivationNode key={`${child.id || child.name}-${i}`} node={child} onSelect={onSelect} />)}
        </div>
      )}

      {open && node.inflows.length > 0 && (
        <div style={{ marginTop: 3 }}>
          <PartLabel style={{ paddingLeft: DETAIL_INDENT }}>inflows</PartLabel>
          <div style={{ borderLeft: `1px solid ${d.border}`, marginLeft: 5, paddingLeft: 10 }}>
            {node.inflows.map((f, i) => <DerivationNode key={`in-${f.id}-${i}`} node={f} onSelect={onSelect} />)}
          </div>
        </div>
      )}

      {open && node.outflows.length > 0 && (
        <div style={{ marginTop: 3 }}>
          <PartLabel style={{ paddingLeft: DETAIL_INDENT }}>outflows</PartLabel>
          <div style={{ borderLeft: `1px solid ${d.border}`, marginLeft: 5, paddingLeft: 10 }}>
            {node.outflows.map((f, i) => <DerivationNode key={`out-${f.id}-${i}`} node={f} onSelect={onSelect} />)}
          </div>
        </div>
      )}
    </div>
  );
}

// ── A variable ───────────────────────────────────────────────────────────────

// The Inspector's section wrapper. Collapsible because the Inspector's
// other job is EDITING, and someone who came to change a number should be
// able to fold the explanation away in one click.
//
// The explanation is computed ONCE here and handed to the presentational
// body — the body is also used by the Model tab's sub-model section, and
// recomputing it in both places would parse every equation twice.
export function ExplainSection({ model, variableId, onSelect, onAskAbout, validation }) {
  const contentToken = useModelContentToken(model);
  const explanation = useMemo(
    () => (variableId ? explainVariable(model, variableId, { validation }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the token stands
    // in for the model's structure. `model` is deliberately NOT a dep: its
    // identity changes on every canvas drag while its structure does not.
    [contentToken, variableId, validation],
  );
  if (!explanation) return null;

  return (
    <CollapsibleSection title="How this works">
      <ExplainVariableBody explanation={explanation} onSelect={onSelect} onAskAbout={onAskAbout} />
    </CollapsibleSection>
  );
}

export function ExplainVariableBody({ explanation, onSelect, onAskAbout }) {
  const { C: d } = useTheme();

  if (!explanation) {
    return <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>Select something to see how it works.</div>;
  }

  const { derivation } = explanation;

  // A goal and a reference mode both *refer* to a variable, but neither
  // USES it — a goal measures it, a reference mode observes it. Listing a
  // goal under "Used by" would read as though the goal were a consumer of
  // the variable's value, which is not what it is.
  const usedBy = explanation.references.filter(r => r.via !== 'goal' && r.via !== 'referenceMode');
  const referenceModes = explanation.references.filter(r => r.via === 'referenceMode');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: t.space.sm }}>
      {derivation && (
        <SubSection title="How it is calculated" testId="explain-calculation" defaultOpen>
          <DerivationNode node={derivation} onSelect={onSelect} />
        </SubSection>
      )}

      {explanation.references.length > 0 && (
        <SubSection title="Used by" testId="explain-used-by">
          <Bullets items={usedBy.map(r => `${r.name} (via ${r.via === 'equation' ? 'its equation' : r.via})`)} />
        </SubSection>
      )}

      {referenceModes.length > 0 && (
        <SubSection title="Reference modes" testId="explain-reference-modes">
          <Bullets items={referenceModes.map(r => r.name)} />
        </SubSection>
      )}

      {explanation.goals.length > 0 && (
        <SubSection title="Goals" testId="explain-goals">
          <Bullets items={explanation.goals.map(g => `${g.label || g.variable} — ${g.metric} ${g.operator} ${g.target}`)} />
        </SubSection>
      )}

      {explanation.warnings.length > 0 && (
        <SubSection title="What the validator says" tone="warning">
          <Bullets items={explanation.warnings} tone="warning" />
        </SubSection>
      )}

      {explanation.ambiguous.length > 0 && (
        <div style={{ fontSize: '11px', color: d.danger }}>
          {`More than one variable is called "${explanation.ambiguous[0]}" — references to that name are ambiguous.`}
        </div>
      )}

      {onAskAbout && (
        <button
          onClick={() => onAskAbout({ elementName: explanation.name, kind: explanation.kind, question: `How is ${explanation.name} calculated?` })}
          style={{
            alignSelf: 'flex-start', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.md,
            padding: '5px 10px', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text,
          }}
        >Ask about this</button>
      )}
    </div>
  );
}

// ── A sub-model ──────────────────────────────────────────────────────────────

// The Model tab's sub-model section. A sub-model has no single node on
// the canvas to select, so its explanation is reached from the list of
// sub-models rather than from the Inspector.
// The explanation is worked out inside SubModelDetail, which is only mounted
// while its section is open (CollapsibleSection renders nothing when closed).
// So a model with many sub-models does no work for the ones nobody has opened.
// Feedback loops are left out here: they are a whole-model search, and the
// card does not need them.
export function ExplainSubModelSection({ model, subModelId, onSelect, onAskAbout, validation }) {
  if (!subModelId) return null;
  const sm = (model.subModels || []).find(x => x && x.id === subModelId);
  if (!sm) return null;
  // The title carries the sub-model's name, but NOT on its own: the View
  // menu already has a fold button per sub-model whose accessible name is
  // "Collapse <name>", and a section titled just "<name>" produces the SAME
  // accessible name. The suffix keeps them apart.
  return (
    <CollapsibleSection title={`${sm.name} — how it works`} defaultOpen={false}>
      <SubModelDetail model={model} subModelId={subModelId} onSelect={onSelect} onAskAbout={onAskAbout} validation={validation} />
    </CollapsibleSection>
  );
}

function SubModelDetail({ model, subModelId, onSelect, onAskAbout, validation }) {
  const contentToken = useModelContentToken(model);
  const explanation = useMemo(
    () => explainSubModel(model, subModelId, { validation, loops: false }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the token stands
    // in for the model's structure; see useModelContentToken.
    [contentToken, subModelId, validation],
  );
  if (!explanation) return null;

  return <ExplainSubModelBody explanation={explanation} onSelect={onSelect} onAskAbout={onAskAbout} />;
}

export function ExplainSubModelBody({ explanation, onSelect, onAskAbout }) {
  const { C: d } = useTheme();

  if (!explanation) {
    return <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>Select a sub-model to see how it works.</div>;
  }

  const { boundary, members, stocks, internalFlows, evidenceCoverage, loops, goals } = explanation;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: t.space.md }}>
      <Fact label="Members">{`${members.length}`}</Fact>
      {/* ADR-042: whether the boundary below is declared through ports or
          only worked out from the equations. */}
      <div data-testid="explain-interface">
        <Fact label="Interface">
          {explanation.interface === 'declared'
            ? `Declared — ${explanation.ports.length} port${explanation.ports.length === 1 ? '' : 's'}${explanation.interfaceIssues.length > 0 ? `, ${explanation.interfaceIssues.length} boundary warning${explanation.interfaceIssues.length === 1 ? '' : 's'}` : ''}`
            : 'Open — grouping only'}
        </Fact>
      </div>

      {stocks.length > 0 && (
        <div data-testid="explain-holds">
          <PartLabel style={{ marginBottom: 2 }}>
            What it holds
          </PartLabel>
          {stocks.map(s => (
            <div key={s.id} style={{ fontSize: t.fontSize.xs, color: d.text, marginBottom: 3 }}>
              <button
                onClick={() => onSelect?.(s.id, 'stock')}
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: 'inherit', fontWeight: t.fontWeight.semibold, color: d.accent, textDecoration: 'underline', textDecorationColor: d.accent + '55' }}
              >{s.name}</button>
              {s.units && <span style={{ color: d.textMuted }}>{` (${s.units})`}</span>}
              <div style={{ color: d.textMuted, fontSize: '11px' }}>
                {`in: ${s.inflows.map(f => f.name).join(', ') || '—'}   out: ${s.outflows.map(f => f.name).join(', ') || '—'}`}
              </div>
            </div>
          ))}
        </div>
      )}

      {internalFlows.length > 0 && (
        <div>
          <PartLabel style={{ marginBottom: 2 }}>
            How it moves
          </PartLabel>
          {internalFlows.map(f => (
            <div key={f.id} style={{ fontSize: t.fontSize.xs, color: d.text }}>
              {`${f.from || '—'} → ${f.to || '—'}  (${f.name})`}
              {f.fromInside === false || f.toInside === false
                ? <span style={{ color: d.warning }}> · crosses the boundary</span>
                : null}
            </div>
          ))}
        </div>
      )}

      {/* The boundary is the point of this panel: what the sub-model takes
          in, and what it feeds to the outside. */}
      <div data-testid="explain-boundary-in">
        <PartLabel style={{ marginBottom: 2 }}>
          Takes in from outside
        </PartLabel>
        {boundary.inputs.length === 0
          ? <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>Nothing — it is self-contained.</div>
          : boundary.inputs.map(i => (
            <div key={`${i.id}-${i.via}`} style={{ fontSize: t.fontSize.xs, color: d.text }}>
              {i.name}
              <span style={{ color: d.textMuted }}>{` (${i.kind}, via ${i.via}${i.from ? ` in ${i.from}` : ''})`}</span>
            </div>
          ))}
      </div>

      <div data-testid="explain-boundary-out">
        <PartLabel style={{ marginBottom: 2 }}>
          Feeds to the outside
        </PartLabel>
        {boundary.outputs.length === 0
          ? <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>Nothing — nothing outside uses it.</div>
          : boundary.outputs.map(o => (
            <div key={`${o.id}-${o.via}`} style={{ fontSize: t.fontSize.xs, color: d.text }}>
              {o.name}
              <span style={{ color: d.textMuted }}>{` (${o.kind}, via ${o.via}${o.to ? ` in ${o.to}` : ''})`}</span>
            </div>
          ))}
      </div>

      {loops.length > 0 && (
        <div>
          <PartLabel style={{ marginBottom: 2 }}>
            Feedback loops
          </PartLabel>
          {loops.map(l => (
            <div key={l.stableId} style={{ fontSize: t.fontSize.xs, color: d.text }}>
              <span style={{ fontWeight: t.fontWeight.bold }}>{l.type === 'R' ? 'Reinforcing' : 'Balancing'}</span>
              {` — ${l.members.join(' → ')}`}
            </div>
          ))}
        </div>
      )}

      {goals.length > 0 && (
        <div>
          <PartLabel style={{ marginBottom: 2 }}>
            Goals
          </PartLabel>
          <Bullets items={goals.map(g => `${g.label || g.variable} — ${g.metric} ${g.operator} ${g.target}`)} />
        </div>
      )}

      <div data-testid="explain-evidence">
        <Fact label="Evidence">
          {`${evidenceCoverage.backed} of ${evidenceCoverage.total} members backed`}
        </Fact>
      </div>

      {onAskAbout && (
        <button
          onClick={() => onAskAbout({ elementName: explanation.name, kind: 'subModel', question: `How does the ${explanation.name} sub-model work?` })}
          style={{
            alignSelf: 'flex-start', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.md,
            padding: '5px 10px', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text,
          }}
        >Ask about this</button>
      )}
    </div>
  );
}
