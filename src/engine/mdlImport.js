// 4H (FN-20): Vensim `.mdl` (scalar) text-format importer.
// Pure JS — no React/DOM/Supabase, same environment contract as xmile.js.
//
// Vensim's text format is a sequence of `name = expr ~ units ~ doc |`
// groups (an optional `{UTF-8}` header, and a `\---///` marker after which
// the diagram "sketch" section begins — parsed for equations only; the
// sketch is deliberately NOT read for layout seeding, see the header note
// below). Equation text reuses xmileDialect.js's translator (vendor
// 'vensim') for the same never-guess, warn-and-pass-through contract XMILE
// import already has — this module's own job is purely the Vensim TEXT
// FORMAT (groups, stock/flow synthesis from INTEG, control variables), not
// equation syntax, which stays xmileDialect.js's responsibility.
//
// Deliberately out of scope for this importer (documented, not silently
// dropped):
//  - The sketch section (diagram positions) — the plan's own escape hatch
//    ("if cheap, else ignore — models auto-layout anyway"); this app's own
//    auto-layout already produces a usable diagram, so the marginal value
//    of parsing Vensim's own coordinate format didn't clear that bar here.
//  - Subscripted (arrayed) Vensim variables (`Var[Dimension]` syntax) —
//    this is explicitly the SCALAR importer; a subscripted variable is
//    rejected with a clear error, matching xmile.js's own 2+-dimension
//    rejection in spirit (a future increment, not this PR).
//  - Conveyors, macros (`:MACRO:`), and multi-module `.mdl` files (Vensim's
//    `.frm`/subview split) — none of these have an obvious 1:1 Loop
//    representation; rejected with a specific error rather than guessed at.

import { translateXmileEquation, translateEquationWithTables, parseVensimNetTerms } from './xmileDialect.js';
import { slugId } from './xmile.js';

const SKETCH_MARKER = '\\\\\\---///';

// Vensim's four simulation-control variables live in the SAME equation-
// group syntax as ordinary model variables but map to experimentDefaults,
// not to a model variable — matched by name, spacing-normalised (Vensim
// often pads these with extra spaces, e.g. "FINAL TIME  =").
const CONTROL_NAMES = new Set(['FINAL TIME', 'INITIAL TIME', 'TIME STEP', 'SAVEPER']);
function normalizeControlName(name) {
  return name.replace(/\s+/g, ' ').trim().toUpperCase();
}

// Detects `INTEG(net, init)` as the ENTIRE equation (Vensim's sole stock
// syntax) via bracket-depth scanning rather than a full parse — simpler
// and sufficient, since all this needs to know is "is the whole equation
// exactly this one call, and where do its two top-level arguments split".
// Returns null for anything else (not a match, or malformed parens/arity).
function matchIntegCall(text) {
  const m = /^\s*INTEG\s*\(/i.exec(text);
  if (!m) return null;
  const rest = text.slice(m[0].length);
  let depth = 1, i = 0;
  for (; i < rest.length; i++) {
    if (rest[i] === '(') depth++;
    else if (rest[i] === ')') { depth--; if (depth === 0) break; }
  }
  if (depth !== 0) return null;
  const inner = rest.slice(0, i);
  const trailing = rest.slice(i + 1).trim();
  if (trailing !== '') return null; // extra content after the closing paren
  let d = 0, splitAt = -1;
  for (let j = 0; j < inner.length; j++) {
    if (inner[j] === '(') d++;
    else if (inner[j] === ')') d--;
    else if (inner[j] === ',' && d === 0) { splitAt = j; break; }
  }
  if (splitAt === -1) return null;
  return { net: inner.slice(0, splitAt).trim(), init: inner.slice(splitAt + 1).trim() };
}

// Vensim lets an equation reference a multi-word variable name UNQUOTED
// (`Birth Rate * 2`) — xmileDialect.js's tokenizer, shared with Loop's own
// equations.js, has no notion of a multi-token bare identifier (only a
// QUOTED one). Rather than build a second tokenizer, every declared
// multi-word name is quoted in place before translation — longest names
// first (so "Birth Rate Fraction" isn't half-matched by "Birth Rate"),
// skipping spans already inside quotes so an already-quoted reference is
// never double-quoted.
function quoteMultiWordNames(text, namesLongestFirst) {
  if (namesLongestFirst.length === 0) return text;
  const parts = text.split(/("(?:[^"\\]|\\.)*")/g); // odd indices: already-quoted spans, left untouched
  for (let i = 0; i < parts.length; i += 2) {
    let seg = parts[i];
    for (const name of namesLongestFirst) {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?<![A-Za-z0-9_"])${escaped}(?![A-Za-z0-9_"])`, 'g');
      seg = seg.replace(re, `"${name}"`);
    }
    parts[i] = seg;
  }
  return parts.join('');
}

// Splits the pre-sketch text into `|`-terminated groups. A `~`/`|`
// appearing inside a quoted string within an equation is a known,
// unhandled edge case (documented, not attempted — vanishingly rare in
// practice for these two characters specifically).
function splitGroups(text) {
  const sketchIdx = text.indexOf(SKETCH_MARKER);
  const body = sketchIdx === -1 ? text : text.slice(0, sketchIdx);
  return body.split('|').map(g => g.trim()).filter(g => g.length > 0);
}

export function mdlToModelJson(mdlText) {
  if (typeof mdlText !== 'string' || mdlText.trim() === '') {
    throw new Error('Empty or missing .mdl content.');
  }
  let text = mdlText;
  if (text.startsWith('{UTF-8}')) text = text.slice('{UTF-8}'.length);
  if (/:MACRO:/i.test(text)) throw new Error('Macros are not supported.');

  const warnings = [];
  const groups = splitGroups(text);

  // ── Pass 0: split every group into name / raw equation / units / doc,
  //    routing the four control variables separately from ordinary model
  //    variables. A group whose head has no '=' at all (Vensim's own
  //    view/group-header separator blocks, e.g. a run of '*' characters
  //    with a ".Control"-style label) isn't a variable — skipped silently,
  //    same as xmile.js treats a <views> block as cosmetic. ─────────────
  const rawVars = new Map(); // name -> { rawExpr, units, doc }
  const order = [];
  const controls = {};

  for (const group of groups) {
    const parts = group.split('~');
    const head = parts[0] ?? '';
    const eqIdx = head.indexOf('=');
    if (eqIdx === -1) continue;

    const name = head.slice(0, eqIdx).trim();
    const rawExpr = head.slice(eqIdx + 1).trim();
    if (!name || !rawExpr) continue;

    if (name.includes('[')) {
      throw new Error(`'${name}' is a subscripted (arrayed) variable — this importer handles scalar .mdl files only.`);
    }

    const units = (parts[1] || '').trim();
    const doc = (parts.slice(2).join('~') || '').trim();

    const normalized = normalizeControlName(name);
    if (CONTROL_NAMES.has(normalized)) {
      controls[normalized] = rawExpr;
      continue;
    }

    if (rawVars.has(name)) {
      warnings.push(`Duplicate definition of '${name}' — the first one was kept, a later duplicate ignored.`);
      continue;
    }
    rawVars.set(name, { rawExpr, units, doc });
    order.push(name);
  }

  if (rawVars.size === 0) throw new Error('No variable definitions found — is this a valid Vensim .mdl file?');

  // ── Control variables → experimentDefaults ──────────────────────────────
  const timeStep = Number(controls['TIME STEP']);
  const finalTime = Number(controls['FINAL TIME']);
  const initialTime = Number(controls['INITIAL TIME']);
  let savePer = null;
  const savePerRaw = controls['SAVEPER'];
  if (savePerRaw !== undefined) {
    const n = Number(savePerRaw);
    if (Number.isFinite(n)) savePer = n;
    else if (normalizeControlName(savePerRaw) === 'TIME STEP' && Number.isFinite(timeStep)) savePer = timeStep;
  }

  const multiWordNames = [...rawVars.keys()].filter(n => n.includes(' ')).sort((a, b) => b.length - a.length);
  function prep(rawText) { return quoteMultiWordNames(rawText, multiWordNames); }

  // ── Pass 1: which variables are INTEG(...) stocks? ──────────────────────
  const stockNames = new Set();
  const integByName = new Map();
  for (const [name, v] of rawVars) {
    const m = matchIntegCall(v.rawExpr);
    if (m) { stockNames.add(name); integByName.set(name, m); }
  }

  // ── Pass 2: decompose each stock's net expression into signed terms. A
  //    term that's a bare reference to another separately-defined (and
  //    not-yet-claimed) variable "claims" that variable AS the flow —
  //    its own equation becomes the flow's equation, and it's excluded
  //    from becoming a redundant standalone auxiliary later (the common,
  //    expected Vensim pattern: Stock = INTEG(Inflow - Outflow, init),
  //    with Inflow/Outflow separately defined elsewhere). Any other term
  //    (a product, a function call, an inline expression with no name of
  //    its own) is synthesized as a new flow instead. A net expression
  //    that doesn't decompose at all (parseVensimNetTerms returned null —
  //    e.g. it itself failed to parse) becomes ONE net biflow, per the
  //    plan's own documented fallback. ──────────────────────────────────
  const claimedAsFlow = new Map(); // name -> { stockName, sign }
  const flowsByStock = new Map();  // stockName -> [{ name, sign, exprText|null, claimed, biflow }]
  let netFlowCounter = 0;

  for (const name of stockNames) {
    const { net } = integByName.get(name);
    const terms = parseVensimNetTerms(prep(net));
    const flows = [];
    if (terms && terms.length > 0) {
      for (const term of terms) {
        const bareName = /^"([^"]+)"$/.test(term.text.trim()) ? term.text.trim().slice(1, -1) : term.text.trim();
        const isBareRef = /^[A-Za-z_][A-Za-z0-9_]*$/.test(term.text.trim()) || /^"[^"]+"$/.test(term.text.trim());
        if (isBareRef && rawVars.has(bareName) && !stockNames.has(bareName) && !claimedAsFlow.has(bareName)) {
          claimedAsFlow.set(bareName, { stockName: name, sign: term.sign });
          flows.push({ name: bareName, sign: term.sign, exprText: null, claimed: true, biflow: false });
        } else {
          netFlowCounter++;
          flows.push({ name: `${name} flow ${netFlowCounter}`, sign: term.sign, exprText: term.text, claimed: false, biflow: false });
        }
      }
    } else {
      flows.push({ name: `${name} net flow`, sign: 1, exprText: prep(net), claimed: false, biflow: true });
      warnings.push(`Stock '${name}': its net flow expression could not be decomposed into separate +/- terms and was imported as a single net (two-way) flow — please review.`);
    }
    flowsByStock.set(name, flows);
  }

  // ── Build model variables ────────────────────────────────────────────────
  const usedIds = new Set();
  const nameToId = {};
  const stocks = [];
  const flows = [];
  const auxiliaries = [];
  const constants = [];
  const tableFunctions = [];
  let tableCounter = 0;
  function makeTableName() {
    let n;
    do { n = `LookupTable${++tableCounter}`; } while (rawVars.has(n));
    return n;
  }

  function xeqn(rawText) { return translateXmileEquation(prep(rawText), warnings, 'vensim'); }
  function xeqnWithTables(rawText) {
    const { text, tables } = translateEquationWithTables(prep(rawText), warnings, 'vensim', makeTableName);
    for (const tbl of tables) {
      tableFunctions.push({
        id: slugId(tbl.name, 'tf', usedIds), name: tbl.name, inputVariableId: null,
        outputUnits: '', description: '', xyData: tbl.xyData, interpolation: 'linear',
        _pendingInputName: null, // WITH LOOKUP's input is already inlined into `text` via LOOKUP(name, input) — no separate input-variable resolution needed, unlike XMILE's <gf> convention
      });
    }
    return text;
  }

  function isNumericLiteral(eqn) {
    return typeof eqn === 'string' && /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(eqn.trim());
  }

  // Stock ids are assigned FIRST, before any flow/aux/constant — a flow's
  // sourceStockId/destStockId (below) needs a real id to reference, and
  // stocks are the only thing anything else here needs to resolve by id
  // this early (constants/auxiliaries never need to know each other's ids
  // up front, since equations reference by NAME, not id).
  for (const name of stockNames) nameToId[name] = slugId(name, 's', usedIds);

  for (const name of stockNames) {
    const v = rawVars.get(name);
    const { init } = integByName.get(name);
    stocks.push({
      id: nameToId[name], name, units: v.units, initialEquation: xeqnWithTables(init),
      nonNegative: false, description: v.doc,
    });
  }

  for (const stockName of stockNames) {
    const stockId = nameToId[stockName];
    for (const f of flowsByStock.get(stockName)) {
      const id = slugId(f.name, 'f', usedIds);
      nameToId[f.name] = id;
      const claimedVar = f.claimed ? rawVars.get(f.name) : null;
      const equation = f.claimed ? xeqnWithTables(claimedVar.rawExpr) : xeqnWithTables(f.exprText);
      flows.push({
        id, name: f.name, units: f.claimed ? claimedVar.units : '', equation,
        sourceStockId: f.sign < 0 ? stockId : null,
        destStockId: f.sign >= 0 ? stockId : null,
        biflow: f.biflow, description: f.claimed ? claimedVar.doc : '',
      });
    }
  }

  for (const name of order) {
    if (stockNames.has(name) || claimedAsFlow.has(name)) continue;
    const v = rawVars.get(name);
    const eqn = xeqnWithTables(v.rawExpr);
    if (isNumericLiteral(eqn)) {
      const id = slugId(name, 'c', usedIds);
      nameToId[name] = id;
      constants.push({ id, name, units: v.units, value: Number(eqn), min: null, max: null, description: v.doc });
    } else {
      const id = slugId(name, 'a', usedIds);
      nameToId[name] = id;
      auxiliaries.push({ id, name, units: v.units, equation: eqn, description: v.doc });
    }
  }

  const model = {
    name: 'Imported Model',
    description: '',
    stocks, flows, auxiliaries, constants,
    subscriptRanges: [],
    tableFunctions: tableFunctions.map(({ _pendingInputName, ...tf }) => tf),
    causalLinks: [], goals: [],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: {
      stopTime: Number.isFinite(finalTime) ? finalTime : 100,
      dt: Number.isFinite(timeStep) ? timeStep : 0.25,
      startTime: Number.isFinite(initialTime) ? initialTime : 0,
      ...(savePer != null ? { savePer } : {}),
      integrationMethod: 'rk4',
      warmupPeriod: 0, seed: null, stochasticTerms: false,
      outputVariables: stocks.map(s => s.id),
    },
  };

  if (!Number.isFinite(finalTime)) warnings.push("No 'FINAL TIME' control variable found — defaulted stop time to 100.");
  if (!Number.isFinite(timeStep)) warnings.push("No 'TIME STEP' control variable found — defaulted dt to 0.25.");

  return { model, warnings };
}
