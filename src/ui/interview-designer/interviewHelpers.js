// Pure helpers for the Interview tab (InterviewDesigner.jsx), kept out of the
// component so they're testable without its supabase import chain.

// The hidden turn that makes the AI open the interview. Every strategy's
// prompt already says "if there's no transcript yet, ask an opening
// question"; this is what triggers it, so the person isn't left facing an
// empty answer box.
export const OPENING_TURN = '(The person has just started the interview and has not said anything yet. Ask your first question.)';

export function parseTurnJson(text) {
  const match = String(text || '').match(/\{[\s\S]*\}/);
  const cleaned = match ? match[0] : String(text || '').replace(/```json?\n?/g, '').replace(/```/g, '').trim();
  return JSON.parse(cleaned); // throws SyntaxError — caller retries once
}

// An assistant transcript entry. `content` stays the flat text the next
// turn's prompt replays; the separate fields let the chat show the question
// prominently, the restatement above it and the reason as a caption.
export function assistantTurnMessage(parsed) {
  const restatement = String(parsed?.restatement || '').trim();
  const question = String(parsed?.question || '').trim() || 'Tell me more.';
  const rationale = String(parsed?.rationale || '').trim();
  const content = [restatement, question, rationale && `(${rationale})`].filter(Boolean).join('\n\n');
  return { role: 'assistant', content, restatement, question, rationale };
}

// id -> name for everything the interview has extracted, so the draft
// panel can show "price → demand" instead of raw ids.
export function extractedNameLookup(state) {
  const names = new Map();
  for (const key of ['variables', 'stocks', 'flows']) {
    for (const v of state?.[key] || []) if (v?.id) names.set(v.id, v.name || v.id);
  }
  return id => names.get(id) || id;
}

const TRANSCRIPT_LIMIT = 40;

// The Describe request for "Fill in equations": the promoted structure is
// already in the model (with placeholder 0 equations/values), so Describe
// edits it in place, using what the person said in the interview.
export function buildFillEquationsPrompt(transcript) {
  const lines = (transcript || [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && m.content && !m.system)
    .slice(-TRANSCRIPT_LIMIT)
    .map(m => `${m.role === 'user' ? 'Person' : 'Interviewer'}: ${m.question && m.role === 'assistant' ? m.question : m.content}`);
  return `This model's structure came from a guided interview. Many of its stocks, flows, auxiliaries and constants still have placeholder equations or values of 0, so it doesn't run meaningfully yet.

Write a real equation for every flow and auxiliary, an initial value for every stock, a value for every constant, and units for each, so that the model runs and reproduces the behaviour the person described. Keep every existing element, name, sub-model and causal link; only add a helper variable where an equation genuinely needs one. Use any rough numbers and units the person gave; where they gave none, choose sensible values and list them under "parameterGuesses".

What the person said in the interview:
${lines.join('\n') || '(no transcript)'}`;
}
