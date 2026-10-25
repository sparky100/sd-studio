// Output sections, and which outputs a model shows.
//
// Two separate questions, kept in two fields:
//  - WHICH variables are outputs: experimentDefaults.outputVariables, the flat
//    list ticked in Run → Settings → Outputs. Nothing else decides this.
//  - HOW they are arranged: model.outputGroups, named ordered sections that a
//    modeller may author for the financial table, the CSV, the report and the
//    published page. A section only arranges; a variable in a section that is
//    not ticked is not shown.
//
// With no authored sections the arrangement is the model's sub-models: one
// section per sub-model that has ticked outputs, in sub-model order, then any
// output with no sub-model. So a model that has never been arranged reads the
// same everywhere, and nothing needs a second grouping to be kept in step.
//
// A group is { id, name, variableIds } stored at the top level of model_json.
// Section order is the array order; row order is the order inside variableIds.
// A variable belongs to at most one group. Older files have no outputGroups and
// read as sub-model sections; their flat output list is untouched.
//
// Pure — no React, no DB — so the engine, the UI and the MCP share it.

export const DEFAULT_OUTPUT_GROUP_ID = 'grp_outputs';
export const DEFAULT_OUTPUT_GROUP_NAME = 'Outputs';
export const UNGROUPED_SECTION_NAME = 'Other';
export const NO_SUB_MODEL_NAME = 'Not in a sub-model';

// The kinds the Run settings have always offered as outputs. Constants are
// excluded deliberately: they do not change over time, and a table of them
// is a settings list, not a report.
const OUTPUT_LISTS = ['stocks', 'flows', 'auxiliaries'];

function outputVariableIds(model) {
  const ids = new Set();
  for (const key of OUTPUT_LISTS) {
    for (const v of model?.[key] || []) {
      if (v?.id) ids.add(v.id);
    }
  }
  return ids;
}

// The ticked outputs, in the order the flat list holds them. Ids the model no
// longer has, and duplicates, are dropped.
export function tickedOutputIds(model) {
  const known = outputVariableIds(model);
  const seen = new Set();
  const out = [];
  // No list at all means nothing has been ticked yet, and everything shows, as
  // it always has (resultsSeries falls back the same way). An empty list shows
  // nothing.
  const flat = Array.isArray(model?.experimentDefaults?.outputVariables)
    ? model.experimentDefaults.outputVariables
    : [...known];
  for (const id of flat) {
    if (typeof id !== 'string' || !known.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

// The authored groups, sanitised: a stable id, a name, and ids that appear
// once across the whole set (first group wins). Unknown ids are KEPT here —
// this is what the model holds, and rewriting it on read would quietly change
// a file the user never edited.
export function normaliseOutputGroups(model) {
  return sanitiseGroups(Array.isArray(model?.outputGroups) ? model.outputGroups : []);
}

// The default arrangement: one section per sub-model that has ticked outputs,
// in sub-model order, then the outputs with no sub-model.
function subModelSections(model, ids) {
  const subs = model?.subModels || model?.sectors || [];
  const subOf = new Map();
  for (const key of [...OUTPUT_LISTS]) {
    for (const v of model?.[key] || []) subOf.set(v.id, v.subModelId ?? v.sectorId ?? null);
  }
  const groups = subs.map(s => ({ id: s.id, name: s.name || 'Untitled sub-model', variableIds: [] }));
  const index = new Map(groups.map(g => [g.id, g]));
  const rest = { id: null, name: NO_SUB_MODEL_NAME, variableIds: [] };
  for (const id of ids) (index.get(subOf.get(id)) || rest).variableIds.push(id);
  const out = groups.filter(g => g.variableIds.length > 0);
  if (rest.variableIds.length > 0) out.push(rest);
  if (out.length === 1 && subs.length === 0) out[0].name = DEFAULT_OUTPUT_GROUP_NAME;
  return out;
}

// What a surface renders, in order. With authored sections: those sections,
// keeping only ticked outputs (an empty section is kept, so it can be filled),
// then one trailing section for ticked outputs no section names. Otherwise the
// sub-model arrangement. Ids the model no longer has are never rendered.
export function buildOutputSections(model) {
  const ids = tickedOutputIds(model);
  if (!hasAuthoredSections(model)) return subModelSections(model, ids);
  const known = new Set(ids);
  const groups = normaliseOutputGroups(model).map(group => ({
    id: group.id,
    name: group.name,
    variableIds: group.variableIds.filter(id => known.has(id)),
  }));
  const covered = new Set(groups.flatMap(g => g.variableIds));
  const leftovers = ids.filter(id => !covered.has(id));
  if (leftovers.length > 0) groups.push({ id: null, name: UNGROUPED_SECTION_NAME, variableIds: leftovers });
  return groups;
}

// Every output the model shows, in section order.
export function outputsOf(model) {
  return buildOutputSections(model).flatMap(section => section.variableIds);
}

// Which section a variable is in, for tests. null when it is in none.
export function sectionIdOf(model, variableId) {
  const section = buildOutputSections(model).find(s => s.variableIds.includes(variableId));
  return section ? section.id : null;
}

// ── Editing ──────────────────────────────────────────────────────────────────
// The editor works on a sanitised groups array (no duplicate ids, no variable
// in two groups) and writes it back through withOutputGroups, which also
// refreshes the engine-facing flat list. Pure and deterministic, so the
// ordering rules are testable without a browser.

// Sanitise a caller-supplied array. Unlike normaliseOutputGroups, an empty
// array stays empty: "no sections" is a real state an editor can produce,
// not a reason to resurrect the old flat list.
function sanitiseGroups(raw) {
  const seen = new Set();
  return (Array.isArray(raw) ? raw : []).map((g, index) => {
    const variableIds = [];
    for (const id of Array.isArray(g?.variableIds) ? g.variableIds : []) {
      if (typeof id !== 'string' || id === '' || seen.has(id)) continue;
      seen.add(id);
      variableIds.push(id);
    }
    return {
      id: typeof g?.id === 'string' && g.id ? g.id : `grp_${index + 1}`,
      name: typeof g?.name === 'string' ? g.name : '',
      variableIds,
    };
  });
}

// Deterministic, so a group added twice in a row in a test (or two browser
// tabs) doesn't depend on a clock or a random number.
export function nextGroupId(groups) {
  let max = 0;
  for (const g of groups || []) {
    const m = /^grp_(\d+)$/.exec(g?.id || '');
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `grp_${max + 1}`;
}

export function addOutputGroup(groups, name = 'New section') {
  return [...sanitiseGroups(groups), { id: nextGroupId(groups), name, variableIds: [] }];
}

export function renameOutputGroup(groups, id, name) {
  return sanitiseGroups(groups).map(g => (g.id === id ? { ...g, name } : g));
}

// The section goes; its variables leave the outputs with it (they were only
// selected through it). The editor's add picker can put them back.
export function removeOutputGroup(groups, id) {
  return sanitiseGroups(groups).filter(g => g.id !== id);
}

export function moveOutputGroup(groups, id, delta) {
  const list = sanitiseGroups(groups);
  const from = list.findIndex(g => g.id === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= list.length) return list;
  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved);
  return list;
}

// Moving a variable INTO a section takes it out of any other: at most one
// section, always (see the header). Appends unless an index is given.
export function addToOutputGroup(groups, groupId, variableId, index = null) {
  const list = sanitiseGroups(groups).map(g => ({ ...g, variableIds: g.variableIds.filter(id => id !== variableId) }));
  const target = list.find(g => g.id === groupId);
  if (!target) return list;
  const at = index == null ? target.variableIds.length : Math.max(0, Math.min(index, target.variableIds.length));
  target.variableIds.splice(at, 0, variableId);
  return list;
}

export function removeFromOutputGroups(groups, variableId) {
  return sanitiseGroups(groups).map(g => (
    g.variableIds.includes(variableId)
      ? { ...g, variableIds: g.variableIds.filter(id => id !== variableId) }
      : g
  ));
}

export function moveInOutputGroup(groups, groupId, variableId, delta) {
  const list = sanitiseGroups(groups);
  const group = list.find(g => g.id === groupId);
  if (!group) return list;
  const from = group.variableIds.indexOf(variableId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= group.variableIds.length) return list;
  const [moved] = group.variableIds.splice(from, 1);
  group.variableIds.splice(to, 0, moved);
  return list;
}

// The editor's starting point. For an arranged model: its authored sections as
// they are, including variables not ticked (they stay arranged while unticked).
// Otherwise the sub-model arrangement, copied into editable sections.
export function materialiseSections(model) {
  if (hasAuthoredSections(model)) return normaliseOutputGroups(model);
  const groups = [];
  for (const section of subModelSections(model, tickedOutputIds(model))) {
    groups.push({
      id: section.id ?? nextGroupId(groups),
      name: section.name,
      variableIds: [...section.variableIds],
    });
  }
  return groups;
}

export function flatOutputsFrom(groups, model) {
  const known = outputVariableIds(model);
  const seen = new Set();
  const out = [];
  for (const group of groups) {
    for (const id of group.variableIds) {
      if (!known.has(id) || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

// The one writer for the arrangement. It writes the sections and ticks any
// variable a section now names, so an output can be placed in a section but
// never silently unticked. Ticks are never removed here: only the Outputs list
// unticks an output.
export function withOutputGroups(model, groups) {
  const sanitised = sanitiseGroups(groups);
  const known = outputVariableIds(model);
  const ticked = tickedOutputIds(model);
  const placed = sanitised.flatMap(g => g.variableIds).filter(id => known.has(id) && !ticked.includes(id));
  return {
    ...model,
    outputGroups: sanitised,
    experimentDefaults: {
      ...(model?.experimentDefaults || {}),
      outputVariables: [...ticked, ...placed.filter((id, i) => placed.indexOf(id) === i)],
    },
  };
}

// Set which outputs are ticked, keeping the arrangement. The one writer for
// the Outputs list.
export function withTickedOutputs(model, ids) {
  const known = outputVariableIds(model);
  const seen = new Set();
  const out = [];
  for (const id of ids) {
    if (typeof id !== 'string' || !known.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return { ...model, experimentDefaults: { ...(model?.experimentDefaults || {}), outputVariables: out } };
}

// Whether the model has sections the modeller actually authored, as opposed
// to the single "Outputs" group the read-time migration synthesises from the
// flat list. Surfaces fall back to sub-model grouping for the latter, so a
// model that has never been arranged looks exactly as it did before groups
// existed — groups supersede sub-models only once someone has used the editor.
//
// The signal is simply "the editor wrote outputGroups": the migration is
// read-only and never sets the field, other Run settings writes spread the
// model without adding it, and EMPTY_MODEL_JSON starts new models at []. So
// presence is authored, absence is not.
export function hasAuthoredSections(model) {
  return Array.isArray(model?.outputGroups) && model.outputGroups.length > 0;
}

// ── Grouping anything (series, columns, parameter rows) by section ────────────
// The sections a surface renders, as `{ key, section, items }` in section
// order, or null — render flat — when the model has no authored sections or
// when grouping wouldn't separate anything. Items a section does not name fall
// into a trailing unlabelled group (section: null). Shared by the results
// canvas, the table and the CSV so all three order the same way.

export function groupItemsBySections(items, model, resolveId = item => item.id) {
  if (!hasAuthoredSections(model)) return null;
  const sections = buildOutputSections(model);
  if (sections.length === 0) return null;
  const sectionOf = new Map();
  for (const section of sections) {
    for (const id of section.variableIds) if (!sectionOf.has(id)) sectionOf.set(id, section);
  }
  // Keyed by index, not id: buildOutputSections appends a synthetic "Not in a
  // group" section whose id is null, and that must not collide with the
  // uncurated bucket below.
  const buckets = sections.map((section, index) => ({
    key: section.id ? `sec:${section.id}` : `sec:ungrouped:${index}`,
    section,
    items: [],
  }));
  // Row order inside a section is the order the modeller put it in — the
  // editor's up/down controls are otherwise meaningless. A global rank (sections
  // in order, then each section's own rows) also keeps element series of one
  // variable together: they share an id, so they share a rank and their input
  // order survives the stable sort.
  const rankOf = new Map();
  for (const section of sections) {
    for (const id of section.variableIds) if (!rankOf.has(id)) rankOf.set(id, rankOf.size);
  }
  const bySection = new Map(sections.map((section, index) => [section, buckets[index]]));
  const stray = { key: 'stray', section: null, items: [] };
  for (const item of items) {
    const section = sectionOf.get(resolveId(item));
    (section ? bySection.get(section) : stray).items.push(item);
  }
  for (const bucket of [...buckets, stray]) {
    bucket.items.sort((a, b) => (rankOf.get(resolveId(a)) ?? Number.MAX_SAFE_INTEGER) - (rankOf.get(resolveId(b)) ?? Number.MAX_SAFE_INTEGER));
  }
  const groups = buckets.filter(g => g.items.length > 0);
  if (stray.items.length > 0) groups.push(stray);
  return groups.length > 1 ? groups : null;
}

// The same, for an ordered row of columns: `{ groups, items }`, items
// reordered into section order. Null when there is nothing to separate.
export function orderItemsBySections(items, model, resolveId = item => item.id) {
  const groups = groupItemsBySections(items, model, resolveId);
  if (!groups) return null;
  return { groups, items: groups.flatMap(g => g.items) };
}
