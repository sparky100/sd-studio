// System-archetype hints, loosely after the recurring loop-structure
// patterns Donella Meadows and Peter Senge describe (Shifting the Burden,
// Limits to Growth, Tragedy of the Commons, etc.). See ADR-018.
//
// This is deliberately NOT a diagnosis. Distinguishing "quick fix" from
// "fundamental fix" in Shifting the Burden, or "competing loops" from
// "adversarial escalation," needs domain judgment this function has no
// access to — it only sees loop type (R/B) and which variables two loops
// share. Every hint is phrased as a question to check, matching
// validator.js's existing advisory tone (see its W12/W13 checks), never
// an assertion the model has one of these problems.
//
// No surface displays these hints today. The Design panel that listed them
// was removed in October 2026 as noise; the intended home is a single caption
// on the loop inspector, where the two loops and the variable they share are
// already on screen. See ADR-018's amendment before building either.

import { detectLoops } from './loops.js';

function sharedNodeIds(a, b) {
  const bSet = new Set(b.nodeIds);
  return a.nodeIds.filter(id => bSet.has(id));
}

export function detectArchetypeHints(model) {
  const { reinforcing, balancing } = detectLoops(model || {});
  const allLoops = [...reinforcing, ...balancing];
  const hints = [];

  // Tragedy of the Commons: 3+ reinforcing loops all touching the same
  // variable — computed first so the pairwise pass below can skip
  // re-explaining the same loops as separate, noisier
  // "Success to the Successful / Escalation" pairs.
  const rLoopIdsByNode = {};
  for (const loop of reinforcing) {
    for (const nodeId of loop.nodeIds) (rLoopIdsByNode[nodeId] ||= new Set()).add(loop.stableId);
  }
  const commonsGroups = [];
  const seenGroupKeys = new Set();
  for (const loopIdSet of Object.values(rLoopIdsByNode)) {
    if (loopIdSet.size < 3) continue;
    const key = [...loopIdSet].sort().join('|');
    if (seenGroupKeys.has(key)) continue;
    seenGroupKeys.add(key);
    commonsGroups.push(loopIdSet);
  }
  const subsumedPairs = new Set();
  for (const group of commonsGroups) {
    const ids = [...group];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      subsumedPairs.add([ids[i], ids[j]].sort().join('|'));
    }
  }
  for (const group of commonsGroups) {
    const labels = reinforcing.filter(l => group.has(l.stableId)).map(l => l.label);
    hints.push({
      archetypeName: 'Tragedy of the Commons',
      loopIds: [...group],
      hint: `${labels.join(', ')} are ${group.size} separate reinforcing loops all touching the same variable — this shape often shows up in "Tragedy of the Commons," where each loop's individually-reasonable growth drains one shared, limited resource. Worth checking whether that variable is genuinely shared and limited.`,
    });
  }

  // Pairwise loop-overlap hints — any two loops sharing at least one
  // variable, classified by their R/B type combination.
  for (let i = 0; i < allLoops.length; i++) {
    for (let j = i + 1; j < allLoops.length; j++) {
      const a = allLoops[i], b = allLoops[j];
      if (subsumedPairs.has([a.stableId, b.stableId].sort().join('|'))) continue;
      if (sharedNodeIds(a, b).length === 0) continue;

      if (a.type === 'B' && b.type === 'B') {
        hints.push({
          archetypeName: 'Shifting the Burden',
          loopIds: [a.stableId, b.stableId],
          hint: `${a.label} and ${b.label} are both balancing loops touching the same variable — this shape often shows up in "Shifting the Burden": one loop is a quick symptomatic fix, the other addresses the underlying cause. Worth checking whether relying on the quick fix is eroding capacity to use the fundamental one.`,
        });
      } else if (a.type !== b.type) {
        hints.push({
          archetypeName: 'Fixes that Fail / Limits to Growth',
          loopIds: [a.stableId, b.stableId],
          hint: `${a.label} (${a.type === 'R' ? 'reinforcing' : 'balancing'}) and ${b.label} (${b.type === 'R' ? 'reinforcing' : 'balancing'}) share a variable — this shape can be "Fixes that Fail" (the balancing loop's fix triggers a delayed reinforcing side-effect that undoes it) or "Limits to Growth" (the reinforcing loop drives growth until the balancing loop's limit dominates). Worth checking which one is happening here, and over what timeframe.`,
        });
      } else {
        hints.push({
          archetypeName: 'Success to the Successful / Escalation',
          loopIds: [a.stableId, b.stableId],
          hint: `${a.label} and ${b.label} are both reinforcing and share a variable — this shape can be "Success to the Successful" (early advantage compounds) or "Escalation" (each loop responds to the other's growth, an arms race). Worth checking whether these two are actually competing for something limited.`,
        });
      }
    }
  }

  return hints;
}
