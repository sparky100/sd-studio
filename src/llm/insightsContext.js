// Bounded author-supplied context. A recorded citation is not verification.
export function insightsContext(model = {}) {
  const clip = (value, limit = 400) => {
    const text = String(value ?? '');
    return text.length > limit ? `${text.slice(0, limit)}… [truncated]` : text;
  };
  const variables = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])];
  const names = new Map(variables.map(v => [v.id, v.name]));
  const preferred = new Set([
    ...(model.experimentDefaults?.outputVariables || []),
    ...(model.outputGroups || []).flatMap(g => g.variableIds || []),
    ...(model.goals || []).map(g => g.variableId),
  ]);
  // Include the immediate dependencies of selected outputs, not just outputs.
  const selected = new Set(preferred);
  for (const link of model.causalLinks || []) {
    if (selected.has(link.toId)) names.has(link.fromId) && preferred.add(link.fromId);
  }
  const links = model.backingLinks || [];
  const targets = record => links.filter(l => l.recordId === record.id && l.recordType === record.recordType);
  const relevant = record => targets(record).some(l => preferred.has(l.targetId)
    || (model.causalLinks || []).some(c => c.id === l.targetId && preferred.has(c.toId)));
  const describeTarget = l => {
    const causal = (model.causalLinks || []).find(c => c.id === l.targetId);
    return { kind: l.targetType, target: clip(names.get(l.targetId) || (causal ? `${names.get(causal.fromId) || causal.fromId} → ${names.get(causal.toId) || causal.toId}` : l.targetId), 120), ...(l.element ? { element: clip(l.element, 80) } : {}) };
  };
  const selection = (records, recordType, render) => {
    records = records.map(r => ({ ...r, recordType }));
    const ordered = [...records.filter(relevant), ...records.filter(r => !relevant(r))];
    return { total: records.length, omitted: Math.max(0, records.length - 8), records: ordered.slice(0, 8).map(r => ({
      ...render(r), targets: targets(r).slice(0, 4).map(describeTarget), omittedTargets: Math.max(0, targets(r).length - 4),
    })) };
  };
  return JSON.stringify({
    status: 'Author-supplied context, not independently verified. Selection favours chosen outputs and their dependencies; omitted records are unknown, not absent.',
    overviewNotes: clip(model.notes, 2400),
    evidence: selection(model.evidence || [], 'evidence', e => ({ name: clip(e.name || e.id, 100), claim: clip(e.description), source: clip(e.source, 350), type: clip(e.type, 40), dateCaptured: clip(e.dateCaptured, 40), lastVerified: clip(e.lastVerified, 40) })),
    assumptions: selection(model.assumptions || [], 'assumption', a => ({ name: clip(a.name || a.id, 100), premise: clip(a.text), contested: !!a.contested })),
  }, null, 2);
}
