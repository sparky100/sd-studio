import { buildQuestionContext } from '../engine/modelExplanation.js';
import { buildModelAskPrompt, fenceModelContent } from './prompts.js';
import { balanceLoops, loopMixText, buildSubModelFacts, buildModelFacts, buildVariableFacts, modelSettingsFacts, MAX_SHOWN_LOOPS } from './askSubModelFacts.js';

const PROMPT_CEILING = 28000;

// Keep Ask bounded without changing the complete explanations used by inspectors
// and exports. Never silently turn a shortened list into a claim of absence.
//
// `run` is the last run the app holds: { result, model, current }, or null when
// the model has not been run. A question about a sub-model also gets the facts
// computed from it (loop shares, member values, goals), in a second fenced
// block after the structure.
export function prepareAsk(model, question, run = null) {
  const start = performance.now();
  const context = buildQuestionContext(model, question, { maxDepth: 3, maxNodes: 100 });
  const omissions = [];
  function cap(object, key, count) {
    const list = object?.[key];
    if (list?.length > count) {
      omissions.push(`${list.length - count} additional ${key} entries omitted`);
      object[key] = list.slice(0, count);
    }
  }
  // The detector lists reinforcing loops before balancing ones, so cutting the
  // head gave an all-reinforcing sample. Take a mix, and say how many of each.
  function capLoops(object, count, label) {
    const list = object?.loops;
    if (!(list?.length > count)) return;
    const { shown, reinforcing, balancing } = balanceLoops(list, count, model.loopNames);
    omissions.push(`${label} ${list.length} feedback loops (${loopMixText(reinforcing, balancing)}), ${shown.length} listed, taken from both kinds`);
    object.loops = shown;
  }
  // Explanations are fresh objects; cached engine results are never mutated.
  const subModelFocus = context.focusKind === 'subModel' && context.focus;
  const variableFocus = context.focusKind === 'variable' && context.focus;
  const hasRun = !!run?.result?.timeSeries;
  let facts = '';
  let ranked = false;
  if (subModelFocus) {
    // The sub-model's loops are listed once, in the facts block.
    facts = buildSubModelFacts(model, context.focus, run);
    context.focus.loops = [];
    context.model.loops = [];
  } else if (variableFocus) {
    ({ text: facts, rankedLoops: ranked } = buildVariableFacts(model, context.focus, run));
    cap(context.model, 'loops', 0);
  } else {
    const whole = buildModelFacts(model, context.model.loops, run);
    facts = whole.text;
    ranked = whole.rankedLoops;
    // The ranked list replaces the structural sample, which is only a sample.
    if (ranked) context.model.loops = []; else capLoops(context.model, MAX_SHOWN_LOOPS, 'The model has');
  }
  // How the model runs and its tests, whatever the question is about.
  facts = facts ? `${modelSettingsFacts(model)}\n\n${facts}` : modelSettingsFacts(model);
  cap(context.model, 'evidence', context.focus ? 0 : 8);
  cap(context.model, 'assumptions', context.focus ? 0 : 8);
  cap(context.model, 'goals', 12);
  if (context.focus) {
    if (!subModelFocus) capLoops(context.focus, MAX_SHOWN_LOOPS, 'The element sits in');
    cap(context.focus, 'references', 30);
    cap(context.focus, 'backing', 12);
    cap(context.focus, 'members', 60);
  }

  const base = buildModelAskPrompt(context, question);
  const questionStart = base.lastIndexOf('\nQuestion:');
  let head = base.slice(0, questionStart);
  const tail = base.slice(questionStart);
  const extra = facts ? `\n\n${fenceModelContent(facts)}` : '';
  // Explicit final ceiling also covers unusually long descriptions/evidence.
  if (head.length + extra.length + tail.length > PROMPT_CEILING) {
    head = head.slice(0, Math.max(2000, PROMPT_CEILING - 2000 - extra.length - tail.length)) + '\n</model_content>\nContext truncated to fit the request. Further facts are unavailable.\n';
    omissions.push('context text shortened');
  }
  let prompt = head + extra + tail;
  if (omissions.length) prompt += `\nContext coverage: ${omissions.join('; ')}. These are partial lists, not rankings.`;
  const runNote = !hasRun ? null : run.current === false ? 'using the last run (of an earlier version of the model)' : 'using the last run';
  return { prompt, focus: context.focus?.name || null, ambiguous: context.ambiguous, runNote, contextMs: performance.now() - start, promptChars: prompt.length };
}
