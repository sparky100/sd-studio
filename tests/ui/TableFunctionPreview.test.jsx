import { test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import TableFunctionPreview from '../../src/ui/editors/TableFunctionPreview.jsx';
afterEach(cleanup);
test('shows units, discrete steps and endpoint behaviour with inspectable values', () => {
  render(<TableFunctionPreview model={{ constants: [{id:'x', name:'Demand', units:'MW'}] }} item={{name:'Price', inputVariableId:'x', outputUnits:'GBP', interpolation:'discrete', extrapolation:'linear', xyData:[{x:0,y:2},{x:10,y:5}]}} />);
  expect(screen.getByRole('img').getAttribute('aria-label')).toContain('Demand (MW)');
  expect(screen.getByText('Price (GBP)')).toBeTruthy();
  expect(screen.getByText(/Discrete steps; holds endpoint/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', {name:'X 10, Y 5'}));
  expect(screen.getByText(/X 10, Y 5\./)).toBeTruthy();
});
