import { describe, test, expect, beforeAll, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';
import LoopsSection from '../../src/ui/visual-designer/panels/LoopsSection.jsx';
import { LoopRankingContext, indexRanking, CANVAS_CHIP_LOOPS } from '../../src/ui/visual-designer/loopRankingContext.js';
import { loopLabelNodeId } from '../../src/ui/visual-designer/loopLabelOverlay.js';
import { buildModel } from '../../src/engine/index.js';
import { detectLoops } from '../../src/engine/loops.js';
import { computeLoopDominance } from '../../src/engine/loopDominance.js';
import { loopRanking } from '../../src/engine/loopDominanceSummary.js';
import covid from '../fixtures/covid-seir-distancing.json';
import { toggleViewOption, viewCheckbox, closeViewMenu } from './viewMenuHelpers.js';

// Which loops matter, on the Design canvas: from the latest run, the loops
// panel ranks them (minor ones collapsed), the canvas carries chips for the
// top few only, and it says plainly when there's no run or an older one.

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.matchMedia = query => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => { cleanup(); localStorage.clear(); });

const d = covid.experimentDefaults;
const result = buildModel(covid, { stopTime: d.stopTime, dt: d.dt, integrationMethod: d.integrationMethod, seed: 1, warmupPeriod: 0, stochasticTerms: false, outputVariables: [] }).run();
const ranking = loopRanking(computeLoopDominance(covid, result));
const loops = detectLoops(covid);
const allLoops = [...loops.reinforcing, ...loops.balancing];
const nameOf = id => [...covid.stocks, ...covid.flows, ...covid.auxiliaries, ...covid.constants].find(v => v.id === id)?.name || id;

function withRanking(value, ui) {
  return <LoopRankingContext.Provider value={value}>{ui}</LoopRankingContext.Provider>;
}
const ready = (extra = {}) => ({ status: 'ready', stale: false, onRun: vi.fn(), running: false, ...indexRanking(ranking), ...extra });

describe('Design loops panel with a ranked run', () => {
  test('the loops that matter come first with their share; the minor ones are one collapsed row', () => {
    render(withRanking(ready(), <LoopsSection allLoops={allLoops} model={covid} nameOf={nameOf} />));
    const matterCount = ranking.loops.filter(l => l.matters).length;
    const shares = screen.getAllByTestId('loop-share');
    expect(shares).toHaveLength(matterCount);
    expect(shares[0].textContent).toMatch(/in charge \d+% of the run/);
    const group = screen.getByTestId('loops-minor-group');
    expect(group.textContent).toMatch(new RegExp(`${37 - matterCount} minor loops`));
    fireEvent.click(group);
    expect(screen.getAllByTestId('loop-share')).toHaveLength(37);
    expect(screen.getByTestId('loop-ranking-notice').textContent).toMatch(/Ranked by the latest run/);
  });

  test('a run of an older version of the model is labelled, with Run again', () => {
    const value = ready({ stale: true });
    render(withRanking(value, <LoopsSection allLoops={allLoops} model={covid} nameOf={nameOf} />));
    expect(screen.getByTestId('loop-ranking-notice').textContent).toMatch(/from a run before your last edit/);
    fireEvent.click(screen.getByRole('button', { name: 'Run again' }));
    expect(value.onRun).toHaveBeenCalled();
  });

  test('no run yet: the loops are listed as before, with "Run the model to see which loops matter"', () => {
    const onRun = vi.fn();
    render(withRanking({ status: 'none', stale: false, onRun, running: false, byStableId: new Map(), chipIds: new Set() },
      <LoopsSection allLoops={allLoops} model={covid} nameOf={nameOf} />));
    expect(screen.queryAllByTestId('loop-share')).toHaveLength(0);
    expect(screen.getByTestId('loop-ranking-notice').textContent).toMatch(/Run the model to see which loops matter/);
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(onRun).toHaveBeenCalled();
  });

  test('outside the Design canvas (no ranking context) nothing changes', () => {
    render(<LoopsSection allLoops={allLoops} model={covid} nameOf={nameOf} />);
    expect(screen.queryByTestId('loop-ranking-notice')).toBeNull();
    expect(screen.queryAllByTestId('loop-share')).toHaveLength(0);
  });
});

describe('Design canvas loop chips', () => {
  test('Design opens with loop labels off, even when they were on last time', () => {
    localStorage.setItem('sd.pref.loopLabels', 'true');
    localStorage.setItem(`sd.viewPrefs.${covid.id || ''}`, JSON.stringify({ showLoopLabels: true, showCausalLinks: true }));
    const { container } = render(<VisualDesigner model={covid} onChange={() => {}} />);
    expect(viewCheckbox(/Loop labels/).checked).toBe(false);
    closeViewMenu();
    expect(chips(container)).toHaveLength(0);
  });

  const chips = container => container.querySelectorAll(`.react-flow__node[data-id^="${loopLabelNodeId('')}"]`);

  test(`with a ranked run, only the top ${CANVAS_CHIP_LOOPS} loops that matter get a chip, not all 37`, async () => {
    const { container } = render(
      <VisualDesigner model={covid} onChange={() => {}} loopRun={{ result, model: covid, current: true }} onRunForLoops={() => {}} />,
    );
    toggleViewOption(/Loop labels/);
    await waitFor(() => expect(chips(container).length).toBeGreaterThan(0));
    expect(chips(container).length).toBeLessThanOrEqual(CANVAS_CHIP_LOOPS);
    const top = new Set(ranking.loops.filter(l => l.matters).slice(0, CANVAS_CHIP_LOOPS).map(l => l.stableId));
    for (const chip of chips(container)) expect(top.has(chip.getAttribute('data-id').slice(loopLabelNodeId('').length))).toBe(true);
  });

  test('without a run the chips are as before (one per loop)', async () => {
    const { container } = render(<VisualDesigner model={covid} onChange={() => {}} />);
    toggleViewOption(/Loop labels/);
    await waitFor(() => expect(chips(container).length).toBeGreaterThan(CANVAS_CHIP_LOOPS));
  });
});

describe('Design loops panel — same controls as Run → Dominance', () => {
  test('search, "through a variable" and type narrow the list, with a count', () => {
    render(withRanking(ready(), <LoopsSection allLoops={allLoops} model={covid} nameOf={nameOf} />));
    const matterCount = ranking.loops.filter(l => l.matters).length;
    expect(screen.getByTestId('loops-count').textContent).toBe(`${matterCount} of 37 loops matter`);

    fireEvent.change(screen.getByLabelText('Loops through'), { target: { value: 'target_distancing' } });
    const through = allLoops.filter(l => l.nodeIds.includes('target_distancing')).length;
    expect(screen.getByTestId('loops-count').textContent).toBe(`Showing ${through} of 37 loops`);

    fireEvent.change(screen.getByLabelText('Loops through'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Loop type'), { target: { value: 'R' } });
    expect(screen.getByTestId('loops-count').textContent).toBe(`Showing ${loops.reinforcing.length} of 37 loops`);

    fireEvent.change(screen.getByLabelText('Loop type'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Search loops'), { target: { value: 'no such loop' } });
    expect(screen.getByText('No loops match.')).toBeTruthy();
  });

  test('without a run the controls still work, and the count is just the number of loops', () => {
    render(<LoopsSection allLoops={allLoops} model={covid} nameOf={nameOf} />);
    expect(screen.getByTestId('loops-count').textContent).toBe('37 loops');
    fireEvent.change(screen.getByLabelText('Search loops'), { target: { value: 'distancing_increase' } });
    expect(screen.getByTestId('loops-count').textContent).toMatch(/^Showing [1-9]\d* of 37 loops$/);
  });
});

describe('Design on a model too complex to rank', () => {
  test('the loops panel says so before any run, offers no Run, and notes the list is partial', async () => {
    const { denseLoopModel } = await import('../fixtures/denseLoops.js');
    const m = denseLoopModel();
    const dense = detectLoops(m);
    const all = [...dense.reinforcing, ...dense.balancing];
    const value = { status: 'none', stale: false, onRun: vi.fn(), running: false, byStableId: new Map(), chipIds: new Set(),
      tooComplex: { reason: 'too-many-loops', loopsFound: all.length, truncated: true, unscored: 0 }, structureTruncated: true };
    render(withRanking(value, <LoopsSection allLoops={all.slice(0, 50)} model={m} nameOf={id => id} />));
    expect(screen.getByTestId('loop-ranking-notice').textContent).toMatch(/more than 10,000 feedback loops/);
    expect(screen.queryByRole('button', { name: 'Run' })).toBeNull();
    expect(screen.getByTestId('loops-truncated').textContent).toMatch(/this model has more/);
  });

  test('without a ranking the canvas draws at most 20 loop chips, never one per loop', async () => {
    const { denseLoopModel } = await import('../fixtures/denseLoops.js');
    const { UNRANKED_CHIP_LOOPS } = await import('../../src/ui/visual-designer/loopRankingContext.js');
    const m = denseLoopModel(5); // 84 loops: well under the cap, well over 20
    const { container } = render(<VisualDesigner model={m} onChange={() => {}} />);
    toggleViewOption(/Loop labels/);
    const chips = container.querySelectorAll(`.react-flow__node[data-id^="${loopLabelNodeId('')}"]`);
    expect(chips.length).toBe(UNRANKED_CHIP_LOOPS);
  });
});
