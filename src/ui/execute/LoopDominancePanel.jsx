import { useEffect, useMemo, useRef, useState } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { computeLoopDominance, loopAnalysisLimitWords } from '../../engine/loopDominance.js';
import { analyseSegmentScale, segmentScaleLine } from '../../engine/segmentScale.js';
import { useFullLoopAnalysis } from '../shared/useFullLoopAnalysis.js';
import { getSubscripts, elementsOfSubscripts } from '../../engine/subscriptUtils.js';
import { ELEMENT_ID_SEP, elementVariableName } from '../../engine/subscriptFlatten.js';
import {
  loopNamer, relatedNamedLoops, relatedLoopsText, loopFullChain, loopTypeWords, rankLoops, chartLoopIds, groupByDesignLoop, stackedShareRows, OTHER_KEY,
  summarizeDominance, unscoredReason, formatTime, splitByImportance, filterLoopEntries, MATTERS_THRESHOLD,
} from '../../engine/loopDominanceSummary.js';
import VisualDesigner from '../visual-designer/VisualDesigner.jsx';
import FocusedDependencyView from '../visual-designer/FocusedDependencyView.jsx';
import { loopTargetId } from '../visual-designer/focusedLoopGraph.js';
import ResizableDominanceCanvas from './ResizableDominanceCanvas.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { relabelDominance, loopNameWithCode } from '../shared/loopCodes.js';
import LoopCodeTag from '../shared/LoopCodeTag.jsx';
import { detectLoops } from '../../engine/loops.js';

// 4G (FN-11, LTM): which feedback loop is actually driving behaviour, and
// when. Pure post-run analysis (loopDominance.js) — this component is just
// the chart/strip/list rendering on top of it. See ADR-036 for the method.

// Contiguous runs of the same dominant loop, as [{ loopId, startIdx, endIdx }]
// (endIdx exclusive) — the dominance strip's segments. A run of `null`
// (every loop unscored, or zero loops) is its own segment too, rendered as
// a neutral gap rather than silently merged into a neighbour.
export function buildDominanceSegments(intervals) {
  if (!intervals || intervals.length === 0) return [];
  const segments = [];
  let start = 0;
  let current = intervals[0].dominantLoopId;
  for (let i = 1; i <= intervals.length; i++) {
    const id = i < intervals.length ? intervals[i].dominantLoopId : Symbol('end');
    if (id !== current) {
      segments.push({ loopId: current, startIdx: start, endIdx: i });
      start = i;
      current = id;
    }
  }
  return segments;
}

// Subscripted models are scored per element (ADR-041). What's left out is
// a model with a part that can't be written out per element — say which
// part, and what a modeller can do today instead of a bare "not supported".
const SUBSCRIPTED_REASONS = {
  table: 'A table function in this model reads a subscripted variable, and table functions only take one value at a time, so that part can’t be worked out element by element.',
  unreadable: 'One of the equations can’t be read element by element. It may refer to a subscripted variable without saying which element, or use one that doesn’t exist. Check the model for errors in Design.',
};
const SUBSCRIPTED_WORKAROUNDS = [
  ['See your loops', 'In Design, open the Model tab and look at Loops. Or choose View → Loop labels to mark each loop on the diagram.'],
  ['Find out what changed a variable', 'In Run → Per variable, click the magnifier on any chart. It shows what pushed that variable up or down, and works for each element separately.'],
  ['See how much a loop matters', 'In Sensitivity, change a number that sits on the loop (for example how fast something reacts) and see how much the results move.'],
  ['Turn a loop off and compare', 'Save a scenario where the loop is cut (for example set its effect to 0), then compare it with your normal run. Whatever changes is down to that loop.'],
];

function SubscriptedHelp({ reason, d }) {
  return (
    <div data-testid="dominance-subscripted-help" style={{ fontSize: t.fontSize.sm, color: d.text, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: t.space.md }}>
      <p style={{ margin: '0 0 6px', fontWeight: t.fontWeight.semibold }}>Part of this model can’t be scored element by element</p>
      <p style={{ margin: '0 0 10px', color: d.textMuted }}>
        {`Loop dominance treats each element of a subscripted variable (each region, segment, …) as a variable of its own. ${SUBSCRIPTED_REASONS[reason] || SUBSCRIPTED_REASONS.unreadable} We would rather show nothing than a wrong answer.`}
      </p>
      <p style={{ margin: '0 0 4px', fontWeight: t.fontWeight.medium }}>What you can do for now</p>
      <ul style={{ margin: 0, paddingLeft: '18px', color: d.textMuted, display: 'flex', flexDirection: 'column', gap: '4px' }}>
        {SUBSCRIPTED_WORKAROUNDS.map(([title, body]) => (
          <li key={title}><span style={{ color: d.text, fontWeight: t.fontWeight.medium }}>{title}.</span> {body}</li>
        ))}
      </ul>
    </div>
  );
}

// How many loops get their own band in the chart; the rest share "Other".
const TOP_LOOPS = 5;
// The loop list opens on this many of the loops that matter (the chart's
// loops, in the same colours); the rest are one click away.
const LIST_TOP = TOP_LOOPS;

const capitalise = text => text.replace(/^./, c => c.toUpperCase());
const typeWord = type => (type === 'R' ? 'Reinforcing' : 'Balancing');

// The tag keeps a row to one line: the loop's type, and "uncertain" when its
// sign rests on a link of unknown sign. The full story is in the tooltip.
export function loopTypeTag(loop) {
  if (loop.polarityUncertain && loop.runType && loop.runType !== loop.type) return `${typeWord(loop.type)} (run says ${typeWord(loop.runType).toLowerCase()})`;
  return typeWord(loop.type) + (loop.polarityUncertain ? ' (uncertain)' : '');
}

function loopTypeTitle(loop) {
  const lines = [capitalise(loopTypeWords(loop)) + '.'];
  if (loop.polarityUncertain) {
    lines.push(loop.runType && loop.runType !== loop.type
      ? `Its links make it ${loop.type === 'R' ? 'reinforcing' : 'balancing'}, but the run measured it as ${loop.runType === 'R' ? 'reinforcing' : 'balancing'}.`
      : 'At least one link in it has a sign the equations can’t show.');
  }
  if (loop.polarityFromRun) lines.push('One or more links have a sign the equations alone can’t show; the run confirmed it.');
  return lines.join(' ');
}

function TypeTag({ loop, d }) {
  return (
    <span title={loopTypeTitle(loop)} style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '999px', border: `1px solid ${d.border}`, color: d.textMuted, whiteSpace: 'nowrap', flexShrink: 0 }}>
      {loopTypeTag(loop)}
    </span>
  );
}

// One collapsed row that stands for a group of loops.
function GroupToggle({ open, onToggle, testId, children, d }) {
  return (
    <button
      type="button" data-testid={testId} aria-expanded={open} onClick={onToggle}
      style={{ textAlign: 'left', border: `1px dashed ${d.border}`, background: 'none', color: d.textMuted, borderRadius: t.radius.sm, padding: '6px 8px', fontSize: t.fontSize.xs, cursor: 'pointer', marginTop: '4px' }}
    >{open ? '▾ ' : '▸ '}{children}</button>
  );
}

function LoopNameEditor({ loop, name, hasCustom, onRename, d }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  if (!onRename) return null;
  if (!editing) {
    return (
      <button
        type="button"
        onClick={e => { e.stopPropagation(); setDraft(hasCustom ? name : ''); setEditing(true); }}
        aria-label={`Name loop ${loop.label || loop.id}`}
        style={{ border: 'none', background: 'none', color: d.accent, cursor: 'pointer', fontSize: t.fontSize.xs, padding: '0 4px', flexShrink: 0 }}
      >{hasCustom ? 'Rename' : 'Name it'}</button>
    );
  }
  const save = () => { onRename(loop.stableId, draft.trim()); setEditing(false); };
  return (
    <span onClick={e => e.stopPropagation()} style={{ display: 'flex', gap: '4px', alignItems: 'center', flex: '1 1 200px' }}>
      <input
        autoFocus
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false); }}
        placeholder="e.g. Word of mouth"
        aria-label={`Name for loop ${loop.label || loop.id}`}
        style={{ flex: 1, minWidth: 0, fontSize: t.fontSize.xs, padding: '3px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.bg, color: d.text }}
      />
      <button type="button" onClick={save} style={{ fontSize: t.fontSize.xs, border: 'none', background: d.accent, color: d.accentText || '#fff', borderRadius: t.radius.sm, padding: '3px 8px', cursor: 'pointer' }}>Save</button>
    </span>
  );
}

// Full loop analysis (ADR-040): the offer, its progress, and what it did.
const PHASE_WORDS = { running: 'Running the model and recording its delays', scoring: 'Scoring every link', searching: 'Finding the strongest loops' };
// "Loops for": the whole model, or one output — the model's headline
// outputs first, then every other stock, flow and auxiliary.
// A subscripted variable is offered whole ("all elements") and, up to this
// many elements, one element at a time. The cap is only a bound on the
// picker's length: 12 was too low for real segment lists, and a model past
// 100 elements per variable still ranks the whole variable.
const MAX_TARGET_ELEMENTS = 100;

function TargetPicker({ model, value, onChange, d }) {
  const ranges = Object.fromEntries((model?.subscriptRanges || []).map(r => [r.id, r]));
  const vars = [...(model?.stocks || []), ...(model?.flows || []), ...(model?.auxiliaries || [])].flatMap(v => {
    const subs = getSubscripts(v);
    if (!subs.length) return [v];
    const els = elementsOfSubscripts(subs, ranges);
    const whole = { id: v.id, name: `${v.name} (all elements)`, headlineId: v.id };
    return els.length > MAX_TARGET_ELEMENTS ? [whole] : [whole, ...els.map(el => ({ id: `${v.id}${ELEMENT_ID_SEP}${el}`, name: elementVariableName(v.name, el), headlineId: v.id }))];
  });
  const headline = new Set(model?.experimentDefaults?.outputVariables || []);
  const byName = (a, b) => a.name.localeCompare(b.name);
  const first = vars.filter(v => headline.has(v.headlineId || v.id)).sort(byName);
  const rest = vars.filter(v => !headline.has(v.headlineId || v.id)).sort(byName);
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: t.fontSize.xs, color: d.textMuted }}>
      Loops for
      <select data-testid="full-analysis-target" value={value || ''} onChange={e => onChange(e.target.value || null)} aria-label="Loops for"
        style={{ maxWidth: '260px', fontSize: t.fontSize.xs, padding: '3px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.bg, color: d.text }}>
        <option value="">the whole model</option>
        {first.length > 0 && <optgroup label="Headline outputs">{first.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</optgroup>}
        <optgroup label={first.length ? 'Everything else' : 'Variables'}>{rest.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</optgroup>
      </select>
    </label>
  );
}

function FullAnalysisBox({ full, model, target, onTarget, needed, showingFull, onShowQuick, onShowFull, hasQuick, d }) {
  const box = { fontSize: t.fontSize.sm, color: d.text, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: t.space.md };
  const button = { fontSize: t.fontSize.xs, border: 'none', background: d.accent, color: d.accentText || '#fff', borderRadius: t.radius.sm, padding: '5px 10px', cursor: 'pointer' };
  const link = { border: 'none', background: 'none', color: d.accent, cursor: 'pointer', fontSize: t.fontSize.xs, padding: 0 };
  if (full.status === 'running') {
    const p = full.progress;
    const pct = p && p.total > 1 ? ` (${Math.round((p.done / p.total) * 100)}%)` : '';
    return (
      <div data-testid="full-analysis-running" style={box}>
        <p style={{ margin: 0 }}>{`${PHASE_WORDS[p?.phase] || 'Working'}…${pct}`}</p>
        <button type="button" onClick={full.cancel} style={{ ...link, marginTop: '6px' }}>Cancel</button>
      </div>
    );
  }
  if (full.status === 'done' && full.dominance) {
    const f = full.dominance.full || {};
    const secs = full.run?.totalMs != null ? ` in ${(full.run.totalMs / 1000).toFixed(1)} s` : '';
    if (!showingFull) {
      return (
        <p data-testid="full-analysis-available" style={{ fontSize: t.fontSize.xs, color: d.textMuted, margin: 0 }}>
          {'A full loop analysis of this run is ready. '}
          <button type="button" onClick={onShowFull} style={link}>Show it</button>
        </p>
      );
    }
    return (
      <div data-testid="full-analysis-done" style={{ fontSize: t.fontSize.xs, color: d.textMuted, lineHeight: 1.5 }}>
        <div style={{ marginBottom: '4px' }}><TargetPicker model={model} value={target} onChange={onTarget} d={d} /></div>
        {`Full loop analysis${secs}: ${f.loopsFound ?? 0} loops found by following the strongest links at ${f.searchedIntervals ?? 0} points in the run. `}
        {f.target && `Ranked for ${f.target.name}: ${f.target.loopsReaching} of them reach it, and a loop’s share is its strength times how strongly its changes reach ${f.target.name}. `}
        {f.delaysScored > 0 && `Loops through ${f.delaysScored} delay${f.delaysScored === 1 ? '' : 's'} are scored. `}
        {'Shares are shares of these loops; a loop that never carries any of the behaviour isn’t found. '}
        {f.fullResolution === false && 'The run was too long to record every step, so it was scored at the saved interval. '}
        {f.unscoredCalls?.length > 0 && `${f.unscoredCalls.length} TREND, FORECAST, NPV, sampling or random call${f.unscoredCalls.length === 1 ? '' : 's'} can’t be scored, so loops through them aren’t found. `}
        {hasQuick && <button type="button" onClick={onShowQuick} style={link}>Show the quick analysis instead</button>}
      </div>
    );
  }
  return (
    <div data-testid="full-analysis-offer" style={needed ? box : { fontSize: t.fontSize.xs, color: d.textMuted }}>
      {needed && <p style={{ margin: '0 0 6px', fontWeight: t.fontWeight.semibold }}>Run a full loop analysis instead</p>}
      <p style={{ margin: '0 0 6px', lineHeight: 1.5 }}>
        A full loop analysis runs the model once more, recording its delays, then follows the strongest links at each point in the run to find the loops that matter. It scores loops through delays, and works on models with too many loops to list. It takes about as long as a run, plus the scoring.
      </p>
      {full.status === 'error' && <p style={{ margin: '0 0 6px', color: d.danger || d.text }}>{`The analysis stopped: ${full.error}`}</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm }}>
        <TargetPicker model={model} value={target} onChange={onTarget} d={d} />
        <button type="button" data-testid="full-analysis-start" onClick={() => full.start(target)} style={button}>Run full loop analysis</button>
      </div>
    </div>
  );
}

export default function LoopDominancePanel({ model, result, onChange = null }) {
  const { C: d, resolvedThemeId } = useTheme();
  const palette = resolvedThemeId === 'light' ? t.chartColorsLight : t.chartColors;
  const otherColor = d.textMuted;

  // Scoring reads only the variables and links, so naming a loop (which
  // changes model.loopNames) doesn't re-score the run. The time it took is
  // recorded because that is the cost a segment model is being asked about.
  const quickMsRef = useRef(null);
  const quickDom = useMemo(
    () => {
      if (!result) { quickMsRef.current = null; return null; }
      const started = typeof performance !== 'undefined' ? performance.now() : 0;
      const scored = computeLoopDominance(model, result);
      quickMsRef.current = started ? Math.round(performance.now() - started) : null;
      return scored;
    },
    [result, model?.stocks, model?.flows, model?.auxiliaries, model?.constants, model?.causalLinks, model?.tableFunctions, model?.subscriptRanges], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // The full analysis, once run for this result, is what the page shows
  // (the quick one stays a click away).
  const full = useFullLoopAnalysis(model, result);
  const [preferQuick, setPreferQuick] = useState(false);
  const [fullTarget, setFullTarget] = useState(null);
  useEffect(() => { setPreferQuick(false); setFullTarget(null); }, [result]);
  const showingFull = full.status === 'done' && !!full.dominance && !preferQuick;
  const rawDom = showingFull ? full.dominance : quickDom;
  // Subscripted models: each segment's copy of a loop is scored on its own.
  // By default they're folded into one loop per Design loop (shares add),
  // with the copies one click away on each row.
  const [groupCopies, setGroupCopies] = useState(true);
  const groupedDom = useMemo(() => groupByDesignLoop(rawDom), [rawDom]);
  const canGroup = !!rawDom && groupedDom !== rawDom;
  // The diagram's codes: a loop is "B4" here because it is B4 on the canvas,
  // not because of where this analysis happened to number it
  // (shared/loopCodes.js).
  const structuralLoops = useMemo(() => {
    if (!model) return [];
    const found = detectLoops(model);
    return [...found.reinforcing, ...found.balancing];
  }, [model?.stocks, model?.flows, model?.auxiliaries, model?.constants, model?.causalLinks, model?.tableFunctions]); // eslint-disable-line react-hooks/exhaustive-deps
  const dom = useMemo(() => relabelDominance(canGroup && groupCopies ? groupedDom : rawDom, structuralLoops),
    [canGroup, groupCopies, groupedDom, rawDom, structuralLoops]);
  const rawShareAtEnd = useMemo(() => {
    const last = rawDom?.intervals?.at(-1);
    return new Map((last?.shares || []).map(s => [s.loopId, s.share]));
  }, [rawDom]);
  // The per-element cost of the model, in the same numbers everywhere. It
  // reads an existing dominance result when there is one (so the loop count
  // is this run's, not a second search) and otherwise only counts elements.
  const scale = useMemo(() => analyseSegmentScale(model, {
    dominance: rawDom,
    timings: quickMsRef.current == null ? null : { quickDominanceMs: quickMsRef.current },
  }), [model, rawDom]);
  const quickBlocked = !!quickDom && !quickDom.unsupported && !!quickDom.tooComplex;
  // A model the quick analysis can't rank used to be a dead end: an empty
  // page and a button. The full analysis is exactly what the page tells you
  // to run, so start it once for this run. "Show the quick analysis"
  // (preferQuick) and Cancel stop it coming back for that run.
  const autoFullFor = useRef(null);
  useEffect(() => {
    if (!quickBlocked || preferQuick || !result) return;
    if (full.status !== 'idle') return;
    if (autoFullFor.current === result) return;
    autoFullFor.current = result;
    full.start(null);
  }, [quickBlocked, preferQuick, result, full.status, full.start]);
  const loopNames = model?.loopNames;
  const ranking = useMemo(() => rankLoops(dom), [dom]);
  // Unique names across this run's loops: shortened chains that would read
  // the same gain a distinguishing variable (loopNamer).
  const nameOf = useMemo(() => loopNamer(dom?.loops || [], loopNames), [dom, loopNames]);
  const topIds = useMemo(() => chartLoopIds(ranking, TOP_LOOPS), [ranking]);
  // Colour follows the loop: assigned once per run to the chart's loops (by share), in the
  // palette's fixed (CVD-checked) order — never cycled past the top five.
  const colorOf = useMemo(() => {
    const map = new Map(topIds.map((id, i) => [id, palette[i]]));
    return id => map.get(id) || otherColor;
  }, [topIds, palette, otherColor]);

  const rows = useMemo(() => stackedShareRows(dom, topIds), [dom, topIds]);
  const hasOther = ranking.scored.length > TOP_LOOPS || (dom?.loopsNotShown || 0) > 0;
  const summary = dom && !dom.unsupported ? summarizeDominance(dom, nameOf) : [];
  const segments = useMemo(() => (dom ? buildDominanceSegments(dom.intervals) : []), [dom]);
  const loopById = useMemo(() => Object.fromEntries((dom?.loops || []).map(l => [l.id, l])), [dom]);
  const totalIntervals = dom?.intervals.length || 0;
  const lastInterval = dom?.intervals.at(-1) || null;

  const [selectedId, setSelectedId] = useState(null);
  const [showDiagram, setShowDiagram] = useState(true);
  // "Explore loop": the dependency view's loop mode in place of the
  // diagram. The diagram stays the default; this is one click away.
  const [onItsOwn, setOnItsOwn] = useState(false);
  const [soloTarget, setSoloTarget] = useState(null);
  const [soloSelectedId, setSoloSelectedId] = useState(null);
  const diagramSection = useRef(null);
  const loopList = useRef(null);
  const selectedLoopTrigger = useRef(null);
  const revealFrame = useRef(null);
  useEffect(() => () => { if (revealFrame.current != null) cancelAnimationFrame(revealFrame.current); }, []);
  function selectLoop(id, trigger = null) {
    setSelectedId(id);
    setShowDiagram(true);
    selectedLoopTrigger.current = trigger;
    if (revealFrame.current != null) cancelAnimationFrame(revealFrame.current);
    revealFrame.current = requestAnimationFrame(() => {
      diagramSection.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    });
  }

  // The list shows the loops that matter (in charge at some point, or at
  // MATTERS_THRESHOLD or more at some point); the minor ones sit behind one
  // collapsed row. Search, a variable and a type narrow both.
  const [query, setQuery] = useState('');
  const [throughId, setThroughId] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [showMinor, setShowMinor] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [showUnscored, setShowUnscored] = useState(false);
  // Rows whose shortened (or custom) name is opened out to the full loop.
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const toggleExpanded = id => setExpandedIds(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const filters = { query, variableId: throughId || null, type: typeFilter || null };
  const filtering = !!(query.trim() || throughId || typeFilter);
  const split = useMemo(() => splitByImportance(ranking), [ranking]);
  // A run where no loop stands out (nothing moved) has nothing to rank by:
  // list every loop rather than hiding them all as minor.
  const matters = split.matters.length ? split.matters : ranking.scored;
  const minor = split.matters.length ? split.minor : [];
  const shownMatters = filterLoopEntries(matters, filters, nameOf);
  const shownMinor = filterLoopEntries(minor, filters, nameOf);
  // The list opens on the top few; a search or filter shows every match.
  const capped = !filtering && !showAll && shownMatters.length > LIST_TOP;
  const listedMatters = capped ? shownMatters.slice(0, LIST_TOP) : shownMatters;
  const notListed = dom?.loopsNotShown || 0;
  const throughOptions = useMemo(() => {
    const ids = new Set(ranking.scored.flatMap(e => e.loop.baseNodeIds || e.loop.nodeIds));
    const vars = [...(model?.stocks || []), ...(model?.flows || []), ...(model?.auxiliaries || []), ...(model?.constants || [])];
    return vars.filter(v => ids.has(v.id)).map(v => ({ id: v.id, name: v.name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [ranking, model]);
  // Default the diagram to the loop that leads the run.
  useEffect(() => {
    if (!selectedId || !loopById[selectedId]) setSelectedId(ranking.scored[0]?.loop.id || ranking.unscored[0]?.loop.id || null);
  }, [ranking, loopById]); // eslint-disable-line react-hooks/exhaustive-deps
  const selected = selectedId ? loopById[selectedId] : null;
  // The Design loop a selected row stands for: an element copy shows its
  // model variables, as the diagram does, and reads its signs from them.
  const designLoop = useMemo(() => selected && (selected.baseNodeIds
    ? { ...selected, stableId: selected.baseStableId || selected.stableId, nodeIds: selected.baseNodeIds, linkIds: undefined }
    : selected), [selected]);
  useEffect(() => { setSoloTarget(null); setSoloSelectedId(null); }, [designLoop?.stableId]);

  const renameLoop = onChange ? (stableId, name) => {
    const next = { ...(model.loopNames || {}) };
    if (name) next[stableId] = name; else delete next[stableId];
    onChange({ ...model, loopNames: next });
  } : null;

  const sectionLabel = { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium, color: d.textMuted };
  // Chart labels are cut short. The name is cut, never the code after it,
  // so two loops whose names begin the same way still read differently.
  const shortName = loop => {
    const code = loop.label || loop.id;
    const room = Math.max(8, 32 - code.length - 3);
    const name = nameOf(loop);
    return loopNameWithCode(name.length > room ? `${name.slice(0, room - 1)}…` : name, code);
  };

  function LoopRow({ entry, scored }) {
    const l = entry.loop;
    const share = lastInterval?.shares.find(s => s.loopId === l.id)?.share ?? null;
    const isSel = selectedId === l.id;
    const hasCustom = !!loopNames?.[l.stableId]?.trim?.();
    const fullChain = loopFullChain(l);
    const copies = l.members || null;
    const canExpand = !!copies || nameOf(l) !== fullChain;
    const expanded = canExpand && expandedIds.has(l.id);
    return (
      <div
        role="button"
        tabIndex={0}
        data-testid="dominance-loop-row"
        data-loop-id={l.id}
        aria-pressed={isSel}
        onClick={event => selectLoop(l.id, event.currentTarget)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectLoop(l.id, e.currentTarget); } }}
        style={{
          display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm, fontSize: t.fontSize.xs, cursor: 'pointer',
          padding: '6px 8px', borderRadius: t.radius.sm, border: `1px solid ${isSel ? d.accent : 'transparent'}`, background: isSel ? d.surfaceAlt : 'transparent',
        }}
      >
        <span style={{ display: 'inline-block', width: '10px', height: '10px', borderRadius: '2px', background: scored ? colorOf(l.id) : 'transparent', border: scored ? 'none' : `1px dashed ${d.textMuted}`, flexShrink: 0 }} />
        <span style={{ color: d.text, fontWeight: t.fontWeight.medium, flex: '1 1 220px', minWidth: 0, overflowWrap: 'anywhere' }} title={l.nodeNames?.join(' → ')}>
          <span>{nameOf(l)}</span><LoopCodeTag code={`${l.label || l.id}${l.polarityUncertain && !(l.label || '').endsWith('?') ? '?' : ''}`} type={l.type} />
          {canExpand && (
            <button
              type="button" data-testid="dominance-loop-expand" aria-expanded={expanded}
              onClick={e => { e.stopPropagation(); toggleExpanded(l.id); }}
              onKeyDown={e => e.stopPropagation()}
              style={{ marginLeft: '6px', border: 'none', background: 'none', padding: 0, color: d.accent, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.normal, cursor: 'pointer' }}
            >{expanded
              ? 'Hide'
              : (copies ? `Full loop + ${copies.length} copies` : 'Full loop')}</button>
          )}
          {expanded && (
            <span data-testid="dominance-loop-chain" style={{ display: 'block', marginTop: '2px', color: d.textMuted, fontWeight: t.fontWeight.normal }}>{fullChain}</span>
          )}
          {expanded && copies && (
            <span data-testid="dominance-loop-copies" style={{ display: 'block', marginTop: '2px', color: d.textMuted, fontWeight: t.fontWeight.normal }}>
              {copies.map(c => {
                const end = rawShareAtEnd.get(c.id);
                return (
                  <span key={c.id} style={{ display: 'block', paddingLeft: '8px' }}>
                    {`${c.elements.length ? c.elements.join(' + ') : 'No segment'}: ${loopFullChain(c)}${end == null ? '' : ` · ${Math.round(end * 100)}% at the end`}`}
                  </span>
                );
              })}
            </span>
          )}
        </span>
        <TypeTag loop={l} d={d} />
        {scored ? (
          <span style={{ color: d.textMuted, whiteSpace: 'nowrap' }} title="Share of the run this loop is in charge · its share of the behaviour at the end">
            {`in charge ${Math.round(entry.dominantFraction * 100)}% · ${share == null ? 'no score' : `${Math.round(share * 100)}%`} at end`}
          </span>
        ) : (
          <span style={{ color: d.textMuted, flexBasis: '100%', paddingLeft: '18px' }}>{unscoredReason(l)}</span>
        )}
        {(() => {
          const related = relatedNamedLoops(l, loopNames);
          return related.length > 0 && (
            <span data-testid="dominance-loop-related" style={{ color: d.textMuted, flexBasis: '100%' }}>{relatedLoopsText(related)}</span>
          );
        })()}
        {l.via?.length > 0 && (
          <span style={{ color: d.textMuted, flexBasis: '100%', paddingLeft: '18px' }}>
            {`Through ${l.via.map(v => `${v.fn} in ${v.ownerName}`).join(', ')}`}
          </span>
        )}
        {isSel && <LoopNameEditor loop={l} name={nameOf(l)} hasCustom={hasCustom} onRename={renameLoop} d={d} />}
      </div>
    );
  }

  return (
    <div style={{ padding: t.page.gutter, display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: '100%' }}>
        <h3 style={{ margin: '0 0 4px', fontSize: t.fontSize.lg, color: d.text }}>Loop Dominance</h3>
        <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginTop: 0, marginBottom: t.space.md }}>
          Which feedback loop is in charge of the behaviour, and when — worked out from the last run’s results.
        </p>

        {scale.subscripted && (
          <div
            data-testid="segment-scale"
            style={{
              fontSize: t.fontSize.xs,
              color: d.text,
              background: scale.warnings.length ? d.surfaceAlt : 'transparent',
              border: scale.warnings.length ? `1px solid ${d.border}` : '1px solid transparent',
              borderRadius: t.radius.md,
              padding: scale.warnings.length ? t.space.sm : '0 0 8px',
              marginBottom: t.space.md,
            }}
          >
            <span style={{ color: d.textMuted }}>Model scale: </span>
            {segmentScaleLine(scale)}
            {scale.warnings.map((w, i) => (
              <p key={i} style={{ margin: '4px 0 0', color: d.warning, lineHeight: 1.45 }}>{w}</p>
            ))}
          </div>
        )}

        {!result && (
          <p style={{ fontSize: t.fontSize.sm, color: d.textMuted }}>Run the model first to see which loops are dominant.</p>
        )}

        {result && dom?.unsupported === 'subscripted' && <SubscriptedHelp reason={dom.unsupportedReason} d={d} />}

        {result && dom?.tooComplex && (
          <div data-testid="dominance-too-complex" style={{ fontSize: t.fontSize.sm, color: d.text, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: t.space.md }}>
            <p style={{ margin: '0 0 4px', fontWeight: t.fontWeight.semibold }}>The quick loop analysis can’t take this model</p>
            <p style={{ margin: 0, lineHeight: 1.5 }}>{loopAnalysisLimitWords(dom.tooComplex)}</p>
          </div>
        )}

        {result && quickDom && !quickDom.unsupported && (quickBlocked || showingFull || full.status !== 'idle' || (quickDom.loops || []).some(l => l.blockedBy?.length) || quickDom.enumerationTruncated) && (
          <div style={{ marginBottom: t.space.md }}>
            <FullAnalysisBox full={full} model={model} target={fullTarget}
              onTarget={tg => { setFullTarget(tg); if (full.status === 'done') full.start(tg); }}
              needed={quickBlocked && !showingFull} showingFull={showingFull} hasQuick={!quickBlocked}
              onShowQuick={() => setPreferQuick(true)} onShowFull={() => setPreferQuick(false)} d={d} />
          </div>
        )}

        {result && dom?.unsupported == null && !dom?.tooComplex && dom.loops.length === 0 && (
          <p style={{ fontSize: t.fontSize.sm, color: d.textMuted }}>
            {showingFull ? 'The full loop analysis found no loop that carries any of the behaviour in this run.' : 'No feedback loops detected in this model.'}
          </p>
        )}

        {result && dom?.unsupported == null && dom.loops.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: t.space.lg }}>
            <div data-testid="dominance-summary" style={{ fontSize: t.fontSize.sm, color: d.text, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: t.space.md }}>
              <p style={{ margin: '0 0 4px', fontWeight: t.fontWeight.semibold }}>What drove this run</p>
              {summary.map((line, i) => <p key={i} style={{ margin: '4px 0 0', lineHeight: 1.5 }}>{line}</p>)}
            </div>

            {canGroup && (
              <label data-testid="dominance-group-copies" style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, fontSize: t.fontSize.xs, color: d.text, cursor: 'pointer' }}>
                <input type="checkbox" checked={groupCopies} onChange={e => setGroupCopies(e.target.checked)} />
                {`Group by design loop: each loop’s segment copies count as one (${groupedDom.loops.length} design loops from ${rawDom.loops.length} copies)`}
              </label>
            )}

            {ranking.scored.length > 0 && (
              <div>
                <span style={sectionLabel}>Share of the behaviour each loop explains{hasOther ? ` (top ${TOP_LOOPS}; the rest are grouped as Other)` : ''}</span>
                <div style={{ width: '100%', height: 260, marginTop: '4px' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={rows} margin={{ top: 5, right: 16, bottom: 5, left: 0 }}>
                      <CartesianGrid stroke={d.border} strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="time" type="number" domain={['dataMin', 'dataMax']} tickFormatter={formatTime} tick={{ fontSize: t.chartTick.base, fill: d.textMuted }} stroke={d.border} />
                      <YAxis domain={[0, 1]} tickFormatter={v => `${Math.round(v * 100)}%`} tick={{ fontSize: t.chartTick.base, fill: d.textMuted }} stroke={d.border} width={44} />
                      <Tooltip
                        contentStyle={{ background: d.surface, border: `1px solid ${d.border}`, fontSize: t.fontSize.xs, color: d.text }}
                        labelFormatter={v => `t=${formatTime(v)}`}
                        formatter={(value, key) => [`${Math.round(value * 100)}%`, key === OTHER_KEY ? 'Other loops' : shortName(loopById[key])]}
                        itemSorter={item => -item.value}
                      />
                      {topIds.map(id => (
                        <Area key={id} type="stepAfter" dataKey={id} stackId="share" stroke={d.surface} strokeWidth={1}
                          fill={colorOf(id)} fillOpacity={selectedId && selectedId !== id ? 0.45 : 0.9} isAnimationActive={false}
                          onClick={() => selectLoop(id)} />
                      ))}
                      {hasOther && (
                        <Area type="stepAfter" dataKey={OTHER_KEY} stackId="share" stroke={d.surface} strokeWidth={1} fill={otherColor} fillOpacity={0.35} isAnimationActive={false} />
                      )}
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Dominance strip — which loop leads, when, at a glance. A
                segment wide enough to hold text is labelled with the loop's
                name; every segment has a tooltip. A null segment (nothing
                scorable that stretch — see ADR-036) is a neutral gap. */}
            <div>
              <span style={sectionLabel}>Which loop is in charge, over time</span>
              <div data-testid="dominance-strip" style={{ display: 'flex', height: '24px', borderRadius: t.radius.sm, overflow: 'hidden', border: `1px solid ${d.border}`, marginTop: '4px' }}>
                {segments.map((seg, i) => {
                  const loop = seg.loopId ? loopById[seg.loopId] : null;
                  const widthPct = totalIntervals > 0 ? ((seg.endIdx - seg.startIdx) / totalIntervals) * 100 : 0;
                  const startTime = formatTime(dom.intervals[seg.startIdx]?.time);
                  const endTime = formatTime(dom.intervals[Math.min(seg.endIdx, dom.intervals.length) - 1]?.time);
                  return (
                    <div
                      key={i}
                      title={loop ? `${loopNameWithCode(nameOf(loop), loop.label || loop.id)} (${loopTypeWords(loop)}) in charge, t=${startTime}–${endTime}` : `No loop could be scored, t=${startTime}–${endTime}`}
                      onClick={loop ? () => selectLoop(loop.id) : undefined}
                      style={{
                        width: `${widthPct}%`, background: loop ? colorOf(loop.id) : d.surfaceAlt, flexShrink: 0,
                        cursor: loop ? 'pointer' : 'default', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis',
                        fontSize: '10px', lineHeight: '24px', padding: widthPct >= 12 ? '0 6px' : 0, color: '#fff', textShadow: '0 0 3px rgba(0,0,0,0.7)', boxSizing: 'border-box',
                        borderRight: i < segments.length - 1 ? `2px solid ${d.surface}` : 'none',
                      }}
                    >{loop && widthPct >= 12 ? shortName(loop) : ''}</div>
                  );
                })}
              </div>
            </div>

            <div ref={loopList} data-testid="dominance-loop-list" style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <span style={sectionLabel}>Top loops, most influential first — select one to see it on the diagram</span>
              {ranking.scored.length > 1 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: t.space.sm, margin: '4px 0' }}>
                  <input
                    type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search loops"
                    aria-label="Search loops"
                    style={{ flex: '1 1 160px', minWidth: 0, fontSize: t.fontSize.xs, padding: '4px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.bg, color: d.text }}
                  />
                  <select value={throughId} onChange={e => setThroughId(e.target.value)} aria-label="Loops through"
                    style={{ flex: '0 1 200px', minWidth: 0, fontSize: t.fontSize.xs, padding: '4px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.bg, color: d.text }}>
                    <option value="">Through any variable</option>
                    {throughOptions.map(v => <option key={v.id} value={v.id}>{`Through ${v.name}`}</option>)}
                  </select>
                  <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} aria-label="Loop type"
                    style={{ flex: '0 1 140px', fontSize: t.fontSize.xs, padding: '4px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.bg, color: d.text }}>
                    <option value="">Both types</option>
                    <option value="R">Reinforcing</option>
                    <option value="B">Balancing</option>
                  </select>
                </div>
              )}
              <span data-testid="dominance-loop-count" style={{ fontSize: t.fontSize.xs, color: d.textMuted }}
                title={`A loop matters when it is in charge at some point, or explains ${Math.round(MATTERS_THRESHOLD * 100)}% or more of the behaviour at some point.`}>
                {filtering
                  ? `Showing ${listedMatters.length + (showMinor ? shownMinor.length : 0)} of ${ranking.scored.length} scored loops`
                  : split.matters.length
                    ? `${matters.length} of ${ranking.scored.length} scored loops matter${capped ? `; the top ${LIST_TOP} are shown` : ''}`
                    : `No loop stands out in this run; all ${ranking.scored.length} are listed`}
              </span>
              {listedMatters.map(entry => <LoopRow key={entry.loop.id} entry={entry} scored />)}
              {!filtering && shownMatters.length > LIST_TOP && (
                <GroupToggle testId="dominance-more-toggle" open={showAll} onToggle={() => setShowAll(v => !v)} d={d}>
                  {showAll ? `Show the top ${LIST_TOP} only` : `${shownMatters.length - LIST_TOP} more loop${shownMatters.length - LIST_TOP === 1 ? '' : 's'} that matter`}
                </GroupToggle>
              )}
              {filtering && shownMatters.length === 0 && shownMinor.length === 0 && (
                <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>No loops match.</span>
              )}
              {(shownMinor.length > 0 || (!filtering && (notListed > 0 || dom.enumerationTruncated))) && (
                <GroupToggle testId="dominance-minor-toggle" open={showMinor} onToggle={() => setShowMinor(v => !v)} d={d}>
                  {[
                    shownMinor.length > 0 && `${shownMinor.length} minor loop${shownMinor.length === 1 ? '' : 's'}`,
                    !filtering && notListed > 0 && `${notListed.toLocaleString()} not listed`,
                    !filtering && !notListed && dom.enumerationTruncated && 'more not listed',
                  ].filter(Boolean).join(' · ')}
                  {' — counted under “Other”'}
                </GroupToggle>
              )}
              {showMinor && shownMinor.map(entry => <LoopRow key={entry.loop.id} entry={entry} scored />)}
              {showMinor && !filtering && (notListed > 0 || dom.enumerationTruncated) && (
                <div data-testid="dominance-not-shown" style={{ fontSize: t.fontSize.xs, color: d.textMuted, padding: '4px 8px' }}>
                  {notListed > 0 && `${notListed.toLocaleString()} of ${dom.totalLoops.toLocaleString()} loops aren’t listed (the lowest ranked). `}
                  {dom.enumerationTruncated && 'This model has more loops than can be listed, so the shares leave out the rest.'}
                </div>
              )}
              {ranking.unscored.length > 0 && (
                <GroupToggle testId="dominance-unscored-toggle" open={showUnscored} onToggle={() => setShowUnscored(v => !v)} d={d}>
                  {`${ranking.unscored.length} loop${ranking.unscored.length === 1 ? '' : 's'} can’t be scored`}
                </GroupToggle>
              )}
              {ranking.unscored.length > 0 && showUnscored && (
                <div data-testid="dominance-unscored" style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <p style={{ margin: '4px 8px', fontSize: t.fontSize.xs, color: d.textMuted }}>
                    These loops can’t be scored from a finished run, but may still matter. To judge one, try Sensitivity on a number in it, or a scenario that cuts it.
                  </p>
                  {ranking.unscored.map(entry => <LoopRow key={entry.loop.id} entry={entry} scored={false} />)}
                </div>
              )}
            </div>

            {selected && (
              <div ref={diagramSection} data-testid="dominance-diagram-section">
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: t.space.sm }}>
                  <span style={{ ...sectionLabel, flex: '1 1 220px', minWidth: 0, overflowWrap: 'anywhere' }}>{`On the diagram: ${loopNameWithCode(nameOf(selected), selected.label || selected.id)}`}</span>
                  <button type="button" onClick={() => setShowDiagram(v => !v)} style={{ border: 'none', background: 'none', color: d.accent, cursor: 'pointer', fontSize: t.fontSize.xs }}>
                    {showDiagram ? 'Hide' : 'Show'}
                  </button>
                  {showDiagram && <button type="button" onClick={() => setOnItsOwn(v => !v)} aria-pressed={onItsOwn}
                    style={{ border: 'none', background: 'none', color: d.accent, cursor: 'pointer', fontSize: t.fontSize.xs }}>
                    {onItsOwn ? 'Show on the diagram' : 'Explore loop'}
                  </button>}
                  <button type="button" onClick={() => {
                    const trigger = [...(loopList.current?.parentElement?.querySelectorAll('[data-loop-id]') || [])]
                      .find(row => row.dataset.loopId === selectedLoopTrigger.current?.dataset.loopId);
                    if (trigger?.isConnected) { trigger.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }); trigger.focus({ preventScroll: true }); }
                    else loopList.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
                  }} style={{ border: 'none', background: 'none', color: d.accent, cursor: 'pointer', fontSize: t.fontSize.xs }}>Back to loops</button>
                </div>
                {showDiagram && (
                  <ResizableDominanceCanvas palette={d}>
                    {onItsOwn
                      ? <FocusedDependencyView key={designLoop.stableId} model={model} palette={d} loops={[designLoop]}
                          targetId={soloTarget || loopTargetId(designLoop)} selectedId={soloSelectedId}
                          onSelect={id => setSoloSelectedId(id)} onRefocus={setSoloTarget} onExit={() => setOnItsOwn(false)} />
                      : <VisualDesigner model={model} readOnly minHeight={0} highlightLoopId={selected.baseStableId || selected.stableId} highlightLoopNodeIds={selected.baseNodeIds || selected.nodeIds} />}
                  </ResizableDominanceCanvas>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
