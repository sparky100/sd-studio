import { warningTarget } from '../../src/ui/visual-designer/panels/warningTarget.js';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import ModelHealthPanel from '../../src/ui/visual-designer/panels/ModelHealthPanel.jsx';
import LoopsSection from '../../src/ui/visual-designer/panels/LoopsSection.jsx';
afterEach(cleanup);
test('uncertain loop label is qualified in Design', () => {
  render(<LoopsSection model={{}} allLoops={[{ id: 'R1', label: 'R1?', type: 'R', stableId: 'l', nodeIds: ['a', 'b'], polarityUncertain: true }]} />);
  fireEvent.click(screen.getByRole('button', { name: /Advanced: structural cycles/ }));
  expect(screen.getByText('Reinforcing (polarity uncertain) · 2 variables')).toBeTruthy();
});
test('drift warning offers a bulk refresh when editable', () => {
  const refresh = vi.fn();
  const validation = { warnings: ["Causal link 'Inventory' → 'orders' (+): the equation implies '-' — the arrow's polarity may be out of date."] };
  render(<ModelHealthPanel validation={validation} onRefreshPolarities={refresh} />);
  fireEvent.click(screen.getByText('Update arrow polarities from equations'));
  expect(refresh).toHaveBeenCalledOnce();
});
test('read-only health provides no mutation action', () => {
  render(<ModelHealthPanel validation={{ warnings: ["The arrow's polarity may be out of date."] }} />);
  expect(screen.queryByText('Update arrow polarities from equations')).toBeNull();
});

test('equation-only evidence warning opens its consumer equation', () => {
  const model = { stocks: [{ id: 's', name: 'Inventory' }], flows: [{ id: 'f', name: 'orders' }] };
  expect(warningTarget(model, "Causal link 'Inventory' → 'orders': participates in 2 feedback loops but has no evidence or assumption backing it.")).toEqual({ id: 'f', kind: 'flow' });
});
