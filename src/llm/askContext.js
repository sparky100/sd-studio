import { buildQuestionContext } from '../engine/modelExplanation.js';
import { buildModelAskPrompt } from './prompts.js';

// Keep Ask bounded without changing the complete explanations used by inspectors
// and exports. Never silently turn a shortened list into a claim of absence.
export function prepareAsk(model, question) {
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
  // Explanations are fresh objects; cached engine results are never mutated.
  cap(context.model, 'loops', context.focus ? 0 : 12);
  cap(context.model, 'evidence', context.focus ? 0 : 8);
  cap(context.model, 'assumptions', context.focus ? 0 : 8);
  cap(context.model, 'goals', 12);
  if (context.focus) {
    cap(context.focus, 'loops', 12);
    cap(context.focus, 'references', 30);
    cap(context.focus, 'backing', 12);
    cap(context.focus, 'members', 60);
  }
  let prompt = buildModelAskPrompt(context, question);
  // Explicit final ceiling also covers unusually long descriptions/evidence.
  if (prompt.length > 28000) {
    const questionStart = prompt.lastIndexOf('\nQuestion:');
    prompt = prompt.slice(0, 26000) + '\n</model_content>\nContext truncated to fit the request. Further facts are unavailable.\n' + prompt.slice(questionStart);
    omissions.push('context text shortened');
  }
  if (omissions.length) prompt += `\nContext coverage: ${omissions.join('; ')}. These are partial lists, not rankings.`;
  return { prompt, focus: context.focus?.name || null, ambiguous: context.ambiguous, contextMs: performance.now() - start, promptChars: prompt.length };
}
