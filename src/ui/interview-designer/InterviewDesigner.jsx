import React, { useState, useEffect } from 'react';
import { callLLM } from '../../llm/apiClient.js';
import { getStrategy, STRATEGY_LIST, suggestSwitch } from '../../llm/interview/controller.js';
import { emptyExtractedState, mergeExtractedStateDelta, remapDraftIds } from '../../llm/interview/strategyInterface.js';
import { getInterviewSessions, getInterviewSession, createInterviewSession, updateInterviewSession } from '../../db/models.js';
import { backfillCausalLinks } from '../shared/equationCausalLinks.js';
import { ensureImportedModelLayout } from '../visual-designer/layoutPipeline.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { useMediaQuery } from '../shared/useMediaQuery.js';
import { NODE_LABELS } from '../../shared/nodeLabels.js';

const EXTRACTED_LIST_KEYS = [
  'stocks', 'flows', 'auxiliaries', 'constants', 'causalLinks',
  'referenceModes', 'evidence', 'assumptions', 'backingLinks', 'openQuestions',
];

function filterUnpromoted(draft, promotedIds) {
  const out = {};
  for (const key of EXTRACTED_LIST_KEYS) out[key] = (draft[key] || []).filter(item => !promotedIds.has(item.id));
  return out;
}

// Pluralized, human-readable label per EXTRACTED_LIST_KEYS entry — used to
// build the "✓ Promoted 3 stocks, 2 flows, ..." summary.
const PROMOTE_LABELS = {
  stocks: n => (n === 1 ? NODE_LABELS.stock.singular.toLowerCase() : NODE_LABELS.stock.plural.toLowerCase()),
  flows: n => (n === 1 ? NODE_LABELS.flow.singular.toLowerCase() : NODE_LABELS.flow.plural.toLowerCase()),
  auxiliaries: n => (n === 1 ? NODE_LABELS.auxiliary.singular.toLowerCase() : NODE_LABELS.auxiliary.plural.toLowerCase()),
  constants: n => (n === 1 ? NODE_LABELS.constant.singular.toLowerCase() : NODE_LABELS.constant.plural.toLowerCase()),
  causalLinks: n => (n === 1 ? 'causal link' : 'causal links'),
  referenceModes: n => (n === 1 ? 'reference mode' : 'reference modes'),
  evidence: n => (n === 1 ? 'evidence record' : 'evidence records'),
  assumptions: n => (n === 1 ? 'assumption' : 'assumptions'),
  backingLinks: n => (n === 1 ? 'backing link' : 'backing links'),
  openQuestions: n => (n === 1 ? 'open question' : 'open questions'),
};

// Backing status for a causal link, derived from the generic backingLinks
// array (targetType/targetId) rather than an embedded evidenceIds/
// assumptionIds field — see docs/decisions/ADR-017-interview-elicitation.md.
function linkBacking(link, backingLinks) {
  const links = (backingLinks || []).filter(a => a.targetType === 'causal_link' && a.targetId === link.id);
  if (links.length === 0) return 'unbacked';
  return links.some(a => a.recordType === 'evidence') ? 'evidenced' : 'assumed';
}

export default function InterviewDesigner({ model, onChange, userId, modelId }) {
  const { C: d } = useTheme();
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);

  const [sessionId, setSessionId] = useState(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [activeStrategy, setActiveStrategy] = useState(STRATEGY_LIST[0].id);
  const [transcript, setTranscript] = useState([]);
  const [extractedState, setExtractedState] = useState(emptyExtractedState());
  const [promotedIds, setPromotedIds] = useState(new Set());
  // Not persisted (see ADR-017) — resets to [] on reload, so convergence/
  // switch-suggestion signals may take a couple of extra turns to reappear
  // right after resuming a session. A deliberate, low-stakes simplification.
  const [recentDeltaSizes, setRecentDeltaSizes] = useState([]);
  const [input, setInput] = useState('');
  const [turnLoading, setTurnLoading] = useState(false);
  const [switchSuggestion, setSwitchSuggestion] = useState(null);
  // null | { phase: 'promoting' | 'done', tone: 'success' | 'info', message }
  // — 'promoting' is held for a beat via setTimeout even though the actual
  // work is synchronous, so a tap always visibly registers instead of the
  // button silently flipping straight to its result.
  const [promoteStatus, setPromoteStatus] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setSessionLoading(true);
      const { data: sessions } = await getInterviewSessions(modelId);
      const mostRecent = sessions && sessions[0];
      if (mostRecent) {
        const { data: full } = await getInterviewSession(mostRecent.id);
        if (!cancelled && full) {
          setSessionId(full.id);
          setActiveStrategy(full.active_strategy);
          setTranscript(full.transcript || []);
          const stored = full.extracted_state || {};
          setExtractedState({ ...emptyExtractedState(), ...stored });
          setPromotedIds(new Set(stored.__promotedIds || []));
        }
      }
      if (!cancelled) setSessionLoading(false);
    }
    load();
    return () => { cancelled = true; };
  }, [modelId]);

  async function handleSend(e) {
    e.preventDefault();
    if (!input.trim() || turnLoading) return;
    const userMsg = input.trim();
    setInput('');
    setTurnLoading(true);
    setSwitchSuggestion(null);

    const priorTranscript = transcript;
    const newTranscript = [...priorTranscript, { role: 'user', content: userMsg }];
    setTranscript(newTranscript);

    try {
      let currentSessionId = sessionId;
      if (!currentSessionId) {
        const { data, error } = await createInterviewSession(modelId, userId, activeStrategy);
        if (error || !data) throw new Error('Could not start the interview session.');
        currentSessionId = data.id;
        setSessionId(currentSessionId);
      }

      const strategy = getStrategy(activeStrategy);
      const prompt = strategy.buildTurnPrompt({ transcript: priorTranscript, extractedState, recentDeltaSizes }, userMsg);
      let text = await callLLM(prompt, 1500);
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      text = jsonMatch ? jsonMatch[0] : text.replace(/```json?\n?/g, '').replace(/```/g, '').trim();

      let parsed;
      try { parsed = JSON.parse(text); } catch (err) {
        setTranscript([...newTranscript, { role: 'assistant', content: `Parse error: ${err.message}. Please rephrase your answer.` }]);
        setTurnLoading(false);
        return;
      }

      const { state: newExtractedState, deltaSize } = mergeExtractedStateDelta(extractedState, parsed.extractedDelta || {});
      const newRecentDeltaSizes = [...recentDeltaSizes, deltaSize].slice(-10);

      const parts = [];
      if (parsed.restatement) parts.push(parsed.restatement);
      if (parsed.question) parts.push(parsed.question);
      if (parsed.rationale) parts.push(`(${parsed.rationale})`);
      const assistantContent = parts.join('\n\n') || 'Tell me more.';

      const finalTranscript = [...newTranscript, { role: 'assistant', content: assistantContent }];
      setTranscript(finalTranscript);
      setExtractedState(newExtractedState);
      setRecentDeltaSizes(newRecentDeltaSizes);

      await updateInterviewSession(currentSessionId, {
        transcript: finalTranscript,
        extracted_state: { ...newExtractedState, __promotedIds: [...promotedIds] },
      });

      setSwitchSuggestion(suggestSwitch(
        { transcript: finalTranscript, extractedState: newExtractedState, recentDeltaSizes: newRecentDeltaSizes },
        activeStrategy
      ));
    } catch (err) {
      setTranscript(m => [...m, { role: 'assistant', content: `Error: ${err.message}` }]);
    } finally {
      setTurnLoading(false);
    }
  }

  function switchStrategy(newId) {
    if (newId === activeStrategy || turnLoading) return;
    const noteTranscript = [...transcript, { role: 'assistant', content: `Switched to ${getStrategy(newId).label}.` }];
    setActiveStrategy(newId);
    setSwitchSuggestion(null);
    setTranscript(noteTranscript);
    if (sessionId) updateInterviewSession(sessionId, { active_strategy: newId, transcript: noteTranscript });
  }

  function finishPromoteStatus(status) {
    setPromoteStatus(status);
    setTimeout(() => setPromoteStatus(current => (current === status ? null : current)), 5000);
  }

  function promote() {
    if (turnLoading || promoteStatus?.phase === 'promoting') return;
    setPromoteStatus({ phase: 'promoting', tone: 'info', message: '' });
    setTimeout(runPromote, 350);
  }

  function runPromote() {
    const strategy = getStrategy(activeStrategy);
    const fullDraft = strategy.extractModel({ transcript, extractedState, recentDeltaSizes });
    const newOnly = filterUnpromoted(fullDraft, promotedIds);
    const hasContent = EXTRACTED_LIST_KEYS.some(k => (newOnly[k] || []).length > 0);
    if (!hasContent) {
      const message = 'Nothing new to promote since the last time.';
      setTranscript(m => [...m, { role: 'assistant', content: message }]);
      finishPromoteStatus({ phase: 'done', tone: 'info', message });
      return;
    }

    const remapped = remapDraftIds(newOnly);
    const merged = { ...model };
    for (const key of EXTRACTED_LIST_KEYS) merged[key] = [...(model[key] || []), ...(remapped[key] || [])];
    // ensureImportedModelLayout (ADR-030): promoted variables have no
    // graph.nodes position of their own -- without this they'd render
    // overlapping their stock. `merged` still carries the rest of the
    // model's own existing (real) layout, so this call almost always
    // takes ensureImportedModelLayout's gentler per-id backfill path
    // (hasMeaningfulLayout sees a mostly-positioned, non-degenerate map)
    // rather than a full relayout — a promote shouldn't reshuffle
    // variables the user already has positioned.
    onChange(ensureImportedModelLayout({ ...merged, causalLinks: backfillCausalLinks(merged) }));

    const newlyPromotedIds = new Set(promotedIds);
    for (const key of EXTRACTED_LIST_KEYS) for (const item of newOnly[key]) newlyPromotedIds.add(item.id);
    setPromotedIds(newlyPromotedIds);
    if (sessionId) updateInterviewSession(sessionId, { extracted_state: { ...extractedState, __promotedIds: [...newlyPromotedIds] } });

    // Summarizes exactly what landed in the model (per EXTRACTED_LIST_KEYS,
    // in that order) plus anything remapDraftIds had to drop or detach
    // because the LLM referenced an id that never resolved to a real
    // element — see strategyInterface.js's remapDraftIds for why that
    // degrades instead of promoting a dangling reference.
    const counts = EXTRACTED_LIST_KEYS
      .map(key => ({ key, n: (remapped[key] || []).length }))
      .filter(c => c.n > 0);
    const summary = counts.map(c => `${c.n} ${PROMOTE_LABELS[c.key](c.n)}`).join(', ') || 'nothing new';

    const dropped = remapped.dropped || {};
    const notes = [];
    if (dropped.unattachedReferenceModes) {
      const n = dropped.unattachedReferenceModes;
      notes.push(`${n} reference mode${n === 1 ? '' : 's'} couldn't be matched to a variable and ${n === 1 ? 'was' : 'were'} promoted unattached — edit ${n === 1 ? 'it' : 'them'} from Draw's Inspector`);
    }
    if (dropped.causalLinks) {
      const n = dropped.causalLinks;
      notes.push(`${n} causal link${n === 1 ? '' : 's'} skipped — couldn't resolve both ends`);
    }
    if (dropped.backingLinks) {
      const n = dropped.backingLinks;
      notes.push(`${n} evidence/assumption link${n === 1 ? '' : 's'} skipped — couldn't resolve ${n === 1 ? 'its' : 'their'} target`);
    }

    const message = `✓ Promoted ${summary}${notes.length ? ' — ' + notes.join('; ') : ''}.`;
    setTranscript(m => [...m, { role: 'assistant', content: `${message} Switch to Draw or Define to add equations and finish it off.` }]);
    finishPromoteStatus({ phase: 'done', tone: notes.length ? 'info' : 'success', message });
  }

  const causalLinks = extractedState.causalLinks || [];
  const backedCount = causalLinks.filter(l => linkBacking(l, extractedState.backingLinks) !== 'unbacked').length;
  const chip = (label, active, onClick) => React.createElement('button', {
    key: label, type: 'button', onClick, disabled: turnLoading,
    style: {
      padding: '5px 12px', fontSize: t.fontSize.sm, borderRadius: t.radius.pill || '999px',
      border: `1px solid ${active ? d.accent : d.border}`, background: active ? d.accent + '14' : d.surfaceAlt,
      color: active ? d.accent : d.text, cursor: turnLoading ? 'default' : 'pointer',
      fontWeight: active ? t.fontWeight.semibold : t.fontWeight.normal,
    },
  }, label);

  const section = (title, items, fmt) => items.length > 0 && React.createElement('div', { style: { marginBottom: t.space.md } },
    React.createElement('strong', { style: { fontSize: t.fontSize.sm, color: d.text } }, `${title} (${items.length})`),
    React.createElement('ul', { style: { margin: '4px 0', paddingLeft: '20px', fontSize: t.fontSize.sm, color: d.text } },
      ...items.map((item, i) => React.createElement('li', { key: i }, fmt(item))),
    ),
  );

  return React.createElement('div', { style: { display: 'flex', flexDirection: isMobile ? 'column' : 'row', height: '100%', minHeight: 0, fontFamily: t.fontFamily } },
    // Chat panel
    React.createElement('div', {
      style: isMobile
        ? { flex: '0 0 45%', minHeight: 0, display: 'flex', flexDirection: 'column', borderBottom: `1px solid ${d.border}` }
        : { width: '55%', display: 'flex', flexDirection: 'column', borderRight: `1px solid ${d.border}` },
    },
      React.createElement('div', { style: { display: 'flex', flexWrap: 'wrap', gap: t.space.xs, padding: `${t.space.sm} ${t.space.lg} 0` } },
        ...STRATEGY_LIST.map(s => chip(s.label, s.id === activeStrategy, () => switchStrategy(s.id))),
      ),
      // Plain-English reminder of what the currently-picked style actually
      // does — visible the whole time you're in it, not just before you
      // start, since it stays relevant if you switch mid-interview.
      React.createElement('div', { style: { padding: `${t.space.xs} ${t.space.lg} 0`, fontSize: t.fontSize.xs, color: d.textMuted, lineHeight: 1.4 } },
        getStrategy(activeStrategy).premise,
      ),
      React.createElement('div', { style: { flex: 1, overflowY: 'auto', padding: t.space.lg } },
        sessionLoading && React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm } }, 'Loading interview session…'),
        !sessionLoading && transcript.length === 0 && React.createElement('div', { style: { color: d.textMuted, fontSize: t.fontSize.sm } },
          React.createElement('p', { style: { marginTop: 0 } }, 'Not sure which style to pick? Here\'s what each one does:'),
          ...STRATEGY_LIST.map(s => React.createElement('div', { key: s.id, style: { marginBottom: t.space.sm } },
            React.createElement('strong', { style: { color: d.text } }, s.label),
            React.createElement('div', null, s.premise),
          )),
          React.createElement('p', null, 'Pick one above, then answer the first question — this is a guided interview, not a one-shot description.'),
        ),
        ...transcript.map((m, i) => React.createElement('div', {
          key: i,
          style: {
            marginBottom: t.space.md, padding: '8px 12px', borderRadius: t.radius.md,
            background: m.role === 'user' ? d.accent : d.surfaceAlt,
            color: m.role === 'user' ? d.accentText : d.text,
            alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
            maxWidth: '85%', fontSize: t.fontSize.sm, lineHeight: 1.5, whiteSpace: 'pre-line',
          },
        }, m.content)),
        turnLoading && React.createElement('div', { style: { color: d.textMuted, fontSize: t.fontSize.sm } }, 'Thinking…'),
        switchSuggestion && !turnLoading && React.createElement('div', {
          style: { marginTop: t.space.sm, padding: t.space.sm, borderRadius: t.radius.md, border: `1px solid ${d.border}`, background: d.surfaceAlt, fontSize: t.fontSize.sm, color: d.text },
        },
          `This doesn't seem to be surfacing much new — want to try "${switchSuggestion.label}" instead?`,
          React.createElement('div', { style: { display: 'flex', gap: t.space.sm, marginTop: t.space.xs } },
            React.createElement('button', {
              type: 'button', onClick: () => switchStrategy(switchSuggestion.id),
              style: { padding: '4px 10px', fontSize: t.fontSize.sm, borderRadius: t.radius.sm, border: `1px solid ${d.accent}`, background: 'none', color: d.accent, cursor: 'pointer' },
            }, 'Switch'),
            React.createElement('button', {
              type: 'button', onClick: () => setSwitchSuggestion(null),
              style: { padding: '4px 10px', fontSize: t.fontSize.sm, borderRadius: t.radius.sm, border: `1px solid ${d.border}`, background: 'none', color: d.textMuted, cursor: 'pointer' },
            }, 'Keep going'),
          ),
        ),
      ),
      React.createElement('form', { onSubmit: handleSend, style: { padding: t.space.md, borderTop: `1px solid ${d.border}`, display: 'flex', gap: t.space.sm } },
        React.createElement('input', {
          type: 'text', value: input, onChange: e => setInput(e.target.value),
          placeholder: 'Your answer…', disabled: turnLoading || sessionLoading,
          style: { flex: 1, padding: '8px 12px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, background: d.inputBg, color: d.text },
        }),
        React.createElement('button', {
          type: 'submit', disabled: turnLoading || sessionLoading || !input.trim(),
          style: { padding: '8px 16px', background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md, cursor: 'pointer', fontWeight: t.fontWeight.semibold },
        }, 'Send'),
      ),
    ),

    // Draft preview panel
    React.createElement('div', { style: { flex: 1, overflowY: 'auto', padding: t.space.lg } },
      causalLinks.length > 0 && React.createElement('div', {
        style: { marginBottom: t.space.md, padding: t.space.sm, borderRadius: t.radius.md, background: d.surfaceAlt, fontSize: t.fontSize.sm, color: d.textMuted },
      }, `Evidence coverage: ${backedCount}/${causalLinks.length} causal links backed by evidence or an assumption.`),

      section(NODE_LABELS.stock.plural, extractedState.stocks || [], s => s.name),
      section(NODE_LABELS.flow.plural, extractedState.flows || [], f => f.name),
      section('Variables', extractedState.variables || [], v => `${v.name} (${v.type})`),
      section('Causal links', causalLinks, l => `${l.fromId} → ${l.toId} (${l.polarity}, ${linkBacking(l, extractedState.backingLinks)})`),
      section('Reference modes', extractedState.referenceModes || [], r => r.description),
      section('Open questions', extractedState.openQuestions || [], q => q.text),

      EXTRACTED_LIST_KEYS.every(k => (extractedState[k] || []).length === 0) && React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm } }, 'Elicited structure will appear here as the interview progresses.'),

      React.createElement('div', { style: { marginTop: t.space.lg, display: 'flex', flexDirection: 'column', gap: t.space.xs, alignItems: 'flex-start' } },
        React.createElement('button', {
          type: 'button', onClick: promote, disabled: turnLoading || promoteStatus?.phase === 'promoting',
          style: {
            padding: '8px 16px', background: d.success, color: '#fff', border: 'none', borderRadius: t.radius.md,
            cursor: (turnLoading || promoteStatus?.phase === 'promoting') ? 'default' : 'pointer',
            fontWeight: t.fontWeight.semibold, opacity: promoteStatus?.phase === 'promoting' ? 0.7 : 1,
          },
        }, promoteStatus?.phase === 'promoting' ? 'Promoting…' : '↑ Promote to model'),
        // Interview only ever produces a structural skeleton — promoted
        // stocks/flows get placeholder equations, never real ones (see
        // strategyInterface.js) — so this is genuinely the next step, not
        // optional polish, and worth stating up front rather than leaving
        // a promoted-but-unfinished model to be discovered later.
        React.createElement('div', { style: { fontSize: t.fontSize.xs, maxWidth: '360px', lineHeight: 1.4, color: d.textMuted } },
          'Promoting adds the structure (stocks, flows, causal links) to the model — equations still need to be filled in afterward, in Table, Draw, or Define.',
        ),
        promoteStatus?.phase === 'done' && React.createElement('div', {
          style: {
            fontSize: t.fontSize.sm, maxWidth: '360px', lineHeight: 1.4,
            color: promoteStatus.tone === 'success' ? d.success : d.textMuted,
            fontWeight: promoteStatus.tone === 'success' ? t.fontWeight.medium : t.fontWeight.normal,
          },
        }, promoteStatus.message),
      ),
    ),
  );
}
