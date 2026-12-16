import { afterEach, expect, test, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import LoopsSection from '../../src/ui/visual-designer/panels/LoopsSection.jsx';
import { LoopRankingContext } from '../../src/ui/visual-designer/loopRankingContext.js';
import { detectLoops } from '../../src/engine/loops.js';

afterEach(cleanup);
const model = { stocks: [{ id: 's', name: 'Stock', initialEquation: '10' }], flows: [{ id: 'f', name: 'Drain', equation: 'Stock / 2', sourceStockId: 's' }], auxiliaries: [], constants: [] };
const loops = detectLoops(model).balancing;
const nameOf = id => ({ s: 'Stock', f: 'Drain' }[id] || id);
const advance = () => fireEvent.click(screen.getByRole('button', { name: /Advanced: structural cycles/ }));

test('10,000 structural paths mount no catalogue rows until Advanced, then only 25', () => {
  const many = Array.from({ length: 10000 }, (_, i) => ({ ...loops[0], id: `B${i}`, stableId: `cycle-${i}` }));
  render(<LoopRankingContext.Provider value={{ status: 'none', byStableId: new Map(), structureTruncated: true }}><LoopsSection model={model} allLoops={many} nameOf={nameOf} /></LoopRankingContext.Provider>);
  expect(screen.queryAllByTestId('loop-browser-row')).toHaveLength(0);
  expect(screen.queryByText(/10,000/)).toBeNull();
  advance();
  expect(screen.getAllByTestId('loop-browser-row')).toHaveLength(25);
  expect(screen.getByTestId('loops-truncated').textContent).toContain('at least 10,000');
  fireEvent.click(screen.getByRole('button', { name: 'Show 25 more structural cycles' }));
  expect(screen.getAllByTestId('loop-browser-row')).toHaveLength(50);
  advance();
  expect(screen.queryAllByTestId('loop-browser-row')).toHaveLength(0);
});

test('named mechanisms appear before analysis, select by stable identity and expose the closed path', () => {
  const m = { ...model, loopNames: { [loops[0].stableId]: 'Capacity retirement' } }, onSelectLoop = vi.fn();
  render(<LoopsSection model={m} allLoops={loops} nameOf={nameOf} onSelectLoop={onSelectLoop} />);
  fireEvent.click(screen.getByRole('button', { name: `Capacity retirement · ${loops[0].label}`, exact: true }));
  expect(onSelectLoop).toHaveBeenCalledWith(loops[0].stableId, expect.objectContaining({ nodeIds: loops[0].nodeIds }));
  fireEvent.click(screen.getByLabelText("Expand Capacity retirement's full path"));
  expect(screen.getByText('Stock → Drain → Stock')).toBeTruthy();
  expect(screen.queryByTestId('loops-count')).toBeNull();
});

test('exploration searches through the variable even when its path is outside the global catalogue', () => {
  const onSelectLoop = vi.fn();
  render(<LoopsSection model={model} allLoops={[]} nameOf={nameOf} onSelectLoop={onSelectLoop} />);
  fireEvent.change(screen.getByLabelText('Loops through'), { target: { value: 's' } });
  fireEvent.click(screen.getByRole('button', { name: 'Stock → Drain', exact: true }));
  expect(onSelectLoop).toHaveBeenCalledWith(loops[0].stableId, expect.objectContaining({ type: 'B' }));
});

test('full-analysis important loops appear even when outside the structural catalogue', () => {
  const rankedLoop = { ...loops[0], order: 0, matters: true, dominantFraction: 0.7, peakShare: 0.8 };
  const value = { status: 'ready', method: 'full', byStableId: new Map([[rankedLoop.stableId, rankedLoop]]) };
  render(<LoopRankingContext.Provider value={value}><LoopsSection model={model} allLoops={[]} nameOf={nameOf} /></LoopRankingContext.Provider>);
  expect(screen.getAllByTestId('loop-browser-row')).toHaveLength(1);
  expect(screen.getByTestId('loop-share').textContent).toBe('in charge 70% of the run');
  expect(screen.getByTestId('loop-ranking-notice').textContent).toMatch(/full loop analysis/);
});

test('Advanced search and type filters remain bounded and do not call structural paths important', () => {
  render(<LoopsSection model={model} allLoops={loops} nameOf={nameOf} />);
  advance();
  fireEvent.change(screen.getByLabelText('Search structural cycles'), { target: { value: 'unknown' } });
  expect(screen.getByText('No structural cycles match.')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Search structural cycles'), { target: { value: 'Stock' } });
  expect(screen.getAllByTestId('loop-browser-row')).toHaveLength(1);
  fireEvent.change(screen.getByLabelText('Structural cycle type'), { target: { value: 'R' } });
  expect(screen.queryAllByTestId('loop-browser-row')).toHaveLength(0);
});

test('a name whose path no longer resolves can be removed without changing model structure', () => {
  const m = { ...model, loopNames: { missing: 'Old mechanism' } }, onChange = vi.fn();
  render(<LoopsSection model={m} allLoops={loops} onChange={onChange} />);
  expect(screen.getByText(/Path unavailable/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Remove mechanism name Old mechanism' }));
  expect(onChange).toHaveBeenCalledWith({ ...m, loopNames: {} });
});


test('important loops start with the top five and reveal five more in rank order', () => {
  const rankedLoops = Array.from({ length: 12 }, (_, i) => ({
    ...loops[0], stableId: `ranked-${i}`, label: `B${i + 1}`, order: i,
    matters: true, dominantFraction: 0.1, peakShare: 0.1,
  }));
  const value = { status: 'ready', byStableId: new Map(rankedLoops.slice().reverse().map(l => [l.stableId, l])) };
  const onSelectLoop = vi.fn();
  render(<LoopRankingContext.Provider value={value}><LoopsSection model={model} allLoops={[]} nameOf={nameOf} onSelectLoop={onSelectLoop} /></LoopRankingContext.Provider>);
  const rowLabels = () => screen.getAllByTestId('loop-browser-row').map(row => row.querySelector('button').title);
  expect(rowLabels()).toEqual(rankedLoops.slice(0, 5).map(l => `${l.label} · 2 variables`));
  expect(screen.getByText('Showing the top 5 of 12 influential loops.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'See more influential loops' }).textContent).toBe('See more (7 remaining)');
  fireEvent.click(screen.getByRole('button', { name: 'See more influential loops' }));
  expect(rowLabels()).toHaveLength(10);
  expect(screen.getByRole('button', { name: 'See more influential loops' }).textContent).toBe('See more (2 remaining)');
  fireEvent.click(screen.getByRole('button', { name: 'See more influential loops' }));
  expect(rowLabels()).toEqual(rankedLoops.map(l => `${l.label} · 2 variables`));
  expect(screen.queryByRole('button', { name: 'See more influential loops' })).toBeNull();
  fireEvent.click(screen.getAllByTestId('loop-browser-row')[11].querySelector('button'));
  expect(onSelectLoop).toHaveBeenCalledWith('ranked-11', expect.objectContaining({ order: 11 }));
});

test('ranked loops with the same shortened path get distinct names, and show the named loops they are built from', () => {
  // Two long loops that begin the same way, plus a short one the modeller named.
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const names = { a: 'homes', b: 'time', c: 'deterrent', d: 'orders', e: 'capacity', f: 'queue' };
  const mk = (stableId, nodeIds, extra = {}) => ({ id: stableId, stableId, type: 'R', label: 'R', nodeIds, linkIds: stableId.split('|'), order: 0, matters: true, dominantFraction: 0.5, peakShare: 0.5, ...extra });
  const long1 = mk('l1|l2|l3|l4|l5', ['a', 'b', 'c', 'd', 'e'], { order: 0 });
  const long2 = mk('l1|l2|l3|l6|l7', ['a', 'b', 'c', 'd', 'f'], { order: 1, polarityUncertain: true, runType: 'B' });
  const m = { ...model, loopNames: { 'l1|l2|l3': 'Long waits discourage orders' } };
  const value = { status: 'ready', method: 'quick', byStableId: new Map([long1, long2].map(l => [l.stableId, l])) };
  render(<LoopRankingContext.Provider value={value}><LoopsSection model={m} allLoops={[]} nameOf={id => names[id] || id} /></LoopRankingContext.Provider>);
  const rows = screen.getAllByTestId('loop-browser-row');
  const titles = rows.map(r => r.querySelector('button').textContent);
  expect(new Set(titles).size).toBe(2);
  expect(titles[0]).toContain('via capacity');
  expect(titles[1]).toContain('via queue');
  expect(screen.getAllByTestId('loop-related').map(e => e.textContent)).toEqual([
    'Built from your named loops: Long waits discourage orders (3 of 3 links)',
    'Built from your named loops: Long waits discourage orders (3 of 3 links)',
  ]);
  expect(rows[1].textContent).toContain('Reinforcing by structure, but balancing in this run (polarity uncertain)');
});
