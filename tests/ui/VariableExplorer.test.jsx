import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import VariableExplorer from '../../src/ui/visual-designer/VariableExplorer.jsx';

afterEach(cleanup);

const baseProps = {
  model: {
    stocks: [{ id: 's1', name: 'reservoir' }],
    flows: [],
    auxiliaries: [],
    constants: [],
    tableFunctions: [],
  },
  visibleTypes: new Set(['stock', 'flow', 'auxiliary', 'constant', 'tableFunction']),
  onToggleType: () => {},
  collapsed: false,
  onCollapsedChange: () => {},
  isMobile: false,
  readOnly: false,
};

describe('VariableExplorer width', () => {
  test('panel width follows the width prop (px)', () => {
    const { container } = render(<VariableExplorer {...baseProps} width={320} />);
    expect(container.firstChild.style.width).toBe('320px');
  });

  test('defaults to 220px when no width prop is given', () => {
    const { container } = render(<VariableExplorer {...baseProps} />);
    expect(container.firstChild.style.width).toBe('220px');
  });

  test('mobile uses the viewport-relative min() cap, not a pixel width', () => {
    const { container } = render(<VariableExplorer {...baseProps} isMobile width={320} />);
    expect(container.firstChild.style.width).toBe('min(220px, 78vw)');
  });

  test('right-edge resize handle renders when onResizeStart is provided and fires it on drag start', () => {
    const onResizeStart = vi.fn();
    const { container } = render(<VariableExplorer {...baseProps} onResizeStart={onResizeStart} />);
    const handle = container.querySelector('div[style*="col-resize"]');
    expect(handle).toBeTruthy();
    fireEvent.mouseDown(handle, { clientX: 100 });
    expect(onResizeStart).toHaveBeenCalledTimes(1);
  });

  test('no resize handle when onResizeStart is absent', () => {
    const { container } = render(<VariableExplorer {...baseProps} />);
    expect(container.querySelector('div[style*="col-resize"]')).toBeNull();
  });

  test('no resize handle on phones even when onResizeStart is passed', () => {
    const { container } = render(<VariableExplorer {...baseProps} isMobile onResizeStart={vi.fn()} />);
    expect(container.querySelector('div[style*="col-resize"]')).toBeNull();
  });
});
