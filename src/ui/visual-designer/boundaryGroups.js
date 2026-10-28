// Presentation-only collapsing for the sub-model boundary view. Outside
// neighbours that share a home sub-model and a side can be shown as one
// "N variables in X" node; an expanded group shows a capped number of members
// plus a "Show N more" node, so one busy neighbour can't flood the diagram.
// Nothing here changes the model or infers a relationship.

export const COLLAPSE_GROUP_OVER = 6;
export const COLLAPSE_SIDE_OVER = 12;
export const EXPANDED_GROUP_CAP = 8;

const compareText = (a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: 'base', numeric: true });

export const groupKey = (side, groupId) => `${side}:${groupId ?? ''}`;

// Groups per side, before any collapsing. Feedback partners (both feed and
// read the sub-model) stay as themselves in their own row.
export function boundaryGroups(graph, model) {
  const subModelId = graph.targetId;
  const membership = new Map([model.stocks, model.flows, model.auxiliaries, model.constants, model.tableFunctions]
    .flatMap(list => list || []).map(variable => [variable.id, variable.subModelId ?? variable.sectorId ?? null]));
  const subModels = new Map((model.subModels || model.sectors || []).map(item => [item.id, item]));
  const feeds = new Set(graph.edges.filter(e => e.target === subModelId).map(e => e.source));
  const reads = new Set(graph.edges.filter(e => e.source === subModelId).map(e => e.target));
  const sides = { upstream: new Map(), downstream: new Map() };
  for (const node of graph.nodes) {
    if (node.id === subModelId || (feeds.has(node.id) && reads.has(node.id))) continue;
    const side = feeds.has(node.id) ? 'upstream' : reads.has(node.id) ? 'downstream' : null;
    if (!side) continue;
    // A dangling membership reads as no sub-model, as in focusOrdering.
    const groupId = subModels.has(membership.get(node.id)) ? membership.get(node.id) : null;
    if (!sides[side].has(groupId)) sides[side].set(groupId, {
      key: groupKey(side, groupId), side, groupId, name: groupId == null ? 'No sub-model' : subModels.get(groupId).name || groupId, members: [],
    });
    sides[side].get(groupId).members.push(node);
  }
  const groups = [];
  for (const side of Object.values(sides)) {
    const total = [...side.values()].reduce((sum, group) => sum + group.members.length, 0);
    for (const group of side.values()) {
      group.members.sort((a, b) => compareText(a.name ?? a.id, b.name ?? b.id) || String(a.id).localeCompare(String(b.id)));
      group.collapsedByDefault = group.members.length > 1 &&
        (group.members.length > COLLAPSE_GROUP_OVER || total > COLLAPSE_SIDE_OVER);
      groups.push(group);
    }
  }
  return groups;
}

// state: { [groupKey]: { expanded: boolean, shown: number } }. A group with no
// entry follows its default. Returns a boundary graph with collapsed groups
// and hidden members replaced by group and "more" nodes.
export function collapseBoundaryGroups(graph, model, state = {}, { cap = EXPANDED_GROUP_CAP } = {}) {
  if (!graph || graph.direction !== 'boundary') return graph;
  const replaced = new Map(); // member id -> group node id, or null when hidden
  const extraNodes = [];
  const groups = boundaryGroups(graph, model);
  for (const group of groups) {
    const entry = state[group.key];
    const expanded = entry ? entry.expanded : !group.collapsedByDefault;
    const count = group.members.length;
    if (!expanded) {
      const id = `group:${group.key}`;
      for (const member of group.members) replaced.set(member.id, id);
      extraNodes.push({ id, kind: 'group', groupKey: group.key, name: `${count} variables in ${group.name}`, shortName: `${count} variables`,
        homeSubModelId: group.groupId, represents: count, outsideSubModel: true, expandable: false });
      continue;
    }
    const shown = Math.min(count, Math.max(cap, entry?.shown ?? cap));
    for (const member of group.members.slice(shown)) replaced.set(member.id, null);
    if (shown < count) extraNodes.push({ id: `more:${group.key}`, kind: 'more', groupKey: group.key,
      name: `Show ${Math.min(cap, count - shown)} more`, hidden: count - shown,
      homeSubModelId: group.groupId, represents: count - shown, sortLast: true, expandable: false });
  }
  if (!replaced.size) return { ...graph, groups };
  const merged = new Map();
  for (const edge of graph.edges) {
    const source = replaced.has(edge.source) ? replaced.get(edge.source) : edge.source;
    const target = replaced.has(edge.target) ? replaced.get(edge.target) : edge.target;
    if (source === null || target === null) continue;
    if (source === edge.source && target === edge.target) { merged.set(edge.id, edge); continue; }
    // One edge per collapsed group. It keeps a sign only when every member
    // link agrees, like several members sharing one outside variable.
    const id = JSON.stringify([source, target, 'group']);
    const links = edge.memberLinks ?? 1;
    const existing = merged.get(id);
    if (!existing) {
      merged.set(id, { id, source, target, type: 'group', memberLinks: links, variables: 1, cycle: !!edge.cycle,
        ...(edge.contributionSign !== undefined ? { contributionSign: edge.contributionSign } : {}),
        ...(edge.polarity ? { polarity: edge.polarity } : {}) });
    } else {
      existing.memberLinks += links;
      existing.variables++;
      existing.cycle ||= !!edge.cycle;
      if (existing.contributionSign !== edge.contributionSign) delete existing.contributionSign;
      if (existing.polarity !== edge.polarity) delete existing.polarity;
    }
  }
  return {
    ...graph, groups,
    nodes: [...graph.nodes.filter(node => !replaced.has(node.id)), ...extraNodes],
    edges: [...merged.values()],
  };
}
