import React, { useState } from 'react';
import StocksTab from './StocksTab.jsx';
import FlowsTab from './FlowsTab.jsx';
import AuxiliariesTab from './AuxiliariesTab.jsx';
import ConstantsTab from './ConstantsTab.jsx';
import TableFunctionsTab from './TableFunctionsTab.jsx';
import GoalsTab from './GoalsTab.jsx';
import ExperimentTab from './ExperimentTab.jsx';
import ValidationPanel from '../shared/ValidationPanel.jsx';
import { validateModel } from '../../engine/validator.js';
import t from '../shared/tokens.js';

const TABS = ['Stocks', 'Flows', 'Auxiliaries', 'Constants', 'Table Functions', 'Goals', 'Experiment'];

export default function FormsEditor({ model, onChange }) {
  const [activeTab, setActiveTab] = useState('Stocks');

  const { errors, warnings } = validateModel(model);

  function renderTab() {
    switch (activeTab) {
      case 'Stocks': return React.createElement(StocksTab, { model, onChange });
      case 'Flows': return React.createElement(FlowsTab, { model, onChange });
      case 'Auxiliaries': return React.createElement(AuxiliariesTab, { model, onChange });
      case 'Constants': return React.createElement(ConstantsTab, { model, onChange });
      case 'Table Functions': return React.createElement(TableFunctionsTab, { model, onChange });
      case 'Goals': return React.createElement(GoalsTab, { model, onChange });
      case 'Experiment': return React.createElement(ExperimentTab, { model, onChange, validationErrors: warnings });
      default: return null;
    }
  }

  return React.createElement('div', { style: { display: 'flex', flexDirection: 'column', height: '100%' } },
    // Tab bar
    React.createElement('div', { style: { display: 'flex', borderBottom: `2px solid ${t.surface.border}`, background: t.surface.panel, flexShrink: 0 } },
      ...TABS.map(tab =>
        React.createElement('button', {
          key: tab, role: 'tab', 'aria-selected': activeTab === tab,
          onClick: () => setActiveTab(tab),
          style: {
            padding: '10px 16px', border: 'none', background: 'none', cursor: 'pointer',
            fontSize: t.fontSize.sm, fontWeight: activeTab === tab ? t.fontWeight.semibold : t.fontWeight.normal,
            color: activeTab === tab ? t.navy : '#666',
            borderBottom: activeTab === tab ? `2px solid ${t.navy}` : '2px solid transparent',
            marginBottom: '-2px', whiteSpace: 'nowrap',
          },
        }, tab),
      ),
    ),

    // Validation panel
    React.createElement('div', { style: { padding: `${t.space.sm} ${t.space.lg} 0`, flexShrink: 0 } },
      React.createElement(ValidationPanel, { errors, warnings }),
    ),

    // Tab content
    React.createElement('div', { style: { flex: 1, overflowY: 'auto' } },
      renderTab(),
    ),
  );
}
