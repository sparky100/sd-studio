import React, { useState, useEffect } from 'react';
import { callLLM, callModelBuilder } from '../../llm/apiClient.js';
import { buildAIDesignerPrompt, buildAIDesignerSuggestionsPrompt, modelSummary } from '../../llm/prompts.js';
import { parseEquation } from '../../engine/equations.js';
import { validateModel } from '../../engine/validator.js';
import { backfillCausalLinks } from '../shared/equationCausalLinks.js';
import { ensureImportedModelLayout } from '../visual-designer/layoutPipeline.js';
import { restorePreservedFields } from './preservedFields.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { IconSparkles, IconCheck, IconCircleX } from '../shared/Icon.jsx';
import { useMediaQuery } from '../shared/useMediaQuery.js';
import { NODE_LABELS } from '../../shared/nodeLabels.js';

// Post-processor: if the LLM names a variable "contact_rate" but writes
// "const_contact_rate" in an equation, strip the prefix automatically.
const PREFIXES = ['const_', 'stock_', 'flow_', 'aux_', 'rate_', 'var_'];
function normalizeModelVars(model) {
  const allNames = new Set();
  for (const list of ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions']) {
    for (const v of (model[list] || [])) { if (v.name) allNames.add(v.name); }
  }
  // Also add any names that parse correctly (avoids false positives for function names, TIME, etc.)
  function fixEquation(eq) {
    if (!eq) return eq;
    const tokens = eq.split(/\b/);
    const fixed = tokens.map(t => {
      if (!/[a-zA-Z_]/.test(t[0])) return t; // not an identifier
      if (allNames.has(t) || t === 'TIME') return t; // already valid
      // Try stripping common prefixes
      for (const p of PREFIXES) {
        if (t.startsWith(p)) {
          const stripped = t.slice(p.length);
          if (allNames.has(stripped)) return stripped;
        }
        // Try adding prefix (equation uses "contact_rate" but var is "const_contact_rate")
        if (allNames.has(p + t)) return p + t;
      }
      return t; // can't fix, leave as-is (parser will error)
    });
    return fixed.join('');
  }
  // Per-element override equations (exceptEquations) get the same prefix
  // fixing as the variable's own main equation — otherwise a subscripted
  // variable's overrides would be the one equation field this pass misses.
  function fixExceptEquations(v) {
    if (!v.exceptEquations) return;
    for (const k of Object.keys(v.exceptEquations)) v.exceptEquations[k] = fixEquation(v.exceptEquations[k]);
  }
  for (const f of (model.flows || [])) { if (f.equation) f.equation = fixEquation(f.equation); fixExceptEquations(f); }
  for (const a of (model.auxiliaries || [])) { if (a.equation) a.equation = fixEquation(a.equation); fixExceptEquations(a); }
  for (const s of (model.stocks || [])) { if (s.initialEquation) s.initialEquation = fixEquation(s.initialEquation); fixExceptEquations(s); }
  return model;
}

const STATIC_SUGGESTIONS = [
  `Add a new ${NODE_LABELS.stock.singular.toLowerCase()} or ${NODE_LABELS.flow.singular.toLowerCase()}`,
  'Introduce a feedback loop',
  'Add a policy lever to test',
  'Simplify the model',
];

function isEmptyModel(model) {
  return !['stocks', 'flows', 'auxiliaries', 'constants'].some(k => (model?.[k] || []).length > 0);
}

function parseModelJson(text) {
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  const cleaned = jsonMatch ? jsonMatch[0] : text.replace(/```json?\n?/g, '').replace(/```/g, '').trim();
  return JSON.parse(cleaned); // throws SyntaxError on failure — caller handles it
}


export default function AIDesigner({ model, onChange }) {
  const { C: d } = useTheme();
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [candidate, setCandidate] = useState(null);
  const [candidateErrors, setCandidateErrors] = useState([]);
  const [suggestions, setSuggestions] = useState(STATIC_SUGGESTIONS);
  const [suggestLoading, setSuggestLoading] = useState(false);

  const hasExistingModel = !isEmptyModel(model);

  // Greet with a summary of the existing model instead of an empty chat,
  // so Describe mode reads as editing "this model" rather than starting over.
  useEffect(() => {
    if (hasExistingModel && messages.length === 0) {
      setMessages([{ role: 'assistant', content: `This model currently has:\n${modelSummary(model)}\n\nHow would you like to enhance it?` }]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.id]);

  async function fetchTailoredSuggestions() {
    if (suggestLoading) return;
    setSuggestLoading(true);
    try {
      let text = await callLLM(buildAIDesignerSuggestionsPrompt(model), 500);
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      text = jsonMatch ? jsonMatch[0] : text.replace(/```json?\n?/g, '').replace(/```/g, '').trim();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed) && parsed.length > 0) setSuggestions(parsed);
    } catch (_) {
      // Keep the existing (static) suggestions on failure.
    } finally {
      setSuggestLoading(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!input.trim() || loading) return;
    const userMsg = input.trim();
    setInput('');
    setLoading(true);
    const newMessages = [...messages, { role: 'user', content: userMsg }];
    setMessages(newMessages);

    try {
      const prompt = buildAIDesignerPrompt(userMsg, model, messages);
      const text = await callModelBuilder(prompt);

      let parsed;
      try {
        parsed = parseModelJson(text);
      } catch (e) {
        // Most likely a truncated response for a large/complex request — give
        // it one more shot before giving up, same as the validation-failure
        // self-correction retry below.
        console.error('AIDesigner: initial JSON parse failed, retrying', e, text);
        try {
          const retryPrompt = buildAIDesignerPrompt(
            `Your previous response could not be parsed as JSON (it may have been cut off or contained a syntax error). Return ONLY the complete, valid JSON object for the model — no commentary, no markdown fences.`,
            model, newMessages
          );
          const retryText = await callModelBuilder(retryPrompt);
          parsed = parseModelJson(retryText);
        } catch (retryErr) {
          console.error('AIDesigner: retry JSON parse also failed', retryErr, text);
          setMessages(m => [...m, { role: 'assistant', content: `Sorry, I couldn't generate a complete model for that description. Try simplifying it or breaking it into smaller pieces.` }]);
          setLoading(false);
          return;
        }
      }

      if (parsed.clarifyingQuestion) {
        setMessages(m => [...m, { role: 'assistant', content: parsed.clarifyingQuestion }]);
        setLoading(false);
        return;
      }

      if (parsed.error) {
        setMessages(m => [...m, { role: 'assistant', content: parsed.error }]);
        setLoading(false);
        return;
      }

      normalizeModelVars(parsed);
      const { errors } = validateModel(parsed);
      if (errors.length > 0) {
        // Self-correction attempt
        const errorDetail = errors.map(e => {
          if (e.includes('Unknown variable')) {
            const m = e.match(/Unknown variable '(\w+)'/);
            if (m) return `The equation references '${m[1]}' but no variable with that name exists. Try naming it '${m[1].replace(/^const_|^stock_|^flow_|^aux_/, '')}' instead.`;
          }
          return e;
        }).join('; ');
        const corrPrompt = buildAIDesignerPrompt(
          `The model has these validation errors. Fix them and return only the corrected JSON. Pay close attention to exact variable name matches — equations must use the EXACT variable name defined in stocks/flows/auxiliaries/constants, not "const_contact_rate" when the constant is named "contact_rate". Do not ask a clarifying question here — always return a corrected model. Errors: ${errorDetail}`,
          model, newMessages
        );
        try {
          const corrText = await callModelBuilder(corrPrompt);
          const corrParsed = parseModelJson(corrText);
          const { errors: corrErrors } = validateModel(corrParsed);
          if (corrErrors.length === 0) {
            setCandidate(corrParsed);
            setCandidateErrors([]);
            const corrAssumptionsNote = Array.isArray(corrParsed.parameterGuesses) && corrParsed.parameterGuesses.length > 0
              ? `\n\nAssumptions I made:\n${corrParsed.parameterGuesses.map(a => `- ${a}`).join('\n')}`
              : '';
            setMessages(m => [...m, { role: 'assistant', content: `I generated a model. Review the preview on the right.${corrAssumptionsNote}` }]);
          } else {
            setCandidateErrors(corrErrors);
            setMessages(m => [...m, { role: 'assistant', content: `The model could not be validated. Errors: ${corrErrors.join('; ')}. Please rephrase your description.` }]);
          }
        } catch (_) {
          setMessages(m => [...m, { role: 'assistant', content: `Could not generate a valid model. Please try again with more detail.` }]);
        }
      } else {
        setCandidate(parsed);
        setCandidateErrors([]);
        const assumptionsNote = Array.isArray(parsed.parameterGuesses) && parsed.parameterGuesses.length > 0
          ? `\n\nAssumptions I made:\n${parsed.parameterGuesses.map(a => `- ${a}`).join('\n')}`
          : '';
        setMessages(m => [...m, { role: 'assistant', content: `I generated a model. Review the preview on the right and accept or reject it.${assumptionsNote}` }]);
      }
    } catch (err) {
      setMessages(m => [...m, { role: 'assistant', content: `Error: ${err.message}` }]);
    } finally {
      setLoading(false);
    }
  }

  function accept() {
    if (!candidate) return;
    // Strip the LLM's "parameterGuesses" list — it's chat-facing context, not
    // part of the Loop model schema, and shouldn't leak into the saved
    // model_json. (Named "parameterGuesses", not "assumptions" — the model's
    // own "assumptions" field is structured evidence/assumption-tracking
    // data, a different thing entirely.)
    const { parameterGuesses, ...candidateModel } = candidate;
    const modelOnly = restorePreservedFields(candidateModel, model);
    // The LLM is instructed to include causalLinks (see buildAIDesignerPrompt
    // in src/llm/prompts.js), but nothing enforces it actually did — this is
    // a deterministic safety net that catches whatever it missed.
    // ensureImportedModelLayout (ADR-030): an AI-generated model has no
    // graph.nodes positions at all -- without this, every node falls
    // through to buildGraphFromModel's index-based autoPosition()
    // fallback, which has no coordination between a flow's index and its
    // stock's, and can render them overlapping. Runs the SAME SD-aware
    // lane layout the manual "⇄ Auto" button produces (not the older flat
    // dagre this used to call directly), so the freshly-generated model
    // opens looking like a deliberate layout, not a mid-relayout state.
    onChange(ensureImportedModelLayout({ ...modelOnly, causalLinks: backfillCausalLinks(modelOnly) }));
    setCandidate(null);
    setMessages(m => [...m, { role: 'assistant', content: 'Model accepted and applied.' }]);
  }

  function reject() {
    setCandidate(null);
    setMessages(m => [...m, { role: 'assistant', content: 'Model rejected. Describe what you want changed.' }]);
  }

  // Phones: stack the chat above the preview instead of squeezing both
  // into fixed 55%/45% side-by-side columns (unusable under ~300px each).
  return React.createElement('div', { style: { display: 'flex', flexDirection: isMobile ? 'column' : 'row', height: '100%', minHeight: 0, fontFamily: t.fontFamily } },
    // Chat panel
    React.createElement('div', {
      style: isMobile
        ? { flex: '0 0 45%', minHeight: 0, display: 'flex', flexDirection: 'column', borderBottom: `1px solid ${d.border}` }
        : { width: '55%', display: 'flex', flexDirection: 'column', borderRight: `1px solid ${d.border}` },
    },
      React.createElement('div', { style: { flex: 1, overflowY: 'auto', padding: t.space.lg } },
        messages.length === 0 && React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm } },
          'Describe a system in natural language, e.g. "Model a simple SIR epidemic with 10,000 people."'),
        ...messages.map((m, i) => React.createElement('div', {
          key: i,
          style: {
            marginBottom: t.space.md, padding: '8px 12px', borderRadius: t.radius.md,
            background: m.role === 'user' ? d.accent : d.surfaceAlt,
            color: m.role === 'user' ? d.accentText : d.text,
            alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
            maxWidth: '85%', fontSize: t.fontSize.sm, lineHeight: 1.5, whiteSpace: 'pre-line',
          },
        }, m.content)),
        loading && React.createElement('div', { style: { color: d.textMuted, fontSize: t.fontSize.sm } }, 'Generating model…'),
        hasExistingModel && !loading && React.createElement('div', { style: { marginTop: t.space.sm } },
          React.createElement('div', { style: { display: 'flex', flexWrap: 'wrap', gap: t.space.sm, marginBottom: t.space.sm } },
            ...suggestions.map((s, i) => React.createElement('button', {
              key: i, type: 'button', onClick: () => setInput(s),
              style: {
                padding: '4px 10px', fontSize: t.fontSize.sm, borderRadius: t.radius.pill || '999px',
                border: `1px solid ${d.border}`, background: d.surfaceAlt, color: d.text, cursor: 'pointer',
              },
            }, s)),
          ),
          React.createElement('button', {
            type: 'button', onClick: fetchTailoredSuggestions, disabled: suggestLoading,
            style: {
              padding: '4px 10px', fontSize: t.fontSize.sm, borderRadius: t.radius.md,
              border: `1px solid ${d.border}`, background: 'transparent', color: d.textMuted, cursor: 'pointer',
            },
          }, suggestLoading ? 'Thinking of ideas…' : React.createElement(React.Fragment, null, React.createElement(IconSparkles, { size: 12, style: { marginRight: 4 } }), 'Suggest tailored ideas')),
        ),
      ),
      React.createElement('form', { onSubmit: handleSubmit, style: { padding: t.space.md, borderTop: `1px solid ${d.border}`, display: 'flex', gap: t.space.sm } },
        React.createElement('input', {
          type: 'text', value: input, onChange: e => setInput(e.target.value),
          placeholder: 'Describe the system…', disabled: loading,
          style: { flex: 1, padding: '8px 12px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, background: d.inputBg, color: d.text },
        }),
        React.createElement('button', {
          type: 'submit', disabled: loading || !input.trim(),
          style: { padding: '8px 16px', background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md, cursor: 'pointer', fontWeight: t.fontWeight.semibold },
        }, 'Send'),
      ),
    ),

    // Diff preview panel
    React.createElement('div', { style: { flex: 1, overflowY: 'auto', padding: t.space.lg } },
      !candidate
        ? React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm } }, 'Generated model will appear here for review.')
        : React.createElement('div', null,
          React.createElement('h3', { style: { margin: '0 0 12px', color: d.text } }, candidate.name || 'Generated Model'),
          candidate.description && React.createElement('p', { style: { fontSize: t.fontSize.sm, color: d.textMuted, marginBottom: t.space.md } }, candidate.description),

          React.createElement('div', { style: { marginBottom: t.space.md } },
            React.createElement('strong', { style: { fontSize: t.fontSize.sm, color: d.text } }, NODE_LABELS.stock.plural),
            React.createElement('ul', { style: { margin: '4px 0', paddingLeft: '20px', fontSize: t.fontSize.sm, color: d.text } },
              ...(candidate.stocks || []).map((s, i) => React.createElement('li', { key: i }, `${s.name} (${s.units||'?'}) = ${s.initialEquation}`)),
            ),
          ),
          React.createElement('div', { style: { marginBottom: t.space.md } },
            React.createElement('strong', { style: { fontSize: t.fontSize.sm, color: d.text } }, NODE_LABELS.flow.plural),
            React.createElement('ul', { style: { margin: '4px 0', paddingLeft: '20px', fontSize: t.fontSize.sm, color: d.text } },
              ...(candidate.flows || []).map((f, i) => React.createElement('li', { key: i }, `${f.name}: ${f.equation}`)),
            ),
          ),
          React.createElement('div', { style: { marginBottom: t.space.md } },
            React.createElement('strong', { style: { fontSize: t.fontSize.sm, color: d.text } }, NODE_LABELS.constant.plural),
            React.createElement('ul', { style: { margin: '4px 0', paddingLeft: '20px', fontSize: t.fontSize.sm, color: d.text } },
              ...(candidate.constants || []).map((c, i) => React.createElement('li', { key: i }, `${c.name} = ${c.value}`)),
            ),
          ),

          React.createElement('div', { style: { display: 'flex', gap: t.space.sm, marginTop: t.space.lg } },
            React.createElement('button', {
              onClick: accept,
              style: { padding: '8px 16px', background: d.success, color: '#fff', border: 'none', borderRadius: t.radius.md, cursor: 'pointer', fontWeight: t.fontWeight.semibold, display: 'flex', alignItems: 'center', gap: '6px' },
            }, React.createElement(IconCheck, { size: 14 }), 'Accept'),
            React.createElement('button', {
              onClick: reject,
              style: { padding: '8px 16px', background: d.danger, color: '#fff', border: 'none', borderRadius: t.radius.md, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' },
            }, React.createElement(IconCircleX, { size: 14 }), 'Reject'),
          ),
        ),
    ),
  );
}
