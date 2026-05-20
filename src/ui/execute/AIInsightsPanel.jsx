import React, { useState } from 'react';
import { callLLM } from '../../llm/apiClient.js';
import { buildNarrativePrompt, buildLoopAnalysisPrompt, buildSensitivityPrompt, buildComparisonPrompt, buildResultsQueryPrompt } from '../../llm/prompts.js';
import { detectLoops } from '../../engine/loops.js';
import t from '../shared/tokens.js';

function Tab({ label, active, onClick, disabled }) {
  return React.createElement('button', {
    onClick, disabled,
    style: {
      padding: '8px 14px', border: 'none', background: 'none', cursor: disabled ? 'default' : 'pointer',
      fontSize: t.fontSize.sm, fontWeight: active ? t.fontWeight.semibold : t.fontWeight.normal,
      color: disabled ? '#ccc' : active ? t.navy : '#666',
      borderBottom: active ? `2px solid ${t.navy}` : '2px solid transparent',
    },
  }, label);
}

function TextArea({ text, loading, error }) {
  if (loading) return React.createElement('p', { style: { color: '#888', fontSize: t.fontSize.sm } }, 'Generating analysis…');
  if (error) return React.createElement('p', { style: { color: t.danger, fontSize: t.fontSize.sm } }, 'Analysis unavailable. Try again.');
  if (!text) return null;
  return React.createElement('div', { style: { fontSize: t.fontSize.sm, lineHeight: 1.7, color: '#333' } },
    ...text.split('\n').filter(Boolean).map((p, i) => React.createElement('p', { key: i, style: { margin: '0 0 8px' } }, p)),
  );
}

export default function AIInsightsPanel({ model, result, sensitivityResults = null, allRunResults = [] }) {
  const [activeTab, setActiveTab] = useState('Narrative');
  const [texts, setTexts] = useState({});
  const [loading, setLoading] = useState({});
  const [errors, setErrors] = useState({});
  const [question, setQuestion] = useState('');
  const [qaHistory, setQaHistory] = useState([]);

  const loops = detectLoops(model);
  const hasLoops = loops.reinforcing.length + loops.balancing.length > 0;

  async function generate(tab, prompt, maxTokens) {
    setLoading(l => ({ ...l, [tab]: true }));
    setErrors(e => ({ ...e, [tab]: null }));
    try {
      const text = await callLLM(prompt, maxTokens);
      setTexts(tx => ({ ...tx, [tab]: text }));
    } catch (err) {
      setErrors(e => ({ ...e, [tab]: err.message }));
    } finally {
      setLoading(l => ({ ...l, [tab]: false }));
    }
  }

  async function handleAsk() {
    if (!question.trim() || !result) return;
    const q = question.trim();
    setQuestion('');
    setLoading(l => ({ ...l, Ask: true }));
    try {
      const text = await callLLM(buildResultsQueryPrompt(model, result, q), 450);
      setQaHistory(h => [...h, { q, a: text }]);
    } catch (_) {
      setQaHistory(h => [...h, { q, a: 'Unable to answer. Please try again.' }]);
    } finally {
      setLoading(l => ({ ...l, Ask: false }));
    }
  }

  const config = model.experimentDefaults || {};

  return React.createElement('div', { style: { display: 'flex', flexDirection: 'column', height: '100%', fontFamily: t.fontFamily } },
    React.createElement('div', { style: { display: 'flex', borderBottom: `1px solid ${t.surface.border}`, flexShrink: 0 } },
      React.createElement(Tab, { label: 'Narrative', active: activeTab === 'Narrative', onClick: () => setActiveTab('Narrative'), disabled: !result }),
      React.createElement(Tab, { label: 'Loops', active: activeTab === 'Loops', onClick: () => setActiveTab('Loops'), disabled: !result || !hasLoops }),
      React.createElement(Tab, { label: 'Sensitivity', active: activeTab === 'Sensitivity', onClick: () => setActiveTab('Sensitivity'), disabled: !sensitivityResults }),
      React.createElement(Tab, { label: 'Compare', active: activeTab === 'Compare', onClick: () => setActiveTab('Compare'), disabled: allRunResults.length < 2 }),
      React.createElement(Tab, { label: 'Ask', active: activeTab === 'Ask', onClick: () => setActiveTab('Ask'), disabled: !result }),
    ),
    React.createElement('div', { style: { flex: 1, overflowY: 'auto', padding: t.space.lg } },
      activeTab === 'Narrative' && React.createElement('div', null,
        React.createElement('button', {
          onClick: () => generate('Narrative', buildNarrativePrompt(model, config, result), 450),
          disabled: loading.Narrative,
          style: { marginBottom: t.space.md, padding: '6px 14px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.sm },
        }, loading.Narrative ? 'Generating…' : texts.Narrative ? 'Regenerate' : 'Generate Narrative'),
        React.createElement(TextArea, { text: texts.Narrative, loading: loading.Narrative, error: errors.Narrative }),
      ),
      activeTab === 'Loops' && React.createElement('div', null,
        !hasLoops && React.createElement('p', { style: { color: '#888', fontSize: t.fontSize.sm } }, 'No feedback loops detected in this model.'),
        hasLoops && React.createElement('div', null,
          React.createElement('button', {
            onClick: () => generate('Loops', buildLoopAnalysisPrompt(model, result), 500),
            disabled: loading.Loops,
            style: { marginBottom: t.space.md, padding: '6px 14px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.sm },
          }, loading.Loops ? 'Analysing…' : 'Analyse Loops'),
          React.createElement(TextArea, { text: texts.Loops, loading: loading.Loops, error: errors.Loops }),
        ),
      ),
      activeTab === 'Sensitivity' && React.createElement('div', null,
        !sensitivityResults && React.createElement('p', { style: { color: '#888', fontSize: t.fontSize.sm } }, 'Run a sensitivity analysis first.'),
      ),
      activeTab === 'Compare' && React.createElement('div', null,
        allRunResults.length < 2 && React.createElement('p', { style: { color: '#888', fontSize: t.fontSize.sm } }, 'Run at least two scenarios to compare.'),
      ),
      activeTab === 'Ask' && React.createElement('div', null,
        ...qaHistory.map((item, i) => React.createElement('div', { key: i, style: { marginBottom: t.space.md } },
          React.createElement('p', { style: { fontWeight: t.fontWeight.medium, fontSize: t.fontSize.sm, color: t.navy } }, item.q),
          React.createElement('p', { style: { fontSize: t.fontSize.sm, color: '#444', marginLeft: '12px', lineHeight: 1.6 } }, item.a),
        )),
        React.createElement('div', { style: { display: 'flex', gap: t.space.sm } },
          React.createElement('input', {
            type: 'text', value: question, onChange: e => setQuestion(e.target.value),
            onKeyDown: e => e.key === 'Enter' && handleAsk(),
            placeholder: 'Ask a question about this run…',
            style: { flex: 1, padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.sm },
          }),
          React.createElement('button', {
            onClick: handleAsk, disabled: loading.Ask || !question.trim(),
            style: { padding: '7px 14px', background: t.navy, color: t.white, border: 'none', borderRadius: t.radius.md, cursor: 'pointer', fontSize: t.fontSize.sm },
          }, loading.Ask ? '…' : 'Ask'),
        ),
      ),
    ),
  );
}
