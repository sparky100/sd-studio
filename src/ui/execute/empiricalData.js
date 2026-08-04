// Helpers for gathering empirical/reference-mode data points and turning them
// into chart annotations (ReferenceDots) for overlay on simulation results.

function gatherPointsForVariable(model, variableId) {
  const evidenceById = Object.fromEntries((model.evidence || []).map(e => [e.id, e]));
  const points = [];

  // Evidence records backing this variable directly
  for (const bl of model.backingLinks || []) {
    if (bl.recordType !== 'evidence') continue;
    if (bl.targetType !== 'stock' && bl.targetType !== 'flow' && bl.targetType !== 'variable') continue;
    if (bl.targetId !== variableId) continue;
    const ev = evidenceById[bl.recordId];
    if (!ev?.dataPoints) continue;
    for (const p of ev.dataPoints) {
      if (Number.isFinite(p.time) && Number.isFinite(p.value)) {
        points.push({ time: p.time, value: p.value, source: ev.id, sourceType: 'evidence' });
      }
    }
  }

  // Reference modes targeting this variable
  for (const rm of model.referenceModes || []) {
    if (rm.variableId !== variableId) continue;
    if (rm.sketchData && rm.sketchData.length > 0) {
      for (const p of rm.sketchData) {
        if (Number.isFinite(p.time) && Number.isFinite(p.value)) {
          points.push({ time: p.time, value: p.value, source: rm.id, sourceType: 'sketch' });
        }
      }
    } else if (rm.evidenceId && evidenceById[rm.evidenceId]?.dataPoints) {
      for (const p of evidenceById[rm.evidenceId].dataPoints) {
        if (Number.isFinite(p.time) && Number.isFinite(p.value)) {
          points.push({ time: p.time, value: p.value, source: rm.evidenceId, sourceType: 'reference_mode' });
        }
      }
    }
  }

  // Deduplicate exact (time, value) pairs
  const seen = new Set();
  return points.filter(p => {
    const key = `${p.time}:${p.value}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function buildEmpiricalReferenceDots(model, result, colorForId) {
  if (!result?.timeAxis || !model) return [];
  const outputIds = new Set(model.experimentDefaults?.outputVariables || []);
  const allVars = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])];
  const dots = [];

  for (const id of outputIds) {
    const points = gatherPointsForVariable(model, id);
    if (points.length === 0) continue;
    const v = allVars.find(x => x.id === id);
    const color = colorForId ? colorForId(id) : '#888';
    for (const p of points) {
      dots.push({
        time: p.time,
        value: p.value,
        color,
        label: v?.name || id,
        sourceType: p.sourceType,
      });
    }
  }

  return dots;
}

export function buildEmpiricalReferenceDotsForVariable(model, variableId, color) {
  const points = gatherPointsForVariable(model, variableId);
  return points.map(p => ({ time: p.time, value: p.value, color, label: '', sourceType: p.sourceType }));
}
