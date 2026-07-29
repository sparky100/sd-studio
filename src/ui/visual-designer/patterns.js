// Standard SD/CLD loop pattern scaffolds — lightweight generic causal
// structures (auxiliary variables + causal links only, no stock/flow) that
// the canvas's existing loop detector (engine/loops.js, a generic DFS cycle
// finder with no minimum-length assumption) picks up and labels R/B
// automatically once inserted. No engine changes needed for this feature.
// Pure module, no React/DOM — same pattern as ghosts.js/alignmentGuides.js/
// autoLayout.js.

const PATTERN_NODE_OFFSET_X = 160;

// Builds two auxiliary variables connected by causal links in both
// directions with the given polarities — the minimal shape a cycle needs.
// `idGen` is VisualDesigner's own uid(prefix) helper, passed in so pattern
// ids share the same id space/counter as everything else on the canvas
// (matches the convention ghosts.js's addGhostEntry already uses).
function buildTwoNodeLoop(basePos, idGen, polarities) {
  const id1 = idGen('a');
  const id2 = idGen('a');
  const nodes = [
    { id: id1, name: 'Factor 1', units: '', equation: '0', description: '' },
    { id: id2, name: 'Factor 2', units: '', equation: '0', description: '' },
  ];
  const positions = {
    [id1]: { x: basePos.x, y: basePos.y },
    [id2]: { x: basePos.x + PATTERN_NODE_OFFSET_X, y: basePos.y },
  };
  const causalLinks = [
    { id: idGen('cl'), fromId: id1, toId: id2, polarity: polarities[0] },
    { id: idGen('cl'), fromId: id2, toId: id1, polarity: polarities[1] },
  ];
  return { nodes, positions, causalLinks };
}

export const PATTERN_CATALOG = [
  {
    id: 'reinforcing',
    label: 'Reinforcing Loop',
    icon: '🔁',
    colorKey: 'success', // matches LoopsPanel's existing green-for-R convention
    description: 'Two variables that reinforce each other — both links positive, self-amplifying growth or decline.',
    // Both links '+' → even count of negative links → engine/loops.js labels it R.
    build: (basePos, idGen) => buildTwoNodeLoop(basePos, idGen, ['+', '+']),
  },
  {
    id: 'balancing',
    label: 'Balancing Loop',
    icon: '⚖️',
    colorKey: 'warning', // matches LoopsPanel's existing amber-for-B convention
    description: 'Two variables that counteract each other — one link negative, goal-seeking/self-correcting behavior.',
    // One '+' one '-' → odd count of negative links → engine/loops.js labels it B.
    build: (basePos, idGen) => buildTwoNodeLoop(basePos, idGen, ['+', '-']),
  },
];
