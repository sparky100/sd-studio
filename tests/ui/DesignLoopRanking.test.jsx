import { afterEach, beforeAll, expect, test, vi } from 'vitest';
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

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.matchMedia = query => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => { cleanup(); localStorage.clear(); });
const result = buildModel(covid, { ...covid.experimentDefaults, seed: 1, warmupPeriod: 0, stochasticTerms: false, outputVariables: [] }).run();
const ranking = loopRanking(computeLoopDominance(covid, result));
const detected = detectLoops(covid), allLoops = [...detected.reinforcing, ...detected.balancing];
const nameOf = id => [...covid.stocks, ...covid.flows, ...covid.auxiliaries].find(v => v.id === id)?.name || id;
const ready = extra => ({ status: 'ready', stale: false, onRun: vi.fn(), running: false, ...indexRanking(ranking), ...extra });
const withRanking = (value, ui) => <LoopRankingContext.Provider value={value}>{ui}</LoopRankingContext.Provider>;
const chips = container => container.querySelectorAll(`.react-flow__node[data-id^="${loopLabelNodeId('')}"]`);

test('only important loops are listed by default; minor and unranked structural paths are opt-in', () => {
  render(withRanking(ready(), <LoopsSection allLoops={allLoops} model={covid} nameOf={nameOf} />));
  const matters = ranking.loops.filter(l => l.matters);
  expect(screen.getAllByTestId('loop-share')).toHaveLength(Math.min(5, matters.length));
  while (screen.queryByRole('button', { name: 'See more influential loops' })) {
    fireEvent.click(screen.getByRole('button', { name: 'See more influential loops' }));
  }
  expect(screen.getAllByTestId('loop-browser-row')).toHaveLength(matters.length);
  expect(screen.queryByTestId('loops-count')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Advanced: structural cycles/ }));
  expect(screen.getByTestId('loops-count').textContent).toContain('structural cycles');
});

test('a stale run remains clearly labelled and offers Run again', () => {
  const value = ready({ stale: true });
  render(withRanking(value, <LoopsSection allLoops={allLoops} model={covid} nameOf={nameOf} />));
  expect(screen.getByTestId('loop-ranking-notice').textContent).toMatch(/before your last edit/);
  fireEvent.click(screen.getByRole('button', { name: 'Run again' }));
  expect(value.onRun).toHaveBeenCalled();
});

test('without a run there is no invented main-loop ranking', () => {
  const value = { status: 'none', onRun: vi.fn(), byStableId: new Map() };
  render(withRanking(value, <LoopsSection allLoops={allLoops} model={covid} nameOf={nameOf} />));
  expect(screen.queryAllByTestId('loop-browser-row')).toHaveLength(0);
  expect(screen.getByTestId('loop-ranking-notice').textContent).toMatch(/Run the model/);
  fireEvent.click(screen.getByRole('button', { name: 'Run' }));
  expect(value.onRun).toHaveBeenCalled();
});

test('a capped catalogue is kept under Advanced and directs the user to full analysis', () => {
  const value = { status: 'none', tooComplex: { reason: 'too-many-loops' }, structureTruncated: true, byStableId: new Map() };
  render(withRanking(value, <LoopsSection allLoops={allLoops} model={covid} nameOf={nameOf} />));
  expect(screen.getByTestId('loop-ranking-notice').textContent).toMatch(/Run full loop analysis/);
  expect(screen.queryByTestId('loops-truncated')).toBeNull();
  expect(screen.queryAllByTestId('loop-browser-row')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: /Advanced: structural cycles/ }));
  expect(screen.getByTestId('loops-truncated').textContent).toMatch(/Search limit reached/);
});

test('a model the quick analysis cannot rank offers the full analysis in place', () => {
  const value = ready({ tooComplex: { reason: 'too-many-loops' }, byStableId: new Map(), onOpenDominance: vi.fn() });
  render(withRanking(value, <LoopsSection allLoops={allLoops} model={covid} nameOf={nameOf} />));
  // The analysis that can rank the model is one click away, here, rather
  // than a signpost to another tab.
  fireEvent.click(screen.getByRole('button', { name: 'Run full loop analysis' }));
  expect(value.onRun).toHaveBeenCalled();
  expect(screen.getByTestId('loop-ranking-notice').textContent).toMatch(/can’t rank this model’s loops/);
});

test('loop-label preference still starts off', () => {
  localStorage.setItem(`sd.viewPrefs.${covid.id || ''}`, JSON.stringify({ showLoopLabels: true, showCausalLinks: true }));
  const { container } = render(<VisualDesigner model={covid} onChange={() => {}} />);
  expect(viewCheckbox(/Loop labels/).checked).toBe(false);
  closeViewMenu(); expect(chips(container)).toHaveLength(0);
});

test('with a ranked run, only the top important loops receive canvas chips', async () => {
  const { container } = render(<VisualDesigner model={covid} onChange={() => {}} loopRun={{ result, model: covid, current: true }} />);
  toggleViewOption(/Loop labels/);
  await waitFor(() => expect(chips(container).length).toBeGreaterThan(0));
  expect(chips(container).length).toBeLessThanOrEqual(CANVAS_CHIP_LOOPS);
  const important = new Set(ranking.loops.filter(l => l.matters).map(l => l.stableId));
  for (const chip of chips(container)) expect(important.has(chip.dataset.id.slice(loopLabelNodeId('').length))).toBe(true);
});

test('without a ranking only named mechanisms receive chips, not arbitrary shortest loops', () => {
  const loop = allLoops[0];
  const m = { ...covid, loopNames: { [loop.stableId]: 'Adoption response' } };
  const { container } = render(<VisualDesigner model={m} onChange={() => {}} />);
  toggleViewOption(/Loop labels/);
  expect(chips(container)).toHaveLength(1);
  expect(chips(container)[0].dataset.id).toBe(loopLabelNodeId(loop.stableId));
});
