// Leverage-point classification, loosely after Donella Meadows' "Leverage
// Points: Places to Intervene in a System" — a ranked hierarchy from weak
// (tweaking a number) to strong (goals, paradigms). See ADR-018.
//
// This is a deliberate scope-down, not a full implementation of all twelve
// points: several of Meadows' points (rules of the system, power to
// self-organize, mindset/paradigm, power to transcend paradigms) have no
// structural analog in SD Studio's schema — nothing here claims to detect
// them. `notCovered` says so explicitly rather than silently omitting them.
// Purely advisory/reflective, same posture as validateModel's warnings —
// this never blocks anything, it's a prompt to notice where you're
// intervening.

import { detectLoops } from './loops.js';

export const NOT_COVERED = [
  'Rules of the system (incentives, punishments, constraints)',
  'Power to self-organize (who can add or change structure)',
  'Mindset or paradigm the system arises from',
  'Power to transcend paradigms',
];

// Coarse backing status for one (targetType, targetId) pair — same logic
// EvidenceCoveragePanel.jsx uses, duplicated here rather than imported
// since that file lives in src/ui and this is an src/engine module (see
// CLAUDE.md's three-directory separation: engine stays pure JS, UI-layer
// files are not import targets for it).
function backingStatus(backingLinks, targetType, targetId) {
  const links = backingLinks.filter(a => a.targetType === targetType && a.targetId === targetId);
  if (links.length === 0) return 'unbacked';
  return links.some(a => a.recordType === 'evidence') ? 'evidenced' : 'assumed';
}

export function classifyModelLevers(model) {
  const {
    stocks = [], flows = [], auxiliaries = [], constants = [],
    causalLinks = [], backingLinks = [], referenceModes = [], goals = [],
  } = model || {};

  const { reinforcing, balancing } = detectLoops(model || {});
  const allLoops = [...reinforcing, ...balancing];

  // Tier: Numbers & parameters (Meadows #12, weakest) — every constant.
  const numbers = { count: constants.length, examples: constants.slice(0, 5).map(c => c.name) };

  // Tier: Delays (Meadows #9/#11, condensed) — causal links with a
  // short/long delay set. `delay: 'none'` or unset doesn't count.
  const delayedLinks = causalLinks.filter(l => l.delay === 'short' || l.delay === 'long');
  const delays = { count: delayedLinks.length, total: causalLinks.length };

  // Tier: Feedback loop strength (Meadows #7/#8) — same high-centrality
  // signal validator.js's W12 already computes: a causal link in 2+ loops
  // with no evidence/assumption backing it is a lever whose strength is
  // effectively unexamined.
  const loopCountByLinkId = {};
  for (const loop of allLoops) for (const linkId of loop.linkIds) {
    loopCountByLinkId[linkId] = (loopCountByLinkId[linkId] || 0) + 1;
  }
  const backedCausalLinkIds = new Set(backingLinks.filter(a => a.targetType === 'causal_link').map(a => a.targetId));
  const unbackedHighCentrality = causalLinks.filter(l => (loopCountByLinkId[l.id] || 0) >= 2 && !backedCausalLinkIds.has(l.id));
  const loopStrength = {
    reinforcingCount: reinforcing.length,
    balancingCount: balancing.length,
    unbackedHighCentralityCount: unbackedHighCentrality.length,
  };

  // Tier: Information flows (Meadows #6) — how much of the model's
  // backable structure (causal links + reference modes; the two things
  // the Interview actually probes for backing) is evidenced vs assumed
  // vs unbacked. A model can be structurally elaborate and still be
  // running on pure assumption — this tier is a proxy for that gap.
  const backableTargets = [
    ...causalLinks.map(l => ({ targetType: 'causal_link', targetId: l.id })),
    ...referenceModes.map(r => ({ targetType: 'reference_mode', targetId: r.id })),
  ];
  const informationFlows = { evidencedCount: 0, assumedCount: 0, unbackedCount: 0, total: backableTargets.length };
  for (const target of backableTargets) {
    const status = backingStatus(backingLinks, target.targetType, target.targetId);
    if (status === 'evidenced') informationFlows.evidencedCount++;
    else if (status === 'assumed') informationFlows.assumedCount++;
    else informationFlows.unbackedCount++;
  }

  // Tier: Goals (Meadows #3, strongest tier this model can represent) —
  // presence/absence of an explicit target to steer toward.
  const goalsTier = { count: goals.length, examples: goals.slice(0, 5).map(g => g.label) };

  const nudges = [];
  if (goalsTier.count === 0) {
    nudges.push('No goals defined — a goal is higher leverage than most parameter tweaks. Add one from the Run tab.');
  }
  if (numbers.count > 0 && stocks.length === 0 && flows.length === 0) {
    nudges.push('This model is only constants so far — no stocks or flows yet, so every lever available is a raw number. Worth asking what actually accumulates or drains over time.');
  }

  return {
    tiers: {
      numbers, delays, loopStrength, informationFlows, goals: goalsTier,
    },
    notCovered: NOT_COVERED,
    nudges,
  };
}
