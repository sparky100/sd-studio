import React, { useState, useEffect, useRef } from 'react';
import StocksTab from './StocksTab.jsx';
import FlowsTab from './FlowsTab.jsx';
import AuxiliariesTab from './AuxiliariesTab.jsx';
import ConstantsTab from './ConstantsTab.jsx';
import TableFunctionsTab from './TableFunctionsTab.jsx';
import SubscriptsTab from './SubscriptsTab.jsx';
import SectorsTab from './SectorsTab.jsx';
import GoalsTab from './GoalsTab.jsx';
import ExperimentTab from './ExperimentTab.jsx';
import ValidationPanel from '../shared/ValidationPanel.jsx';
import { validateModel } from '../../engine/validator.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

const TABS = ['Stocks', 'Flows', 'Auxiliaries', 'Constants', 'Table Functions', 'Subscripts', 'Sectors', 'Goals', 'Experiment'];

export default function FormsEditor({ model, onChange, focusTableFunctionId, onClearFocus }) {
  const { C: d } = useTheme();
  const [activeTab, setActiveTab] = useState(focusTableFunctionId ? 'Table Functions' : 'Stocks');
  const { errors, warnings } = validateModel(model);
  const pendingFocus = useRef(focusTableFunctionId);
  if (focusTableFunctionId) pendingFocus.current = focusTableFunctionId;

  useEffect(() => {
    if (focusTableFunctionId) {
      setActiveTab('Table Functions');
      onClearFocus?.();
    }
  }, [focusTableFunctionId]);

  function renderTab() {
    switch (activeTab) {
      case 'Stocks':         return React.createElement(StocksTab,         { model, onChange });
      case 'Flows':          return React.createElement(FlowsTab,          { model, onChange });
      case 'Auxiliaries':    return React.createElement(AuxiliariesTab,    { model, onChange });
      case 'Constants':      return React.createElement(ConstantsTab,      { model, onChange });
      case 'Table Functions':return React.createElement(TableFunctionsTab, { model, onChange, initialSelectedId: activeTab === 'Table Functions' ? pendingFocus.current : undefined });
      case 'Subscripts':     return React.createElement(SubscriptsTab,     { model, onChange });
      case 'Sectors':        return React.createElement(SectorsTab,        { model, onChange });
      case 'Goals':          return React.createElement(GoalsTab,          { model, onChange });
      case 'Experiment':     return React.createElement(ExperimentTab,     { model, onChange, validationErrors: warnings });
      default: return null;
    }
  }

  return React.createElement('div', { style: { display: 'flex', flexDirection: 'column', height: '100%', background: d.bg } },
    // Tab bar
    React.createElement('div', { style: { display: 'flex', background: d.surfaceAlt, borderBottom: `1px solid ${d.border}`, flexShrink: 0, overflowX: 'auto' } },
      ...TABS.map(tab =>
        React.createElement('button', {
          key: tab, role: 'tab', 'aria-selected': activeTab === tab,
          onClick: () => setActiveTab(tab),
          style: {
            padding: '9px 16px', border: 'none', background: 'none', cursor: 'pointer',
            fontSize: t.fontSize.sm,
            fontWeight: activeTab === tab ? t.fontWeight.semibold : t.fontWeight.normal,
            color: activeTab === tab ? d.accent : d.textMuted,
            borderBottom: activeTab === tab ? `2px solid ${d.accent}` : '2px solid transparent',
            marginBottom: '-1px', whiteSpace: 'nowrap',
          },
        }, tab),
      ),
    ),
    // Validation banner
    (errors.length > 0 || warnings.length > 0) && React.createElement('div', { style: { padding: `${t.space.xs} ${t.space.lg}`, flexShrink: 0 } },
      React.createElement(ValidationPanel, { errors, warnings }),
    ),
    // Content
    React.createElement('div', { style: { flex: 1, overflowY: 'auto' } },
      renderTab(),
    ),
  );
}
