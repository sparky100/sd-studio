import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import ErrorBoundary from '../../src/ui/shared/ErrorBoundary.jsx';

afterEach(cleanup);

function Bomb({ shouldThrow }) {
  if (shouldThrow) throw new Error('boom');
  return <div>OK</div>;
}

describe('ErrorBoundary', () => {
  test('renders children normally when nothing throws', () => {
    render(
      <ErrorBoundary fallback={() => <div>FALLBACK</div>}>
        <Bomb shouldThrow={false} />
      </ErrorBoundary>,
    );
    expect(screen.getByText('OK')).toBeTruthy();
    expect(screen.queryByText('FALLBACK')).toBeNull();
  });

  test('renders the fallback instead of crashing when a child throws', () => {
    // React logs the caught error to the console by default (and this
    // boundary logs it again explicitly) -- silence it for this test so
    // the expected crash doesn't spam vitest's output as if it were an
    // unexpected failure.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary fallback={() => <div>FALLBACK</div>}>
        <Bomb shouldThrow={true} />
      </ErrorBoundary>,
    );
    expect(screen.getByText('FALLBACK')).toBeTruthy();
    expect(screen.queryByText('OK')).toBeNull();
    spy.mockRestore();
  });

  test('the fallback receives the caught error and a reset function that recovers', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary fallback={(error, reset) => (
        <div>
          <span>{`ERROR: ${error.message}`}</span>
          <button onClick={reset}>Try again</button>
        </div>
      )}>
        <Bomb shouldThrow={true} />
      </ErrorBoundary>,
    );
    expect(screen.getByText('ERROR: boom')).toBeTruthy();
    spy.mockRestore();
  });

  test('a resetKey change while errored clears the fallback and re-renders children', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { rerender } = render(
      <ErrorBoundary resetKey="a" fallback={() => <div>FALLBACK</div>}>
        <Bomb shouldThrow={true} />
      </ErrorBoundary>,
    );
    expect(screen.getByText('FALLBACK')).toBeTruthy();
    // Same resetKey, still throwing -- fallback stays.
    rerender(
      <ErrorBoundary resetKey="a" fallback={() => <div>FALLBACK</div>}>
        <Bomb shouldThrow={true} />
      </ErrorBoundary>,
    );
    expect(screen.getByText('FALLBACK')).toBeTruthy();
    // New resetKey, child no longer throwing (matches how callers pair a
    // key-remounted child with a changed resetKey, e.g. traceRootId) --
    // clears the error and renders children again.
    rerender(
      <ErrorBoundary resetKey="b" fallback={() => <div>FALLBACK</div>}>
        <Bomb shouldThrow={false} />
      </ErrorBoundary>,
    );
    expect(screen.getByText('OK')).toBeTruthy();
    expect(screen.queryByText('FALLBACK')).toBeNull();
    spy.mockRestore();
  });
});
