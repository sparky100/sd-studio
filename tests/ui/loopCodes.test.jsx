import { afterEach, describe, expect, test } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { buildLoopCodes, withLoopCode, relabelDominance, loopNameWithCode } from '../../src/ui/shared/loopCodes.js';
import { LoopCodesContext } from '../../src/ui/shared/loopCodes.js';
import LoopsSection from '../../src/ui/visual-designer/panels/LoopsSection.jsx';
import { LoopRankingContext } from '../../src/ui/visual-designer/loopRankingContext.js';
import LoopLabelNode from '../../src/ui/visual-designer/nodes/LoopLabelNode.jsx';
import { detectLoops } from '../../src/engine/loops.js';

afterEach(cleanup);

const structural = [
  { stableId: 'a', type: 'R', label: 'R1' },
  { stableId: 'b', type: 'B', label: 'B1' },
  { stableId: 'c', type: 'B', label: 'B2' },
];

describe('one code per loop', () => {
  test('the canvas numbering wins, and a loop it did not list gets the next free number of its type', () => {
    // A ranking that numbered by importance: its B1 is the canvas's B2.
    const ranked = [
      { stableId: 'c', type: 'B', label: 'B1' },
      { stableId: 'x', type: 'B', label: 'B2' },
      { stableId: 'y', type: 'R', label: 'R1?' },
    ];
    const codes = buildLoopCodes(structural, ranked);
    expect(codes.get('c')).toBe('B2');
    expect(codes.get('x')).toBe('B3');
    expect(codes.get('y')).toBe('R2');
  });

  test('withLoopCode keeps an uncertain loop\'s ? and the same object when nothing changes', () => {
    const codes = buildLoopCodes(structural);
    const same = structural[0];
    expect(withLoopCode(same, codes)).toBe(same);
    expect(withLoopCode({ stableId: 'c', type: 'B', label: 'B1?' }, codes).label).toBe('B2?');
    expect(withLoopCode({ stableId: 'zzz', label: 'B9' }, codes).label).toBe('B9');
  });

  test('a dominance result takes the canvas codes; ids, which the intervals use, are kept', () => {
    const dom = { loops: [{ id: 'B1', label: 'B1', type: 'B', stableId: 'c' }, { id: 'R1', label: 'R1', type: 'R', stableId: 'a' }], intervals: [{ shares: [{ loopId: 'B1' }] }] };
    const out = relabelDominance(dom, structural);
    expect(out.loops.map(l => [l.id, l.label])).toEqual([['B1', 'B2'], ['R1', 'R1']]);
    expect(out.intervals).toBe(dom.intervals);
  });

  test('an element copy of a loop takes its Design loop\'s code', () => {
    const dom = { loops: [
      { id: 'B1', label: 'B1', type: 'B', stableId: 'c[East]', baseStableId: 'c' },
      { id: 'B2', label: 'B2', type: 'B', stableId: 'c[West]', baseStableId: 'c' },
    ] };
    expect(relabelDominance(dom, structural).loops.map(l => l.label)).toEqual(['B2', 'B2']);
  });

  test('the display format: name first, code beside it, code alone when unnamed', () => {
    expect(loopNameWithCode('Great elf exodus', 'B4')).toBe('Great elf exodus · B4');
    expect(loopNameWithCode('', 'B4')).toBe('B4');
    expect(loopNameWithCode('Great elf exodus', null)).toBe('Great elf exodus');
  });
});

describe('where the code is shown', () => {
  const model = { stocks: [{ id: 's', name: 'Stock', initialEquation: '10' }], flows: [{ id: 'f', name: 'Drain', equation: 'Stock / 2', sourceStockId: 's' }], auxiliaries: [], constants: [] };
  const loops = detectLoops(model).balancing;
  const nameOf = id => ({ s: 'Stock', f: 'Drain' }[id] || id);

  test('Named mechanisms and Important in this run show the name with the canvas code beside it', () => {
    const m = { ...model, loopNames: { [loops[0].stableId]: 'Great elf exodus' } };
    // The ranking calls it B7; the canvas calls it B1.
    const byStableId = new Map([[loops[0].stableId, { ...loops[0], label: 'B7', id: 'B7', order: 0, matters: true, dominantFraction: 0.5, peakShare: 0.6 }]]);
    render(<LoopRankingContext.Provider value={{ status: 'ready', byStableId }}>
      <LoopsSection model={m} allLoops={loops} nameOf={nameOf} onSelectLoop={() => {}} />
    </LoopRankingContext.Provider>);
    const rows = screen.getAllByTestId('loop-browser-row');
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.querySelector('button').textContent).toBe(`Great elf exodus · ${loops[0].label}`);
      expect(row.querySelector('[data-testid="loop-code"]').textContent).toContain(loops[0].label);
    }
    expect(screen.queryByText(/B7/)).toBeNull();
  });

  test('the list uses the canvas\'s codes when the canvas provides them', () => {
    const m = { ...model, loopNames: { [loops[0].stableId]: 'Great elf exodus' } };
    render(<LoopCodesContext.Provider value={new Map([[loops[0].stableId, 'B4']])}>
      <LoopsSection model={m} allLoops={loops} nameOf={nameOf} onSelectLoop={() => {}} />
    </LoopCodesContext.Provider>);
    expect(screen.getByRole('button', { name: 'Great elf exodus · B4' })).toBeTruthy();
  });

  test('an unnamed loop shows its path with the code beside it', () => {
    render(<LoopRankingContext.Provider value={{ status: 'ready', byStableId: new Map([[loops[0].stableId, { ...loops[0], order: 0, matters: true, dominantFraction: 1, peakShare: 1 }]]) }}>
      <LoopsSection model={model} allLoops={loops} nameOf={nameOf} onSelectLoop={() => {}} />
    </LoopRankingContext.Provider>);
    expect(screen.getByRole('button', { name: `Stock → Drain · ${loops[0].label}` })).toBeTruthy();
  });

  test('a canvas chip keeps its code and names the mechanism in its tooltip', () => {
    const { container } = render(<LoopLabelNode data={{ label: 'B4', type: 'B', stableId: 'x', name: 'Great elf exodus' }} />);
    expect(container.textContent).toBe('B4');
    expect(container.firstChild.title).toBe('Great elf exodus · B4 (balancing loop)');
  });
});
