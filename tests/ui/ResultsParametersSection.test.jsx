import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import ResultsParametersSection from '../../src/ui/execute/ResultsParametersSection.jsx';

afterEach(cleanup);

function model(overrides = {}) {
  return {
    stocks: [{ id: 's1', name: 'Inventory', initialEquation: '100' }],
    flows: [], auxiliaries: [],
    constants: [{ id: 'c1', name: 'Growth Rate', value: 0.05, description: 'How fast it grows' }],
    ...overrides,
  };
}

describe('ResultsParametersSection', () => {
  test('shows both constants and stock initial conditions', () => {
    render(<ResultsParametersSection model={model()} />);
    expect(screen.getByText('Growth Rate')).toBeTruthy();
    expect(screen.getByText('Inventory')).toBeTruthy();
    expect(screen.getByText('0.05')).toBeTruthy();
    expect(screen.getByText('100')).toBeTruthy();
  });

  test('a description renders as an info-icon tooltip, not inline text', () => {
    render(<ResultsParametersSection model={model()} />);
    expect(screen.queryByText('How fast it grows')).toBeNull();
    const icon = screen.getByTitle('How fast it grows');
    expect(icon).toBeTruthy();
  });

  test('a boolean constant shows ON/OFF, not a raw number', () => {
    const m = model({ constants: [{ id: 'c1', name: 'Feature Flag', value: 1, isBoolean: true }] });
    render(<ResultsParametersSection model={m} />);
    expect(screen.getByText('ON')).toBeTruthy();
  });

  test('a percent constant shows a formatted % value', () => {
    const m = model({ constants: [{ id: 'c1', name: 'Margin', value: 0.25, displayAsPercent: true }] });
    render(<ResultsParametersSection model={m} />);
    expect(screen.getByText('25%')).toBeTruthy();
  });

  test('a model with no parameters shows a plain message, not an empty box', () => {
    render(<ResultsParametersSection model={{ stocks: [], flows: [], auxiliaries: [], constants: [] }} />);
    expect(screen.getByText('No parameters.')).toBeTruthy();
  });

  test('renders flat (no sub-model group headers) when the model defines no sub-models', () => {
    render(<ResultsParametersSection model={model()} />);
    expect(screen.queryByText('Ungrouped')).toBeNull();
  });

  test('groups rows by sub-model when the model uses them', () => {
    const m = model({
      subModels: [{ id: 'sm1', name: 'Supply' }],
      constants: [
        { id: 'c1', name: 'Growth Rate', value: 0.05, subModelId: 'sm1' },
        { id: 'c2', name: 'Other Param', value: 1 }, // ungrouped
      ],
    });
    render(<ResultsParametersSection model={m} />);
    expect(screen.getByText('Supply')).toBeTruthy();
    expect(screen.getByText('Ungrouped')).toBeTruthy();
    expect(screen.getByText('Growth Rate')).toBeTruthy();
    expect(screen.getByText('Other Param')).toBeTruthy();
  });
});
