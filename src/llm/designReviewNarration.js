// Plain-English design review: the AI words the findings from
// src/engine/designReview.js and may not add to them. Same safety rule as
// assessmentNarration.js: every paragraph cites the finding ids it rests on,
// and a paragraph with no real id is dropped.
//
// Pure: no fetch, no React.

import { parseAssessmentNarration } from './assessmentNarration.js';

export function buildDesignReviewPrompt(model, review) {
  const lines = [
    'You are giving a short design review of a system dynamics model to the person who built it, as a thoughtful colleague would. The findings below were computed by the app. Judge only from them: do not add findings, do not contradict them, do not restate every one.',
    '',
    `Model: ${model?.name || 'untitled'}`,
    ...(model?.description ? [`Purpose: ${String(model.description).slice(0, 300)}`] : []),
    '',
    'Findings (most important first):',
    ...(review?.findings || []).map(f => `- [${f.id}] (${f.area}) ${f.message}`),
    '',
    'Not checked by the app:',
    ...(review?.notChecked || []).map(n => `- ${n}`),
    '',
    'Write at most four short paragraphs in plain English, most important first, each saying what to look at and why it matters for the design (boundary, reference mode or structure). Each paragraph must begin with the ids it rests on in square brackets, e.g. [reference:none]. Cite only ids from the list. Where a question depends on something the app did not check, say it was not checked rather than guessing. Do not invent numbers, variables or causes.',
  ];
  return lines.join('\n');
}

export function parseDesignReview(text, findings = []) {
  return parseAssessmentNarration(text, findings);
}
