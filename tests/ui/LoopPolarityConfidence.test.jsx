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

test('polarity uncertainty lists links, opens them, and confirms drawn signs', () => {
  const model = {
    stocks: [{ id: 'hub', name: 'Hub' }], auxiliaries: [{ id: 'gate', name: 'gate' }, { id: 'x', name: 'x' }],
    causalLinks: [{ id: 'cl0', fromId: 'hub', toId: 'gate', polarity: '+' }, { id: 'cl1', fromId: 'gate', toId: 'x', polarity: '-', polaritySource: 'manual' }],
  };
  const links = [
    { id: 'cl0', fromId: 'hub', toId: 'gate', fromName: 'Hub', toName: 'gate', loops: 90, causalLinkId: 'cl0', polarity: '+' },
    { id: '__eq__gate__x', fromId: 'gate', toId: 'x', fromName: 'gate', toName: 'x', loops: 50, causalLinkId: null, polarity: null },
    ...Array.from({ length: 5 }, (_, i) => ({ id: `e${i}`, fromId: 'gate', toId: 'x', fromName: `v${i}`, toName: 'x', loops: 10 - i, causalLinkId: null, polarity: null })),
  ];
  const validation = { warnings: ['Loop polarity uncertain: 300 of 311 loops, so R/B labels are provisional.'], polarityUncertainty: { loopCount: 311, uncertainCount: 300, truncated: false, uncertainLabels: [], links } };
  const onSelect = vi.fn(), onConfirmSigns = vi.fn();
  render(<ModelHealthPanel validation={validation} model={model} onSelect={onSelect} onConfirmSigns={onConfirmSigns} />);
  fireEvent.click(screen.getByText(/Structure & orphans/));
  expect(screen.getByTestId('polarity-uncertainty').textContent).toContain('Loop polarity uncertain: 300 of 311 loops are marked R?/B?');
  expect(screen.queryByText(/R1\?/)).toBeNull();
  expect(screen.queryByText('v4 → x')).toBeNull();
  fireEvent.click(screen.getByText('Show 2 more links'));
  expect(screen.getByText('v4 → x')).toBeTruthy();
  fireEvent.click(screen.getByText('Hub → gate'));
  expect(onSelect).toHaveBeenLastCalledWith('cl0', 'causalLink');
  fireEvent.click(screen.getByText('gate → x'));
  expect(onSelect).toHaveBeenLastCalledWith('x', 'auxiliary');
  fireEvent.click(screen.getByText('Confirm the drawn signs on 1 arrow'));
  expect(onConfirmSigns).toHaveBeenCalledWith(['cl0']);
});
