import { useEffect, useState } from 'react';
import { validateModel } from '../../engine/validator.js';
import { getModelJsons } from '../../db/models.js';

// A model library card's numbers — stock and flow counts, and the
// errors/warnings behind its health badge — without making the library wait.
//
// The lists arrive without model_json (db/models.js), so the cards draw at
// once. Then, for each card:
//   1. a summary saved in this browser for the same version of the model
//      (id + updated_at + row_version) is used as is — reopening the library
//      downloads nothing for models that haven't changed;
//   2. otherwise its model_json is fetched in the background, a few models at
//      a time, and validated in a Web Worker (directly where there is none),
//      and the summary is saved for next time.
// A row that already carries model_json (a model just created or copied in
// this session) is summarised from that, without a fetch.

const STORAGE_KEY = 'sd.librarySummaries';
const MAX_STORED = 300;
const FETCH_BATCH = 3;

export function summaryKey(row) {
  return `${row.id}:${row.updated_at || ''}:${row.row_version ?? ''}`;
}

export function summarize(modelJson) {
  const mj = modelJson || {};
  const { errors, warnings } = validateModel(mj);
  return { stocks: (mj.stocks || []).length, flows: (mj.flows || []).length, errors: errors.length, warnings: warnings.length };
}

const memory = new Map(); // summaryKey -> summary, for this page's lifetime

function readStored() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

function store(key, summary) {
  memory.set(key, summary);
  try {
    const all = readStored();
    delete all[key];
    all[key] = summary; // newest last
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - MAX_STORED))) delete all[k];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch { /* storage full or blocked: the in-memory copy still serves this visit */ }
}

export function knownSummary(row) {
  const key = summaryKey(row);
  if (memory.has(key)) return memory.get(key);
  const stored = readStored()[key];
  if (stored) { memory.set(key, stored); return stored; }
  return null;
}

// One worker for the whole queue; validation in order, one model at a time.
function makeValidator() {
  if (typeof Worker === 'undefined') {
    return { validate: async (id, modelJson) => summarize(modelJson), close() {} };
  }
  let worker = null;
  const waiting = new Map();
  const ensure = () => {
    if (worker) return worker;
    worker = new Worker(new URL('../../engine/worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      if (e.data.type !== 'MODEL_SUMMARY_RESULT') return;
      const resolve = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      resolve?.(e.data.summary);
    };
    worker.onerror = () => { for (const r of waiting.values()) r(null); waiting.clear(); };
    return worker;
  };
  return {
    validate: (id, modelJson) => new Promise(resolve => {
      waiting.set(id, resolve);
      ensure().postMessage({ type: 'MODEL_SUMMARY', id, modelSnapshot: modelJson });
    }),
    close() { worker?.terminate(); worker = null; waiting.clear(); },
  };
}

// rows -> Map<id, summary>. Grows as summaries arrive.
export function useModelSummaries(rows) {
  const [summaries, setSummaries] = useState(() => new Map());

  useEffect(() => {
    let cancelled = false;
    const found = new Map();
    const todo = [];
    for (const row of rows || []) {
      const known = knownSummary(row);
      if (known) found.set(row.id, known);
      else todo.push(row);
    }
    setSummaries(found);
    if (todo.length === 0) return undefined;

    const validator = makeValidator();
    const put = (row, summary) => {
      if (!summary) return;
      store(summaryKey(row), summary);
      if (!cancelled) setSummaries(prev => new Map(prev).set(row.id, summary));
    };

    (async () => {
      // Rows that came with their model (just created or copied) need no fetch.
      const withJson = todo.filter(r => r.model_json);
      const without = todo.filter(r => !r.model_json);
      for (const row of withJson) {
        if (cancelled) return;
        put(row, await validator.validate(row.id, row.model_json));
      }
      for (let i = 0; i < without.length && !cancelled; i += FETCH_BATCH) {
        const batch = without.slice(i, i + FETCH_BATCH);
        let data = [];
        try { ({ data = [] } = (await getModelJsons(batch.map(r => r.id))) || {}); } catch { data = []; }
        const byId = new Map((data || []).map(d => [d.id, d]));
        for (const row of batch) {
          if (cancelled) return;
          const hit = byId.get(row.id);
          if (hit?.model_json) put(row, await validator.validate(row.id, hit.model_json));
        }
      }
    })().finally(() => validator.close());

    return () => { cancelled = true; validator.close(); };
    // Re-run when the set of rows (or any row's version) changes.
  }, [(rows || []).map(summaryKey).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  return summaries;
}
