// A narrow, operation-based editing path for Loop's in-app Describe.
// Uses the same pure, atomic engine as the MCP instead of rewriting JSON.
// Unsupported/ambiguous requests are deliberately routed to full generation.
import { applyEdits, EditError } from '../../../mcp/src/edit.js';

export const DESCRIBE_EDIT_OPS = [
  'add_stock', 'add_flow', 'add_auxiliary', 'add_constant',
  'update', 'rename', 'delete', 'add_link', 'remove_link',
];

// Keep the context compact while including the equations and identities the
// editor needs. Model-wide metadata, evidence and layout never leave the model.
export function buildIncrementalEditPrompt(request, model) {
  const variables = {};
  for (const key of ['stocks', 'flows', 'auxiliaries', 'constants']) {
    variables[key] = (model[key] || []).map(v => ({
      id: v.id, name: v.name, units: v.units, description: v.description,
      equation: v.equation, initial: v.initialEquation, value: v.value,
      from: v.sourceStockId, to: v.destStockId,
      subModel: v.subModelId,
    }));
  }
  return `You edit an existing Loop system dynamics model. Return ONLY a JSON object, no markdown.
Choose {"mode":"operations","operations":[...]} ONLY if the request is a precise, targeted change expressible with the permitted operations. Otherwise return {"mode":"full_model"}.
A structural redesign, introducing subscript dimensions, changing table curves, ports, evidence, outputs or run settings, or any ambiguous request MUST use full_model. Never approximate an unsupported change.
Permitted operations: ${DESCRIBE_EDIT_OPS.join(', ')}.
Shapes:
{"op":"add_stock","name":"...","initial":"0","units":"...","description":"..."}
{"op":"add_flow","name":"...","equation":"...","from":"stock name or null","to":"stock name or null","units":"...","description":"..."}
{"op":"add_auxiliary","name":"...","equation":"...","units":"...","description":"..."}
{"op":"add_constant","name":"...","value":0,"units":"...","description":"..."}
{"op":"update","name":"existing name","equation":"..."} OR {"op":"update","name":"existing name","value":0} (also supports initial, units, description, min, max, from, to)
{"op":"rename","name":"existing name","to":"new name"}
{"op":"delete","name":"existing name"} (never set force)
{"op":"add_link","from":"existing name","to":"existing name","polarity":"+"}
{"op":"remove_link","from":"existing name","to":"existing name"}
Never change anything not requested; never invent extra operations. Never set force, subModel, or unrelated fields.
Use exact existing variable names. Only choose operations if ALL parts of the request fit; otherwise full_model.
Maximum 12 operations. If unsure, full_model.
Current model variables: ${JSON.stringify(variables)}
Current sub-models: ${JSON.stringify((model.subModels || []).map(x => ({id:x.id,name:x.name})))}
User request: ${request}`;
}

export function parseIncrementalEditResponse(text) {
  const raw = String(text || '').trim().replace(/^\`\`\`(?:json)?\s*/i, '').replace(/\s*\`\`\`$/, '');
  const value = JSON.parse(raw);
  if (value?.mode === 'full_model') return null;
  if (value?.mode !== 'operations' || !Array.isArray(value.operations) || !value.operations.length || value.operations.length > 12) return null;
  const allowed = new Set(DESCRIBE_EDIT_OPS);
  if (value.operations.some(op => !op || !allowed.has(op.op) || op.force !== undefined || op.subModel !== undefined)) return null;
  return value.operations;
}

export function applyIncrementalProposal(source, operations) {
  if (!Array.isArray(operations) || !operations.length || operations.length > 12) throw new EditError('Invalid edit plan.');
  const allowed = new Set(DESCRIBE_EDIT_OPS);
  for (const op of operations) {
    if (!op || !allowed.has(op.op) || 'force' in op || 'subModel' in op) throw new EditError('Unsupported edit operation.');
  }
  return applyEdits(source, operations);
}
