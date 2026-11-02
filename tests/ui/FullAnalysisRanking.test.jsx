import { afterEach, expect, test } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useFullLoopAnalysis } from '../../src/ui/shared/useFullLoopAnalysis.js';
import { useLoopRanking } from '../../src/ui/shared/useLoopRanking.js';
import { buildModel } from '../../src/engine/index.js';
afterEach(cleanup);
const model = () => ({ stocks: [{ id: 's', name: 'Stock', initialEquation: '10' }],
  flows: [{ id: 'f', name: 'Adjustment', equation: '(100 - Perceived) / 2', destStockId: 's', biflow: true }],
  auxiliaries: [{ id: 'p', name: 'Perceived', equation: 'SMOOTH(Stock, 2)' }], constants: [], causalLinks: [], tableFunctions: [],
  experimentDefaults: { startTime: 0, stopTime: 4, dt: 0.25, integrationMethod: 'euler' } });

function View({ m, result, rankingModel = m }) {
  const full = useFullLoopAnalysis(m, result);
  const ranking = useLoopRanking(rankingModel, result);
  return <><button onClick={() => full.start()}>Analyse whole model</button><button onClick={() => full.start('s')}>Analyse one output</button>
    <div data-testid="ranking-method">{ranking.ranking?.method || 'quick'}</div>
    <div data-testid="ranking-paths">{ranking.ranking?.loops.map(l => l.nodeIds.join('>')).join(',')}</div></>;
}
test('completed whole-model analysis updates a mounted ranking, survives remount and rejects a different structure', async () => {
  const m = model(), result = buildModel(m).run();
  const mounted = render(<View m={m} result={result} rankingModel={JSON.parse(JSON.stringify(m))} />);
  expect(screen.getByTestId('ranking-method').textContent).toBe('quick');
  fireEvent.click(screen.getByText('Analyse whole model'));
  await waitFor(() => expect(screen.getByTestId('ranking-method').textContent).toBe('full'));
  expect(screen.getByTestId('ranking-paths').textContent).toContain('s');
  mounted.unmount();
  const reopened = render(<View m={{ ...m, notes: 'Changed description only' }} result={result} />);
  expect(screen.getByTestId('ranking-method').textContent).toBe('full');
  reopened.rerender(<View m={{ ...m, flows: m.flows.map(f => ({ ...f, equation: 'Stock / 2' })) }} result={result} />);
  await waitFor(() => expect(screen.getByTestId('ranking-method').textContent).toBe('quick'));
});
test('output-specific analysis does not silently become the whole-model ranking', () => {
  const m = model(), result = buildModel(m).run();
  render(<View m={m} result={result} />);
  fireEvent.click(screen.getByText('Analyse one output'));
  expect(screen.getByTestId('ranking-method').textContent).toBe('quick');
});
