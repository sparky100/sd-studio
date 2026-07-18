import React, { useState } from 'react';
import ExecutePanel from './ExecutePanel.jsx';
import SensitivityPanel from './SensitivityPanel.jsx';
import ScenarioPanel from './ScenarioPanel.jsx';
import AIInsightsPanel from './AIInsightsPanel.jsx';
import t from '../shared/tokens.js';

const d = t.dark;
const TABS = [
  { key: 'run', label: 'Run' },
  { key: 'sensitivity', label: 'Sensitivity' },
  { key: 'scenarios', label: 'Scenarios' },
  { key: 'ai', label: 'AI Insights' },
];

function SubTab({ label, active, onClick }) {
  return React.createElement('button', {
    onClick,
    style: {
      padding: '7px 16px', border: 'none', background: 'none', cursor: 'pointer',
      fontSize: t.fontSize.sm, fontWeight: active ? t.fontWeight.semibold : t.fontWeight.normal,
      color: active ? d.accent : d.textMuted,
      borderBottom: active ? `2px solid ${d.accent}` : '2px solid transparent',
      marginBottom: '-1px',
    },
  }, label);
}

// Owns the state that's shared across the Run / Sensitivity / Scenarios / AI
// Insights sub-tabs — the last completed run, the latest sensitivity sweep,
// and every successful scenario-comparison run — so AIInsightsPanel (previously
// unreachable dead code) has real data to work with.
export default function ExecuteShell({ model, modelId, validationErrors, userId }) {
  const [tab, setTab] = useState('run');
  const [lastResult, setLastResult] = useState(null);
  const [sensitivityResults, setSensitivityResults] = useState(null);
  const [allRunResults, setAllRunResults] = useState([]);

  return React.createElement('div', { style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 } },
    React.createElement('div', {
      style: { display: 'flex', background: d.surfaceAlt, borderBottom: `1px solid ${d.border}`, paddingLeft: t.space.lg, flexShrink: 0 },
    },
      ...TABS.map(tb => React.createElement(SubTab, { key: tb.key, label: tb.label, active: tab === tb.key, onClick: () => setTab(tb.key) })),
    ),
    React.createElement('div', { style: { flex: 1, overflowY: 'auto', minHeight: 0, background: t.white } },
      tab === 'run' && React.createElement(ExecutePanel, { model, validationErrors, userId, onResult: setLastResult }),
      tab === 'sensitivity' && React.createElement(SensitivityPanel, { model, onResults: setSensitivityResults }),
      tab === 'scenarios' && React.createElement(ScenarioPanel, { model, modelId, userId, onResults: setAllRunResults }),
      tab === 'ai' && React.createElement(AIInsightsPanel, { model, result: lastResult, sensitivityResults, allRunResults }),
    ),
  );
}
