// Output groups — the model's curated, ordered sections of outputs.
//
// A group is { id, name, variableIds } stored at the top level of model_json.
// Section order is the array order; row and legend order is the order inside
// variableIds. A variable belongs to at most one group: order is the whole
// point, and a variable in two sections has two positions and two legends.
//
// Older files have no outputGroups. `experimentDefaults.outputVariables` is
// the flat list that came before them, so reading such a file migrates in
// memory — one group, "Outputs", in exactly the old order — and nothing is
// rewritten until the model is saved. Exported old files stay readable and
// re-importable, and the XMILE/.mdl importers keep writing the flat list.
//
// `experimentDefaults.outputVariables` remains the engine-facing flat list,
// but it is derived from the groups. `outputsOf` is the single place that
// answers "what does this model show, in what order"; every surface (the
// Results table, the PDF, the published page, the AI digest, the MCP) reads
// it, so two surfaces cannot disagree. A caller that still writes the flat
// list directly (an importer, the sensitivity panel) is tolerated: an entry
// no group covers surfaces in the trailing "Not in a group" section rather
// than silently disappearing from a report.
//
// Pure — no React, no DB — so the engine, the UI and the MCP share it.

export const DEFAULT_OUTPUT_GROUP_ID = 'grp_outputs';
export const DEFAULT_OUTPUT_GROUP_NAME = 'Outputs';
export const UNGROUPED_SECTION_NAME = 'Not in a group';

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

// The authored groups, sanitised: a stable id, a name, and ids that appear
// once across the whole set (first group wins). Unknown ids are KEPT here —
// this is what the model holds, and rewriting it on read would quietly
// change a file the user never edited; buildOutputSections is where they
// stop being rendered.
export function normaliseOutputGroups(model) {
  const raw = Array.isArray(model?.outputGroups) ? model.outputGroups : [];
  if (raw.length > 0) return sanitiseGroups(raw);

  // No authored groups: the flat list becomes one group, in its own order.
  const flat = model?.experimentDefaults?.outputVariables;
  if (!Array.isArray(flat) || flat.length === 0) return [];
  const seen = new Set();
  const variableIds = [];
  for (const id of flat) {
    if (typeof id !== 'string' || id === '' || seen.has(id)) continue;
    seen.add(id);
    variableIds.push(id);
  }
  if (variableIds.length === 0) return [];
  return [{ id: DEFAULT_OUTPUT_GROUP_ID, name: DEFAULT_OUTPUT_GROUP_NAME, variableIds }];
}

// Every output the model shows, in section order, then any flat-list stragglers
// no group covers. Unknown ids (a deleted variable a group still names) are
// left out: they have nothing to draw.
export function outputsOf(model) {
  const known = outputVariableIds(model);
  const out = [];
  const seen = new Set();
  for (const group of normaliseOutputGroups(model)) {
    for (const id of group.variableIds) {
      if (!known.has(id) || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
  }
  for (const id of model?.experimentDefaults?.outputVariables || []) {
    if (typeof id !== 'string' || !known.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

// What a surface renders: the groups in order (an empty group kept, so it can
// be filled, and rendering nothing), then one trailing section for outputs no
// group covers. Ids the model no longer has are not rendered.
export function buildOutputSections(model) {
  const known = outputVariableIds(model);
  const groups = normaliseOutputGroups(model).map(group => ({
    id: group.id,
    name: group.name,
    variableIds: group.variableIds.filter(id => known.has(id)),
  }));

  const covered = new Set(groups.flatMap(g => g.variableIds));
  const leftovers = outputsOf(model).filter(id => !covered.has(id));
  if (leftovers.length > 0) {
    groups.push({ id: null, name: UNGROUPED_SECTION_NAME, variableIds: leftovers });
  }
  return groups;
}

// Which section a variable is in, for the UI's "move to group" control and
// for tests. null when it is in none (including when it does not exist).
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

// The editor's starting point: the sections a surface would render, with a
// real id for the trailing "Not in a group" bucket (a stray flat-list entry
// the editor shouldn't be unable to hold).
export function materialiseSections(model) {
  const groups = [];
  for (const section of buildOutputSections(model)) {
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

// The one writer. Every edit sets both the groups and the flat list the engine
// and older callers read, in the same operation — the invariant that stops the
// two drifting apart (see the header).
export function withOutputGroups(model, groups) {
  const sanitised = sanitiseGroups(groups);
  return {
    ...model,
    outputGroups: sanitised,
    experimentDefaults: {
      ...(model?.experimentDefaults || {}),
      outputVariables: flatOutputsFrom(sanitised, model),
    },
  };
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
