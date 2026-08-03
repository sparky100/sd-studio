import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import LiveParameterSliders from '../../src/ui/execute/LiveParameterSliders.jsx';

beforeAll(() => {
  window.matchMedia = query => ({
    matches: false,
    media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
});
afterEach(cleanup);

const model = {
  constants: [
    { id: 'c1', name: 'Growth rate', value: 0.05, units: '1/year' },
    { id: 'c2', name: 'Initial population', value: 1000, units: 'people' },
  ],
  stocks: [], flows: [], auxiliaries: [], tableFunctions: [],
  subscriptRanges: [],
};

function setup(overrides = {}) {
  const onRunWithOverrides = vi.fn();
  render(<LiveParameterSliders model={model} onRunWithOverrides={onRunWithOverrides} {...overrides} />);
  return { onRunWithOverrides };
}

describe('LiveParameterSliders', () => {
  test('renders all parameter sliders by default', () => {
    setup();
    expect(screen.getByRole('slider', { name: 'Growth rate' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Initial population' })).toBeTruthy();
  });

  test('header toggle collapses and expands the parameter list', () => {
    setup();
    const toggle = screen.getByRole('button', { expanded: true });
    fireEvent.click(toggle);
    expect(screen.queryByRole('slider')).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByRole('slider', { name: 'Growth rate' })).toBeTruthy();
  });

  test('returns null when there are no overridable constants', () => {
    const { container } = render(<LiveParameterSliders model={{ ...model, constants: [] }} onRunWithOverrides={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });
});
