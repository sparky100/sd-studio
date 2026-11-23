import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import RunStopNotice from '../../src/ui/execute/RunStopNotice.jsx';
import { ThemeProvider } from '../../src/ui/shared/ThemeContext.jsx';

afterEach(cleanup);

const wrap = ui => render(<ThemeProvider themeId="light" onThemeChange={() => {}}>{ui}</ThemeProvider>);

const model = {
  experimentDefaults: { startDate: '2026-10-01', timeUnit: 'years', stopTime: 5 },
};

const stoppedResult = {
  meta: {
    stopped: { variableId: 's_Failed', variable: 'Failed', operator: '>=', threshold: 0.99, value: 0.9907, time: 1.144 },
  },
};

describe('RunStopNotice', () => {
  test('says when and why the run ended, in the model\'s own calendar', () => {
    wrap(<RunStopNotice model={model} result={stoppedResult} />);
    const notice = screen.getByTestId('run-stop-notice');
    expect(notice.textContent).toMatch(/Run stopped at .*2027/);
    expect(notice.textContent).toMatch(/Failed reached 0\.9907/);
    expect(notice.textContent).toMatch(/stop rule: >= 0\.99/);
    expect(notice.textContent).toMatch(/Nothing after this point is simulated/);
  });

  test('an undated model shows the stop time', () => {
    wrap(<RunStopNotice model={{ experimentDefaults: { timeUnit: 'unitless' } }} result={stoppedResult} />);
    expect(screen.getByTestId('run-stop-notice').textContent).toMatch(/t = 1\.144/);
  });

  test('renders nothing for a completed run', () => {
    wrap(<RunStopNotice model={model} result={{ meta: { stopped: null } }} />);
    expect(screen.queryByTestId('run-stop-notice')).toBeNull();
  });
});
