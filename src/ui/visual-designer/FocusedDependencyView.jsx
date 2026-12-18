import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlow, Background, Controls, MarkerType, Position, ViewportPortal, BaseEdge, useInternalNode } from '@xyflow/react';
import { buildFocusedDependencyGraph, buildFocusedInfluenceIndex, buildFocusedInfluenceGraph, buildFocusedBothGraph, buildFocusedSubModelGraph, buildSubModelBoundaryGraph } from './focusedDependencyGraph.js';
import { layoutFocusedDependencies, layoutSubModelBoundary, layoutLoopRing, loopArcPath, feedbackLensPath } from './focusedDependencyLayout.js';
import { buildFocusedLoopGraph, isLoopTargetId, stableIdOfTarget, loopTargetId, loopsThroughVariable, loopsSharingStep, loopChoiceLabel } from './focusedLoopGraph.js';
import { useLoopRankingInfo } from './loopRankingContext.js';
import { loopTypeWords } from '../../engine/loopDominanceSummary.js';
import { useMediaQuery } from '../shared/useMediaQuery.js';
import { defaultFocusArrangement } from './focusedDependencyOrdering.js';
import { collapseBoundaryGroups, groupKey, EXPANDED_GROUP_CAP } from './boundaryGroups.js';
import FocusViewExport from './panels/FocusViewExport.jsx';
import t from '../shared/tokens.js';
import { IconKindStock, IconKindFlow, IconKindAux, IconKindConstant, IconTrendingUp, IconInfo, IconX, IconListLocate } from '../shared/Icon.jsx';

// Match the Variable Explorer's SD glyphs, with text so type never depends on colour.
const HANDLE_POSITIONS = { top: Position.Top, right: Position.Right, bottom: Position.Bottom, left: Position.Left };
const VARIABLE_NODE_KINDS = new Set(['stock', 'flow', 'auxiliary', 'constant', 'tableFunction']);

// A step round a loop, drawn as an arc that bows away from the ring's centre
// (see loopArcPath), so the links of a short loop read as one loop rather than
// as straight lines between boxes.
function LoopArcEdge({ id, sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, label, labelStyle,
  labelShowBg, labelBgStyle, labelBgPadding, labelBgBorderRadius, style, markerEnd, interactionWidth }) {
  const { path, labelX, labelY } = loopArcPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  return <BaseEdge id={id} path={path} labelX={labelX} labelY={labelY} label={label} labelStyle={labelStyle}
    labelShowBg={labelShowBg} labelBgStyle={labelBgStyle} labelBgPadding={labelBgPadding}
    labelBgBorderRadius={labelBgBorderRadius} style={style} markerEnd={markerEnd} interactionWidth={interactionWidth} />;
}
// A link between the focused variable and a partner in the both-ways row,
// drawn from box to box rather than handle to handle (see feedbackLensPath).
function FeedbackLensEdge({ id, source, target, label, labelStyle, labelShowBg, labelBgStyle, labelBgPadding, labelBgBorderRadius,
  style, markerEnd, interactionWidth }) {
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);
  if (!sourceNode || !targetNode) return null;
  const { path, labelX, labelY } = feedbackLensPath(nodeBox(sourceNode), nodeBox(targetNode));
  return <BaseEdge id={id} path={path} labelX={labelX} labelY={labelY} label={label} labelStyle={labelStyle}
    labelShowBg={labelShowBg} labelBgStyle={labelBgStyle} labelBgPadding={labelBgPadding}
    labelBgBorderRadius={labelBgBorderRadius} style={style} markerEnd={markerEnd} interactionWidth={interactionWidth} />;
}
function nodeBox(node) {
  return {
    ...node.internals.positionAbsolute,
    width: node.measured?.width ?? node.width ?? node.style?.width ?? 0,
    height: node.measured?.height ?? node.height ?? node.style?.height ?? 0,
  };
}
const EDGE_TYPES = { loopArc: LoopArcEdge, feedbackLens: FeedbackLensEdge };

const NODE_TYPES = {
  stock: { label: 'Stock', Icon: IconKindStock, colorKey: 'sdStock' },
  flow: { label: 'Flow', Icon: IconKindFlow, colorKey: 'sdFlow' },
  auxiliary: { label: 'Auxiliary', Icon: IconKindAux, colorKey: 'sdAux' },
  constant: { label: 'Constant', Icon: IconKindConstant, colorKey: 'sdConstant' },
  tableFunction: { label: 'Table Function', Icon: IconTrendingUp, colorKey: 'sdTable' },
  subModel: { label: 'Sub-model', Icon: IconKindAux, colorKey: 'sdAux' },
  group: { label: 'Group', Icon: IconKindAux, colorKey: 'sdConstant' },
  more: { label: 'Hidden', Icon: IconKindAux, colorKey: 'sdConstant' },
};

// A separate, temporary Flow store keeps layout and viewport changes away from
// the authoring canvas. No change handlers here can write back to the model.
// `loops`: loops the view may be asked to show by id (`loop:<stableId>`), as
// the canvas lists them. A loop id the list doesn't hold resolves from those
// the view has already shown, so Back still finds it.
// `canOpenLinks`: false where there is no inspector to set a sign in (Run →
// Dominance), so the view doesn't invite it.
export default function FocusedDependencyView({ model, targetId, subModelId, selectedId, onSelect, onRefocus, onExit, palette, loops = [], canOpenLinks = true, onShowInExplorer = null }) {
  const [history, setHistory] = useState([]);
  const shownLoops = useRef(new Map());
  const resolveLoop = useCallback(id => {
    const stableId = stableIdOfTarget(id);
    const loop = loops.find(item => item.stableId === stableId) || shownLoops.current.get(stableId);
    if (loop) shownLoops.current.set(stableId, loop);
    return loop || null;
  }, [loops]);
  const rememberLoop = useCallback(loop => { shownLoops.current.set(loop.stableId, loop); }, []);
  // Loops ranked by the last run, where Design has one; else none.
  const ranking = useLoopRankingInfo();
  const rankedLoops = useMemo(() => ranking?.status === 'ready' && !ranking.tooComplex
    ? [...(ranking.byStableId?.values() || [])].sort((a, b) => a.order - b.order) : [], [ranking]);
  const [restored, setRestored] = useState(null);
  // Elements open on both sides: left = what it depends on, right = what it
  // influences. The sub-model boundary and loop views ignore this.
  const [direction, setDirection] = useState('both');
  const boundaryView = !!subModelId && targetId === subModelId;
  const loopTarget = isLoopTargetId(targetId);
  const needsInfluences = !boundaryView && !loopTarget && (direction === 'both' || direction === 'influences');
  const [influenceIndex, setInfluenceIndex] = useState(null);
  const indexCache = useRef(null);
  const subModelIndex = useMemo(() => subModelId ? buildFocusedInfluenceIndex(model) : null, [model, subModelId]);
  const variableCount = [model.stocks, model.flows, model.auxiliaries, model.constants, model.tableFunctions]
    .reduce((count, list) => count + (list?.length || 0), 0);
  // Small models build the reverse index during render: the pass is cheap and
  // there is no flash of a loading state. Large ones defer it (below).
  const smallModel = variableCount <= 300;
  const syncIndex = useMemo(
    () => (needsInfluences && smallModel ? buildFocusedInfluenceIndex(model) : null),
    [model, needsInfluences, smallModel],
  );
  const cachedIndex = indexCache.current?.model === model ? indexCache.current.index : null;
  const index = influenceIndex || subModelIndex || cachedIndex || syncIndex;
  // The reverse index is a pass over every variable, so on a large model build
  // it after the first paint and show a brief state rather than blocking the
  // focus view.
  useEffect(() => {
    if (!needsInfluences) return undefined;
    const ready = subModelIndex || (indexCache.current?.model === model ? indexCache.current.index : null) || syncIndex;
    if (ready) {
      setInfluenceIndex(ready);
      return undefined;
    }
    setInfluenceIndex(null);
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      const built = buildFocusedInfluenceIndex(model);
      indexCache.current = { model, index: built };
      setInfluenceIndex(built);
    }, 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [model, needsInfluences, subModelIndex, syncIndex]);
  // Every new element target starts on Both, including Refocus and Back.
  useEffect(() => {
    if (!boundaryView && !loopTarget) setDirection('both');
  }, [targetId, subModelId, boundaryView, loopTarget]);
  const buildGraph = useCallback((id, expandedIds = [], mode = direction, shown = {}) => isLoopTargetId(id)
    ? buildFocusedLoopGraph(model, resolveLoop(id)) : id === subModelId
    ? buildSubModelBoundaryGraph(model, subModelId, subModelIndex) : mode === 'both'
    ? (index ? buildFocusedBothGraph(model, id, expandedIds, {
      index,
      shownIn: shownWithPrefix(shown, 'in:'),
      shownOut: shownWithPrefix(shown, 'out:'),
    }) : null)
    : mode === 'influences'
    ? (index ? buildFocusedInfluenceGraph(index, id, expandedIds, { shown }) : null)
    : buildFocusedDependencyGraph(model, id, expandedIds, { shown }), [model, direction, index, subModelId, subModelIndex, resolveLoop]);
  // Resolve against the live model: a deleted variable is no longer a destination.
  const variables = [model.stocks, model.flows, model.auxiliaries, model.constants, model.tableFunctions, model.subModels].flatMap(items => items || []);
  const targetName = id => isLoopTargetId(id) ? buildFocusedLoopGraph(model, resolveLoop(id))?.label
    : variables.find(variable => variable.id === id)?.name;
  const previousIndex = history.findLastIndex(entry => !!targetName(entry.targetId));
  const previous = history[previousIndex];
  const previousName = previous ? targetName(previous.targetId) : null;
  if (needsInfluences && !index) {
    return <FocusPreparing name={targetName(targetId)} onShowDependencies={() => setDirection('dependencies')}
      onExit={onExit} palette={palette} />;
  }
  return <DependencyDiagram key={`${targetId}:${direction}`} {...{ model, targetId, selectedId, onSelect, onExit, palette, direction, buildGraph, rememberLoop, rankedLoops, canOpenLinks, knownLoops: loops, onShowInExplorer }}
    restored={restored} previousName={previousName}
    onDirectionChange={mode => {
      setRestored(null);
      setDirection(mode);
    }}
    onRefocus={(id, snapshot) => {
      setHistory(entries => [...entries, snapshot]);
      setRestored(null);
      onRefocus(id);
    }}
    onBack={() => {
      if (!previous) return;
      const graph = buildGraph(previous.targetId, previous.expandedIds, previous.direction);
      const selection = graph.nodes.find(node => node.id === previous.selectedId) || graph.nodes.find(node => node.id === previous.targetId);
      setHistory(history.slice(0, previousIndex));
      setRestored(previous);
      // Back restores the target, expansions and arrangement, but an element
      // always returns to Both (the default for every new element view).
      setDirection('both');
      onRefocus(previous.targetId);
      if (selection) onSelect(selection.id, selection.kind);
    }} />;
}

function DependencyDiagram({ model, targetId, selectedId, onSelect, onRefocus, onExit, palette, restored, previousName, onBack, direction, onDirectionChange, buildGraph, rememberLoop, rankedLoops, canOpenLinks, knownLoops, onShowInExplorer }) {
  const exitButton = useRef(null);
  const diagramRoot = useRef(null);
  useEffect(() => { exitButton.current?.focus(); }, []);
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  const [expandedIds, setExpandedIds] = useState(() => restored?.expandedIds || []);
  // How many inputs or outputs each expanded variable shows; "Show N more" adds to it.
  const [shownCounts, setShownCounts] = useState(() => restored?.shownCounts || {});
  const restoreViewport = useRef(restored?.viewport);
  const [flow, setFlow] = useState(null);
  const toggleExpanded = id => setExpandedIds(ids => ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id]);
  const graph = useMemo(() => buildGraph(targetId, expandedIds, direction, shownCounts),
    [buildGraph, targetId, expandedIds, direction, shownCounts]);
  const [arrangeBy, setArrangeBy] = useState(() => restored?.arrangeBy ?? defaultFocusArrangement(graph));
  // Boundary view only: which home sub-model groups are collapsed, and how
  // many members an expanded one shows. Groups only exist arranged by sub-model.
  const [groupState, setGroupState] = useState(() => restored?.groupState || {});
  const shown = useMemo(() => arrangeBy === 'sub-model' ? collapseBoundaryGroups(graph, model, groupState) : graph,
    [graph, model, groupState, arrangeBy]);
  const setGroup = (key, change) => setGroupState(state => ({ ...state, [key]: { shown: EXPANDED_GROUP_CAP, ...state[key], ...change } }));
  // A depth-limited node is only potentially expandable. Check its immediate
  // inputs before offering a control (e.g. a flow with equation "1" is a leaf).
  const expandableIds = useMemo(() => new Set((graph?.nodes || [])
    .filter(node => node.id !== targetId && node.expandable)
    .filter(node => {
      if (direction !== 'both') return buildGraph(node.id)?.edges.length > 0;
      const side = node.focusSide;
      if ((side === 'upstream' || side === 'both') && buildGraph(node.id, [], 'dependencies')?.edges?.length > 0) return true;
      return (side === 'downstream' || side === 'both') && buildGraph(node.id, [], 'influences')?.edges?.length > 0;
    })
    .map(node => node.id)), [graph, buildGraph, targetId, direction]);
  // Forget branches removed by collapse or edits, including disconnected cycles.
  // Shared nodes remain expanded while any visible branch still reaches them.
  useEffect(() => {
    const valid = new Set(graph?.nodes.filter(node => node.expandable).map(node => node.id));
    setExpandedIds(ids => ids.every(id => valid.has(id)) ? ids : ids.filter(id => valid.has(id)));
  }, [graph]);
  const loopView = graph?.direction === 'loop';
  const bothView = graph?.direction === 'both';
  const layout = useMemo(() => shown?.direction === 'loop' ? layoutLoopRing(shown, { compact: isMobile })
    : shown?.direction === 'boundary'
    ? layoutSubModelBoundary(shown, { arrangeBy, model })
    : layoutFocusedDependencies(shown, { arrangeBy, model }), [shown, arrangeBy, model, isMobile]);
  useEffect(() => {
    if (!flow) return;
    const frame = requestAnimationFrame(() => {
      if (restoreViewport.current) {
        flow.setViewport(restoreViewport.current);
        restoreViewport.current = null;
      } else flow.fitView({ padding: isMobile && layout?.arcs ? 0.06 : 0.2 });
    });
    return () => cancelAnimationFrame(frame);
  }, [flow, layout]);
  const nodes = useMemo(() => (shown?.nodes || []).map(node => {
    const { label, Icon, colorKey } = NODE_TYPES[node.kind];
    const colors = palette[colorKey];
    if (node.kind === 'group' || node.kind === 'more') return {
      id: node.id, position: layout.positions[node.id],
      sourcePosition: Position.Right, targetPosition: Position.Left, selectable: false,
      data: { kind: node.kind, groupKey: node.groupKey, anchorId: node.anchorId, label: <span>
        <strong title={node.name} style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{node.shortName ?? node.name}</strong>
        {/* A dependency "more" node is the whole control; its click is handled on the node. */}
        {!node.anchorId && <button type="button" className="nodrag nopan" data-html2canvas-ignore
          aria-label={node.kind === 'group' ? `Expand ${node.name}` : `${node.name} of ${node.hidden} hidden`}
          onClick={event => { event.stopPropagation(); openGroupNode(node); }}
          style={{ marginTop: t.space.xs, padding: `0 ${t.space.sm}`, borderRadius: t.radius.sm, border: `1px solid ${colors.border}`,
            background: colors.fill, color: palette.text, cursor: 'pointer', fontSize: t.fontSize.xs }}>
          {node.kind === 'group' ? 'Expand' : 'Show'}
        </button>}
      </span> },
      style: { width: layout.nodeWidth, height: layout.nodeHeight, background: colors.fill, color: palette.text,
        borderColor: colors.border, borderStyle: 'dashed', cursor: 'pointer' },
    };
    // A feedback partner sits under the sub-model, which sends from its right
    // side and receives on its left. With the usual left-in, right-out handles
    // the two edges leave sideways and cross in an X through the diagram.
    // Turned round (in on the right, out on the left), the edges form one loop:
    // down the right side into the partner, back up the left into the sub-model.
    // In the element Both view the partner's links with the target are lenses
    // (below), which need no turned handles; its other links read left to right.
    const feedback = !bothView && layout.feedbackIds?.includes(node.id);
    // In a loop each node faces its neighbours round the ring.
    const turned = layout.handles?.[node.id];
    const expandWord = direction === 'both'
      ? node.focusSide === 'both' ? 'dependencies and influences'
        : node.focusSide === 'downstream' ? 'influences' : 'dependencies'
      : direction;
    return {
    id: node.id,
    position: layout.positions[node.id],
    sourcePosition: turned ? HANDLE_POSITIONS[turned.source] : feedback ? Position.Left : Position.Right,
    targetPosition: turned ? HANDLE_POSITIONS[turned.target] : feedback ? Position.Right : Position.Left,
    selected: node.id === selectedId,
    data: { label: <span>
      <strong title={node.name} style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{node.name}</strong>
      {node.outsideSubModel && <small>Outside sub-model</small>}
      <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: t.space.xs, fontSize: t.fontSize.xs, color: colors.text }}>
        <Icon size={13} />{label}
      </span>
      {expandableIds.has(node.id) && node.expandable !== false && <button type="button" className="nodrag nopan" data-html2canvas-ignore
        aria-label={`${expandedIds.includes(node.id) ? 'Collapse' : 'Expand'} ${expandWord} of ${node.name}`}
        aria-expanded={expandedIds.includes(node.id)}
        title={`${expandedIds.includes(node.id) ? 'Collapse' : 'Expand'} ${expandWord} of ${node.name}`}
        onClick={event => { event.stopPropagation(); toggleExpanded(node.id); }}
        style={{ position: 'absolute', right: 4, bottom: 4, width: 22, height: 22,
          padding: 0, borderRadius: t.radius.sm, border: `1px solid ${colors.border}`,
          background: colors.fill, color: palette.text, cursor: 'pointer', fontSize: t.fontSize.md }}>
        {expandedIds.includes(node.id) ? '−' : '+'}
      </button>}
    </span>, kind: node.kind },
    style: { width: layout.nodeWidth, height: layout.nodeHeight,
      background: colors.fill, color: palette.text, borderColor: colors.border,
      // Match Design's selection ring without replacing the variable's colours.
      '--xy-node-boxshadow-selected': `0 0 0 2px ${colors.border}, 0 0 12px ${colors.border}44` },
    };
  }), [shown, layout, selectedId, palette, expandedIds, expandableIds, direction, bothView]);
  // Keyed by content, so changing the arrangement keeps the same edge objects.
  const feedbackKey = layout?.feedbackIds?.join('\n') ?? '';
  const closingEdgeId = layout?.closingEdgeId ?? null;
  const arcs = Boolean(layout?.arcs);
  const edges = useMemo(() => {
    const feedbackIds = new Set(feedbackKey ? feedbackKey.split('\n') : []);
    // A link between the target and a partner below it in the Both view.
    const lens = edge => bothView && (
      (edge.source === targetId && feedbackIds.has(edge.target)) || (edge.target === targetId && feedbackIds.has(edge.source)));
    // Both view: the target's links with a partner below are lenses, and the
    // rest read left to right as plain curves.
    const shape = edge => lens(edge)
      ? { type: 'feedbackLens' }
      : bothView ? { type: 'default' }
      // The column layout's last step runs back up beside the column.
      : edge.id === closingEdgeId ? { type: 'smoothstep', pathOptions: { offset: 36, borderRadius: 18 } }
      // A curve between handles stacked one above the other has no sideways pull
      // and draws as a straight line over the side columns; a stepped edge steps
      // out from the sub-model's side, runs down and comes back in.
      : feedbackIds.has(edge.source) || feedbackIds.has(edge.target)
      ? { type: 'smoothstep', pathOptions: { offset: 36, borderRadius: 18 } }
      : { type: arcs ? 'loopArc' : 'default' };
    return (shown?.edges || []).map(edge => ({
    ...edge,
    ...shape(edge),
    label: [edge.type === 'inflow' ? '+ inflow' : edge.type === 'outflow' ? '− outflow' :
      edge.type === 'initial-condition' ? 'initial condition' :
      edge.polarity === '+' ? '+ raises' : edge.polarity === '-' ? '− lowers' : '',
      // On a phone the box gaps are narrow, so the long note shrinks to a "?"
      // (the dotted line and the header already say the sign is unchecked).
      edge.unchecked ? (isMobile && loopView ? '?' : edge.polarity ? 'sign not checked' : '? sign not checked') : '',
      edge.type === 'group' ? `${edge.variables} variables` : edge.memberLinks > 1 ? `${edge.memberLinks} members` : '',
      edge.cycle ? 'feedback' : ''].filter(Boolean).join(' · ') || undefined,
    ...(edge.cycle ? { style: { stroke: palette.accent, strokeDasharray: '5 3' } } : {}),
    ...(edge.unchecked ? { style: { stroke: palette.warning ?? palette.accent, strokeDasharray: '2 3' } } : {}),
    markerEnd: { type: MarkerType.ArrowClosed },
    }));
  }, [shown, palette, feedbackKey, closingEdgeId, arcs, bothView, targetId, isMobile, loopView]);
  // Labelled outlines for the boundary view's per-sub-model blocks. They are
  // drawn in flow coordinates, not as nodes, so they can't be selected or
  // refocused and the graph's node list stays the model's variables.
  const groupBlocks = useMemo(() => (layout?.groups || []).map(group => {
    const name = group.groupId == null ? 'No sub-model'
      : (model.subModels || model.sectors || []).find(item => item.id === group.groupId)?.name || group.groupId;
    const key = groupKey(group.side, group.groupId);
    const info = shown?.groups?.find(item => item.key === key);
    // Offer to fold a group back up when it is open and more than one variable.
    const collapsible = !group.continued && info?.members.length > 1 &&
      (groupState[key] ? groupState[key].expanded : !info.collapsedByDefault);
    return { ...group, key, collapsible, name, label: `${name}${group.continued ? ' (cont.)' : ''} · ${group.count}` };
  }), [layout, model, shown, groupState]);
  function openGroupNode(node) {
    if (node.anchorId) {
      const key = node.moreDirection ? `${node.moreDirection}:${node.anchorId}` : node.anchorId;
      setShownCounts(counts => ({ ...counts, [key]: (counts[key] ?? EXPANDED_GROUP_CAP) + EXPANDED_GROUP_CAP }));
    } else if (node.kind === 'group') setGroup(node.groupKey, { expanded: true });
    else setGroup(node.groupKey, { expanded: true, shown: (groupState[node.groupKey]?.shown ?? EXPANDED_GROUP_CAP) + EXPANDED_GROUP_CAP });
  }
  const target = graph?.nodes.find(node => node.id === targetId);
  // The link last picked in a loop, for "Also in".
  const [chosenStep, setChosenStep] = useState(null);
  const snapshot = () => ({ targetId, selectedId, expandedIds, shownCounts, direction, arrangeBy, groupState, viewport: flow?.getViewport() });
  function openLoop(loop) {
    rememberLoop(loop);
    onRefocus(loopTargetId(loop), snapshot());
  }
  // A variable's view offers the loops through it: those that matter most
  // in the last run first, then the shortest. Not for a sub-model.
  const throughLoops = useMemo(() => !loopView && graph?.direction !== 'boundary' && target && target.kind !== 'constant'
    ? loopsThroughVariable(model, targetId, rankedLoops, undefined, knownLoops) : null, [loopView, graph, target, model, targetId, rankedLoops, knownLoops]);
  const alsoIn = useMemo(() => loopView && chosenStep
    ? loopsSharingStep(model, chosenStep, graph.loop, rankedLoops, knownLoops) : null, [loopView, chosenStep, model, graph, rankedLoops, knownLoops]);
  // A drawn link opens in the inspector, where its sign is set or confirmed;
  // a step with no drawn arrow opens the variable whose equation reads it.
  function selectLink(edge) {
    setChosenStep(edge.source && edge.target ? { source: edge.source, target: edge.target } : null);
    if (!canOpenLinks) return;
    if (edge.causalLinkId) onSelect(edge.causalLinkId, 'causalLink');
    else {
      const reader = graph?.nodes.find(node => node.id === edge.target);
      if (reader) onSelect(reader.id, reader.kind);
    }
  }
  const selected = graph?.nodes.find(node => node.id === selectedId);
  const explorerTarget = (selected && VARIABLE_NODE_KINDS.has(selected.kind) ? selected : null)
    || (target && VARIABLE_NODE_KINDS.has(target.kind) ? target : null);
  const { buttonStyle, iconButtonStyle, headerStyle, titleStyle } = headerStyles(palette);
  const directionName = direction === 'both' ? 'Dependencies and influences'
    : direction === 'influences' ? 'Influences' : 'Dependencies';
  // The header is one compact row: the name, then the controls, with the
  // view's own actions as icons on the right. The full title and the
  // reading guide are tooltips, not a line of text.
  const fullTitle = graph?.label || `${directionName} of ${target?.name || 'variable'}`;
  const shortTitle = graph?.label || target?.name || 'variable';
  const legend = !graph ? '' : [graph.label ? 'Members and boundary relationships.'
    : direction === 'both' ? 'Left: what it depends on. Right: what it influences.'
    : direction === 'influences' ? 'Directly influenced variables.' : 'Upstream dependencies.',
  graph.edges.some(edge => edge.cycle) ? 'Dashed edges show feedback.' : ''].filter(Boolean).join(' ');

  return (
    <section aria-label="Dependency view" onKeyDown={event => event.stopPropagation()}
      style={{ position: 'absolute', inset: 0, background: palette.bg, color: palette.text, display: 'flex', flexDirection: 'column' }}>
      <div data-testid="focus-header" style={headerStyle}>
        {previousName && <button type="button" style={buttonStyle} onClick={onBack}
          title={`Back to ${previousName}`}>← Back</button>}
        <strong title={fullTitle} style={titleStyle}>{shortTitle}</strong>
        {loopView && <LoopTypeChip loop={graph.loop} palette={palette} />}
        {!loopView && graph?.direction !== 'boundary' && (
          <select aria-label="Exploration direction" title="Exploration direction" value={direction} style={{ ...buttonStyle, width: 136 }} disabled={!!graph?.label}
            onChange={event => onDirectionChange(event.target.value)}>
            <option value="both">Both</option>
            <option value="dependencies">Dependencies only</option>
            <option value="influences">Influences only</option>
          </select>
        )}
        {!loopView && <select aria-label="Arrange by" title="Arrange by" value={arrangeBy} style={buttonStyle}
          onChange={event => setArrangeBy(event.target.value)}>
          <option value="relationship">By relationship</option>
          <option value="sub-model">By sub-model</option>
          <option value="alphabetical">Alphabetical</option>
        </select>}
        {!loopView && legend && <span role="img" tabIndex={0} aria-label={legend} title={legend}
          style={{ display: 'inline-flex', color: palette.textMuted, cursor: 'help' }}><IconInfo size={16} /></span>}
        {selected && selected.id !== targetId && <>
          {/* The selected box is highlighted, so the buttons need not repeat its name. */}
          {expandableIds.has(selected.id) && (() => {
            const label = `${expandedIds.includes(selected.id) ? 'Collapse' : 'Expand'} ${selected.name}`;
            return <button type="button" style={buttonStyle} aria-label={label} title={label}
              onClick={() => toggleExpanded(selected.id)}>{expandedIds.includes(selected.id) ? 'Collapse' : 'Expand'}</button>;
          })()}
          <button type="button" style={buttonStyle} aria-label={`Refocus on ${selected.name}`} title={`Refocus on ${selected.name}`}
            onClick={() => onRefocus(selected.id, snapshot())}>Refocus</button>
        </>}
        {throughLoops?.loops.length > 0 && (
          <select aria-label={`Loops through ${target.name}`} title={`Loops through ${target.name}`} value="" style={{ ...buttonStyle, width: 112 }}
            onChange={event => {
              const loop = throughLoops.loops.find(item => item.stableId === event.target.value);
              if (loop) openLoop(loop);
            }}>
            <option value="" disabled>{`Loops (${throughLoops.loops.length}${throughLoops.more ? '+' : ''})`}</option>
            {throughLoops.loops.map(loop => <option key={loop.stableId} value={loop.stableId}>{loopChoiceLabel(model, loop)}</option>)}
            {throughLoops.more && <option value="more" disabled>More in Model → Loops</option>}
          </select>
        )}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: t.space.xs, alignItems: 'center' }}>
          {onShowInExplorer && explorerTarget && (
            <button type="button" style={iconButtonStyle} aria-label="Show in Explorer" title={`Show ${explorerTarget.name} in Explorer`}
              onClick={() => onShowInExplorer(explorerTarget.id, explorerTarget.kind)}><IconListLocate size={16} /></button>
          )}
          <FocusViewExport canvasRoot={diagramRoot} modelName={model.name} targetName={loopView ? graph.name : graph?.label || target?.name || 'variable'}
            direction={loopView ? 'loop' : graph?.direction === 'boundary' ? 'boundary' : direction} arrangeBy={arrangeBy} palette={palette} buttonStyle={iconButtonStyle} />
          <button ref={exitButton} type="button" onClick={onExit} aria-label="Exit dependency view" title="Exit dependency view"
            style={iconButtonStyle}><IconX size={16} /></button>
        </div>
      </div>
      {loopView && <LoopSummary graph={graph} isMobile={isMobile} palette={palette} onSelectLink={selectLink} canOpenLinks={canOpenLinks}
        alsoIn={alsoIn} step={chosenStep} onOpenLoop={openLoop} />}
      {graph?.warnings.some(warning => warning.type !== 'truncated') && (
        <div role="status" style={{ padding: t.space.md }}>
          {graph.warnings.filter(warning => warning.type !== 'truncated').map((warning, i) => (
            <div key={i}>{warning.message}</div>
          ))}
        </div>
      )}
      <div ref={diagramRoot} style={{ flex: 1, minHeight: 0 }}>
        <ReactFlow nodes={nodes} edges={edges} edgeTypes={EDGE_TYPES} fitView={!restored?.viewport} fitViewOptions={{ padding: 0.2 }} onInit={setFlow}
          // A long loop is wider than the default zoom-out allows to fit.
          minZoom={loopView ? 0.1 : undefined}
          nodesDraggable={false} nodesConnectable={false} edgesReconnectable={false}
          deleteKeyCode={null} onEdgeClick={loopView ? (_, edge) => selectLink(edge) : undefined} onNodeClick={(_, node) => {
            const extra = shown?.nodes.find(item => item.id === node.id && (item.kind === 'group' || item.kind === 'more'));
            if (extra) openGroupNode(extra);
            else onSelect(node.id, node.data.kind);
          }}>
          <Background />
          <Controls showInteractive={false} />
          {/* The loop's type in its middle, as a causal loop diagram marks it:
              the arrow turns the way the loop is read (clockwise). */}
          {loopView && layout?.centre && graph?.loop && <ViewportPortal>
            <div data-testid="loop-centre-marker" role="img" aria-label={`${loopTypeWords(graph.loop)} loop`}
              title={loopTypeWords(graph.loop)}
              style={{ position: 'absolute', left: 0, top: 0, transform: `translate(${layout.centre.x}px, ${layout.centre.y}px) translate(-50%, -50%)`,
                display: 'flex', alignItems: 'center', gap: 2, pointerEvents: 'none', color: palette.textMuted,
                fontSize: t.fontSize.lg, fontWeight: 600, whiteSpace: 'nowrap' }}>
              <span aria-hidden="true" style={{ fontSize: '1.6em', lineHeight: 1 }}>↻</span>
              <span aria-hidden="true">{graph.loop.type === 'R' ? 'R' : 'B'}{graph.loop.polarityUncertain ? '?' : ''}</span>
            </div>
          </ViewportPortal>}
          {groupBlocks.length > 0 && <ViewportPortal>
            {groupBlocks.map(group => (
              <div key={group.id} data-testid="boundary-group" role="group" aria-label={group.label}
                style={{ position: 'absolute', left: 0, top: 0, transform: `translate(${group.x}px, ${group.y}px)`,
                  width: group.width, height: group.height, boxSizing: 'border-box', pointerEvents: 'none',
                  border: `1px dashed ${palette.border}`, borderRadius: t.radius.md }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: t.space.xs, padding: `2px ${t.space.sm}`, fontSize: t.fontSize.xs, color: palette.textMuted }}>
                  <span title={group.label} style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{group.label}</span>
                  {group.collapsible && <button type="button" className="nodrag nopan" data-html2canvas-ignore
                    aria-label={`Collapse ${group.name}`} title={`Collapse ${group.name}`}
                    onClick={() => setGroup(group.key, { expanded: false, shown: EXPANDED_GROUP_CAP })}
                    style={{ pointerEvents: 'auto', padding: `0 ${t.space.xs}`, border: `1px solid ${palette.border}`, borderRadius: t.radius.sm,
                      background: palette.surfaceAlt, color: palette.text, cursor: 'pointer', fontSize: t.fontSize.xs, lineHeight: 1.2 }}>−</button>}
                </div>
              </div>
            ))}
          </ViewportPortal>}
        </ReactFlow>
      </div>
    </section>
  );
}

// The Both view keeps per-side "Show N more" counts: an upstream cap and a
// downstream cap can belong to the same anchor.
function shownWithPrefix(shown, prefix) {
  const out = {};
  for (const [key, value] of Object.entries(shown || {})) {
    if (key.startsWith(prefix)) out[key.slice(prefix.length)] = value;
  }
  return out;
}

// The reverse index is a pass over every variable, so the first focus on a
// large model paints this before building it. "Show dependencies only" is the
// escape hatch: it needs no reverse index.
function FocusPreparing({ name, onShowDependencies, onExit, palette }) {
  const { buttonStyle, iconButtonStyle, headerStyle, titleStyle } = headerStyles(palette);
  return <section aria-label="Dependency view" onKeyDown={event => event.stopPropagation()}
    style={{ position: 'absolute', inset: 0, background: palette.bg, color: palette.text, display: 'flex', flexDirection: 'column' }}>
    <div style={headerStyle}>
      <strong title={`Dependencies and influences of ${name || 'variable'}`} style={titleStyle}>{name || 'variable'}</strong>
      <span role="status">Building influences…</span>
      <button type="button" style={buttonStyle} onClick={onShowDependencies}>Show dependencies only</button>
      <div style={{ marginLeft: 'auto', display: 'flex' }}>
        <button type="button" style={iconButtonStyle} onClick={onExit} aria-label="Exit dependency view"
          title="Exit dependency view"><IconX size={16} /></button>
      </div>
    </div>
  </section>;
}

// One compact row of small controls, shared by the view and its loading state.
function headerStyles(palette) {
  const buttonStyle = { padding: `${t.space.xs} ${t.space.sm}`, fontSize: t.fontSize.sm, lineHeight: 1.2,
    background: palette.surfaceAlt, color: palette.text,
    border: `1px solid ${palette.border}`, borderRadius: t.radius.md, cursor: 'pointer' };
  const iconButtonStyle = { ...buttonStyle, padding: 0, width: 28, height: 28,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center' };
  const headerStyle = { padding: `${t.space.sm} ${t.space.md}`, display: 'flex', gap: t.space.sm,
    alignItems: 'center', flexWrap: 'wrap', borderBottom: `1px solid ${palette.border}` };
  const titleStyle = { fontSize: t.fontSize.md, maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
  return { buttonStyle, iconButtonStyle, headerStyle, titleStyle };
}

// The loop's type in the Loop Inspector's colours and words: "R3 · Reinforcing".
function LoopTypeChip({ loop, palette }) {
  const color = loop.type === 'R' ? palette.polarityPositive : palette.polarityNegative;
  const type = loop.type === 'R' ? 'Reinforcing' : 'Balancing';
  return <span data-testid="loop-type-chip" style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, color,
    padding: `2px ${t.space.sm}`, background: color + '18', borderRadius: t.radius.sm }}>
    {/\d/.test(loop.label || '') ? `${loop.label} · ${type}` : type}
  </span>;
}

// The header names the first few unchecked links, as the polarity warning
// does; the rest are dotted on the diagram and open from there.
const UNCHECKED_LISTED = 3;

// What the loop does, and any link whose sign nobody has checked, in the
// polarity warning's own words. On a phone only the first line is shown.
function LoopSummary({ graph, isMobile, palette, onSelectLink, canOpenLinks, alsoIn, step, onOpenLoop }) {
  const { loop, nodes, uncheckedLinks } = graph;
  const words = loopTypeWords(loop);
  const linkButton = { background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'inherit',
    textDecoration: 'underline', cursor: 'pointer', overflowWrap: 'anywhere' };
  return <div data-testid="loop-summary" style={{ padding: `0 ${t.space.md} ${t.space.sm}`, fontSize: t.fontSize.sm }}>
    <div>{`${words.charAt(0).toUpperCase()}${words.slice(1)} · ${nodes.length} variable${nodes.length === 1 ? '' : 's'}.`}
      {!isMobile && ' Follow the arrows round: no − links or an even number makes a loop reinforcing, an odd number makes it balancing.'}</div>
    {uncheckedLinks.length > 0 && <div style={{ color: palette.textMuted }}>
      {uncheckedLinks.length === 1 ? "1 link's sign isn't checked, drawn dotted: " : `${uncheckedLinks.length} links' signs aren't checked, drawn dotted: `}
      {uncheckedLinks.slice(0, UNCHECKED_LISTED).map((link, i) => <span key={link.id}>{i > 0 && ', '}
        {canOpenLinks ? <button type="button" style={linkButton} onClick={() => onSelectLink(link)}
          title={link.causalLinkId ? 'Open this arrow to check its sign' : 'No arrow is drawn: opens the variable whose equation reads it'}>
          {link.fromName} → {link.toName}</button> : `${link.fromName} → ${link.toName}`}</span>)}
      {uncheckedLinks.length > UNCHECKED_LISTED && ` and ${uncheckedLinks.length - UNCHECKED_LISTED} more`}
      {canOpenLinks ? `. Select ${uncheckedLinks.length === 1 ? 'it' : 'one'} to set or confirm its sign.` : '. Set or confirm signs in Design.'}
    </div>}
    {alsoIn && step && <div data-testid="loop-also-in" style={{ color: palette.textMuted }}>
      {`${nameIn(graph, step.source)} → ${nameIn(graph, step.target)} is `}
      {alsoIn.loops.length === 0 ? 'in no other loop.' : <>{'also in: '}
        {alsoIn.loops.slice(0, ALSO_IN_LISTED).map((loop, i) => <span key={loop.stableId}>{i > 0 && ', '}
          <button type="button" style={linkButton} onClick={() => onOpenLoop(loop)}>{alsoIn.nameOf(loop)}</button></span>)}
        {alsoIn.loops.length > ALSO_IN_LISTED || alsoIn.more
          ? ` and ${alsoIn.more ? 'more' : `${alsoIn.loops.length - ALSO_IN_LISTED} more`}` : ''}.</>}
    </div>}
  </div>;
}

const ALSO_IN_LISTED = 3;
const nameIn = (graph, id) => graph.nodes.find(node => node.id === id)?.name ?? id;
