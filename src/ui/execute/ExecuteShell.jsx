import React, { useState } from 'react';
import ExecutePanel from './ExecutePanel.jsx';
import SensitivityPanel from './SensitivityPanel.jsx';
import ScenarioPanel from './ScenarioPanel.jsx';
import AIInsightsPanel from './AIInsightsPanel.jsx';
import TimeScrubber from './TimeScrubber.jsx';
import VisualDesigner from '../visual-designer/VisualDesigner.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

const TABS = [
  { key: 'run', label: 'Run' },
  { key: 'sensitivity', label: 'Sensitivity' },
  { key: 'scenarios', label: 'Scenarios' },
  { key: 'replay', label: 'Replay' },
  { key: 'ai', label: 'AI Insights' },
];

function SubTab({ label, active, onClick, d }) {
  return React.createElement('button', {
    onClick,
    style: {
      padding: '10px 16px', minHeight: '40px', boxSizing: 'border-box', border: 'none', background: 'none', cursor: 'pointer',
      fontSize: t.fontSize.sm, fontWeight: active ? t.fontWeight.semibold : t.fontWeight.normal,
      color: active ? d.accent : d.textMuted,
      borderBottom: active ? `2px solid ${d.accent}` : '2px solid transparent',
      marginBottom: '-1px', whiteSpace: 'nowrap', flexShrink: 0,
    },
  }, label);
}

// Owns the state that's shared across the Run / Sensitivity / Scenarios /
// Replay / AI Insights sub-tabs — the last completed run, the latest
// sensitivity sweep, and every successful scenario-comparison run — so
// AIInsightsPanel (previously unreachable dead code) has real data to work
// with, and Replay (see ADR-010) has a result to scrub through.
export default function ExecuteShell({ model, modelId, validationErrors, userId, onChange }) {
  const { C: d } = useTheme();
  const [tab, setTab] = useState('run');
  const [lastResult, setLastResult] = useState(null);
  const [sensitivityResults, setSensitivityResults] = useState(null);
  const [allRunResults, setAllRunResults] = useState([]);
  const [scrubIndex, setScrubIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  return React.createElement('div', { style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 } },
    React.createElement('div', {
      style: { display: 'flex', background: d.surfaceAlt, borderBottom: `1px solid ${d.border}`, paddingLeft: t.space.lg, flexShrink: 0, overflowX: 'auto' },
    },
      ...TABS.map(tb => React.createElement(SubTab, { key: tb.key, label: tb.label, active: tab === tb.key, onClick: () => setTab(tb.key), d })),
    ),
    tab === 'replay'
      ? React.createElement('div', { style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } },
        !lastResult
          ? React.createElement('p', { style: { padding: t.space.lg, color: d.textMuted, fontSize: t.fontSize.sm } }, 'Run the model first (Run tab) to replay it on the canvas.')
          : React.createElement('div', { style: { flex: 1, minHeight: 0 } },
            React.createElement(VisualDesigner, { model, onChange, simulationResult: lastResult, scrubIndex }),
          ),
        lastResult && React.createElement(TimeScrubber, { result: lastResult, index: scrubIndex, onIndexChange: setScrubIndex, playing, onPlayingChange: setPlaying }),
      )
      : React.createElement('div', { style: { flex: 1, overflowY: 'auto', minHeight: 0, background: d.bg } },
        tab === 'run' && React.createElement(ExecutePanel, { model, validationErrors, userId, onResult: setLastResult }),
        tab === 'sensitivity' && React.createElement(SensitivityPanel, { model, onResults: setSensitivityResults }),
        tab === 'scenarios' && React.createElement(ScenarioPanel, { model, modelId, userId, onResults: setAllRunResults }),
        tab === 'ai' && React.createElement(AIInsightsPanel, { model, result: lastResult, sensitivityResults, allRunResults }),
      ),
  );
}
