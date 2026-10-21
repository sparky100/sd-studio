// Loop MCP server — local (stdio). Lets an AI assistant on the user's own
// computer (Claude Desktop, Claude Code, Cursor, VS Code, …) read Loop's
// model format, validate and run models with Loop's real engine, analyse
// loop dominance, fit models to data and save them as files Loop imports.
// See ../README.md for setup.

import './stdio-guard.js';
import os from 'node:os';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { VERSION, ToolError, MAX_SCENARIOS, MAX_SWEEP_RUNS, formatGuide, listModels, readModel, validate, run, loopDominance, checkApproach, explain, assertModel, checkFit, calibrate, compareScenarios, sensitivity, save } from './tools.js';

function modelsFolder(argv = process.argv.slice(2)) {
  const i = argv.indexOf('--folder');
  // A desktop extension passes the folder setting as LOOP_MODELS_DIR; left
  // unset, it arrives as the literal "${user_config.…}" placeholder.
  const fromEnv = process.env.LOOP_MODELS_DIR;
  const env = fromEnv && !fromEnv.includes('${') ? fromEnv : null;
  const raw = (i >= 0 && argv[i + 1]) || env || path.join(os.homedir(), 'Documents', 'Loop models');
  return path.resolve(raw.replace(/^~(?=$|[\\/])/, os.homedir()));
}

const FOLDER = modelsFolder();

const WORKFLOW = `How to build a Loop model with these tools:
1. Read the format first: loop_get_format() gives the schema, the equation rules and a complete example model. Use example "with-data" if the person has data to fit.
2. Draft the model JSON, then loop_validate_model. Fix every error and re-validate until there are none.
3. loop_explain tells you how any part of a model works — for a variable, how it is calculated and what it depends on; for a sub-model, what it holds and what crosses its boundary. Use it to understand a model you have been given before you say anything about it.
4. loop_run_model. Read the results, goals and "Things to check" critically: does the behaviour match what the person described (growth, decline, overshoot, oscillation)? Fix structure or numbers that don't. loop_loop_dominance says which feedback loop drives the behaviour, and when. loop_check_approach says whether the model's behaviour really comes from feedback or whether a spreadsheet would do; if it says a spreadsheet would do and the person wanted system dynamics, look at its suggestions.
   For "what if" questions, don't edit the model: use \`set\` on loop_run_model for a quick try, loop_compare_scenarios to compare options side by side (including the model's saved scenarios), and loop_sensitivity to see how results respond across a range of a parameter, and where the behaviour changes.
   When you need to compute with the results, chain analyses, or compare values exactly, pass \`format: "json"\` to loop_run_model, loop_compare_scenarios, loop_sensitivity, loop_check_fit, loop_calibrate, loop_assert_model or loop_loop_dominance: the answer is then the same findings as structured JSON you can parse and work with.
5. If there is data, loop_check_fit says how close the model is. Only if the person agrees, loop_calibrate the constants you are genuinely unsure of, and say a good fit shows the values are consistent with the data, not that they are right.
6. If the model carries its own tests, loop_assert_model checks the run against them: the expected values stored in the model's "tests" array, and the goals that must hold at every step. A red test means the change moved the model's behaviour — say so rather than reporting a clean run.
7. loop_save_model with a clear name. Tell the person the file name and that they open it in Loop with Model Library → + New Model → Import JSON.
Say which numbers you assumed.`;

const server = new McpServer(
  { name: 'loop', version: VERSION },
  { instructions: `Tools for Loop, a system dynamics (stocks and flows) modelling app. Models are JSON files in ${FOLDER}.\n\n${WORKFLOW}` },
);

const modelArg = z.any().optional().describe('The model: a Loop model JSON object (as Loop exports it). Give this or `file`.');
const fileArg = z.string().optional().describe('A model file in the Loop models folder, e.g. "Bass diffusion.json". Give this or `model`.');
const runArgs = {
  stopTime: z.number().optional().describe('End time (default: the model\'s own experiment setting)'),
  dt: z.number().positive().optional().describe('Time step (default: the model\'s own experiment setting)'),
};
const setArg = z.record(z.number()).optional().describe('Try different values without editing the model: constants or stocks\' starting values by name, e.g. { "word_of_mouth": 0.2 }');
const outputsArg = z.array(z.string()).optional().describe('Stocks, flows or variables to report, by name (default: the stocks)');
const formatArg = z.enum(['text', 'json']).optional().describe('"text" (default): a readable answer. "json": the same findings as machine-readable structured data (a JSON text block) for computing, comparing and chaining analyses.');

function text(t) { return { content: [{ type: 'text', text: t }] }; }

// Turns expected problems (bad JSON, missing file) into a readable tool
// error the assistant can act on, rather than a protocol error.
function handler(fn) {
  return async args => {
    try { return text(await fn(args || {})); }
    catch (e) {
      const msg = e instanceof ToolError ? e.message : `Unexpected error: ${e?.message || e}`;
      return { ...text(msg), isError: true };
    }
  };
}

server.registerTool('loop_get_format', {
  title: 'Loop model format',
  description: 'The Loop model JSON format: schema, equation grammar and rules (the same ones Loop\'s own AI uses), how to attach data, and a complete example model.',
  inputSchema: { example: z.enum(['basic', 'with-data', 'none']).optional().describe('"basic" (default): a Bass diffusion model; "with-data": a model with data attached for fitting; "none": rules only') },
  annotations: { readOnlyHint: true },
}, handler(({ example }) => formatGuide(example)));

server.registerTool('loop_list_models', {
  title: 'List Loop models',
  description: `List the model files in the Loop models folder (${FOLDER}).`,
  inputSchema: {},
  annotations: { readOnlyHint: true },
}, handler(() => listModels(FOLDER)));

server.registerTool('loop_read_model', {
  title: 'Read a Loop model',
  description: 'Read a model file from the Loop models folder (for example one exported from Loop) and return its JSON.',
  inputSchema: { file: z.string().describe('File name, e.g. "SIR epidemic.json"') },
  annotations: { readOnlyHint: true },
}, handler(({ file }) => readModel(FOLDER, file)));

server.registerTool('loop_validate_model', {
  title: 'Validate a Loop model',
  description: 'Check a model with Loop\'s own validator. Returns blocking errors (Loop won\'t run the model) and warnings.',
  inputSchema: { model: modelArg, file: fileArg },
  annotations: { readOnlyHint: true },
}, handler(args => validate(args, FOLDER)));

server.registerTool('loop_run_model', {
  title: 'Run a Loop model',
  description: 'Run a model with Loop\'s simulation engine and summarise the behaviour: each stock\'s start, end, peak and trough with when they happen, flows and key variables, the model\'s goals (met or missed), and things to check such as stocks going negative.',
  inputSchema: { model: modelArg, file: fileArg, set: setArg, format: formatArg, ...runArgs },
  annotations: { readOnlyHint: true },
}, handler(args => run(args, FOLDER)));

server.registerTool('loop_loop_dominance', {
  title: 'Loop dominance',
  description: 'Which feedback loop drives the behaviour, and when: the run split into phases with the loop in charge of each, loops ranked by influence, and each loop\'s share of the behaviour over time. The same analysis as Loop\'s Run → Dominance.',
  inputSchema: { model: modelArg, file: fileArg, set: setArg, format: formatArg, ...runArgs },
  annotations: { readOnlyHint: true },
}, handler(args => loopDominance(args, FOLDER)));

server.registerTool('loop_check_approach', {
  title: 'Excel or Loop?',
  description: 'Does this model need system dynamics, or would a spreadsheet do? Reads the feedback structure from the equations (loops through several variables or stocks, delays and nonlinear effects inside them) and runs the model to see whether control passes between loops. Gives a verdict, the reasons, and what would make system dynamics worth using (for example inputs that follow a set path over time instead of responding to the model). The same check as Loop\'s Overview → Excel or Loop?.',
  inputSchema: { model: modelArg, file: fileArg, ...runArgs },
  annotations: { readOnlyHint: true },
}, handler(args => checkApproach(args, FOLDER)));

server.registerTool('loop_explain', {
  title: 'Explain the model',
  description: 'How does this part of the model work? For a variable: its formula, what it depends on, what depends on it, the feedback loops it sits in, the goals that measure it, and the evidence behind it — with the formula expanded step by step into the values it is built from. For a sub-model: its members, the stocks it holds and what moves them, and its boundary — what it takes in from outside and what it feeds out. Read the model\'s own structure, not a guess at it.',
  inputSchema: {
    model: modelArg, file: fileArg,
    element: z.string().describe('The variable or sub-model to explain, by name, e.g. "Capacity" or "Supply".'),
    format: formatArg,
  },
  annotations: { readOnlyHint: true },
}, handler(args => explain(args, FOLDER)));

server.registerTool('loop_assert_model', {
  title: "Check the model's own tests",
  description: "Run the model and check it against its own test suite: the expected values stored in the model's \"tests\" array, each compared with what the run actually produced, plus the goal assertions (goals that must hold at every step). Green or red per test, with the deviation. A goal says what must be true; a test says what the model did, so a change that moves its behaviour is visible rather than discovered later.",
  inputSchema: { model: modelArg, file: fileArg, set: setArg, format: formatArg, ...runArgs },
  annotations: { readOnlyHint: true },
}, handler(args => assertModel(args, FOLDER)));

server.registerTool('loop_check_fit', {
  title: 'Check fit to data',
  description: 'Run the model and compare it with the data attached to it (evidence records of type "data", linked to variables through backingLinks): how far off it typically is, in plain words, plus RMSE and R² per variable.',
  inputSchema: { model: modelArg, file: fileArg, set: setArg, format: formatArg, ...runArgs },
  annotations: { readOnlyHint: true },
}, handler(args => checkFit(args, FOLDER)));

server.registerTool('loop_calibrate', {
  title: 'Calibrate constants to data',
  description: 'Search for the values of the named constants that bring the model closest to its attached data (the same search as Loop\'s Run → Fit to data). Reports the best values and the gap before and after. Does not change the model unless saveAs is given, which saves a fitted copy. Only adjust constants that are genuinely uncertain.',
  inputSchema: {
    model: modelArg,
    file: fileArg,
    constants: z.array(z.string()).describe('Names of the constants to adjust'),
    ranges: z.record(z.array(z.number()).length(2)).optional().describe('Search range per constant, e.g. { "word_of_mouth": [0, 1] }. Default: the constant\'s own min/max, else 10× its value either way.'),
    saveAs: z.string().optional().describe('Save the fitted model under this name'),
    format: formatArg,
    ...runArgs,
  },
  annotations: { readOnlyHint: false, destructiveHint: false },
}, handler(args => calibrate(args, FOLDER)));

server.registerTool('loop_compare_scenarios', {
  title: 'Compare scenarios',
  description: `Run the model as it is alongside up to ${MAX_SCENARIOS} scenarios (different values for constants or stocks' starting values) with the same settings, and compare them side by side: each output's end value and change against the model as it is, its peak and when, its lowest value and the shape of the run, and which goals each scenario meets. Scenarios can be given here, or taken from the scenarios saved with the model (Export JSON includes them). Runs are deterministic, so differences are exact.`,
  inputSchema: {
    model: modelArg,
    file: fileArg,
    scenarios: z.array(z.object({ name: z.string(), set: z.record(z.number()) })).optional().describe('e.g. [{ "name": "Fast word of mouth", "set": { "word_of_mouth": 0.2 } }]'),
    saved: z.union([z.literal('all'), z.array(z.string())]).optional().describe('Saved scenarios to include, by name, or "all"'),
    baseName: z.string().optional().describe('Label for the model as it is (default "As is")'),
    outputs: outputsArg,
    format: formatArg,
    ...runArgs,
  },
  annotations: { readOnlyHint: true },
}, handler(args => compareScenarios(args, FOLDER)));

server.registerTool('loop_sensitivity', {
  title: 'Sensitivity',
  description: `Vary one parameter (a constant or a stock's starting value) across a range, or two together as a grid, and report how the outputs respond: values at each step, where the behaviour changes shape (e.g. steady growth to overshoot), which outputs move most, and which goals are met. Up to ${MAX_SWEEP_RUNS} runs. The model is not changed.`,
  inputSchema: {
    model: modelArg,
    file: fileArg,
    parameter: z.string().describe('The constant or stock to vary, by name'),
    range: z.array(z.number()).length(2).optional().describe('[lowest, highest] (default: the constant\'s own min/max, else ±50% of its value)'),
    steps: z.number().int().min(2).max(21).optional().describe('Number of values (default 5)'),
    parameter2: z.string().optional().describe('A second parameter, for a two-way grid'),
    range2: z.array(z.number()).length(2).optional(),
    steps2: z.number().int().min(2).max(21).optional().describe('Default 5'),
    outputs: outputsArg,
    format: formatArg,
    ...runArgs,
  },
  annotations: { readOnlyHint: true },
}, handler(args => sensitivity(args, FOLDER)));

server.registerTool('loop_save_model', {
  title: 'Save a Loop model',
  description: 'Save a model to the Loop models folder as a file Loop can import (Model Library → + New Model → Import JSON). Validates first and refuses a model with errors unless allowErrors is true. Never overwrites an existing file unless overwrite is true: it adds " (2)", " (3)"… instead.',
  inputSchema: {
    name: z.string().describe('Model name, also used for the file name'),
    model: z.any().describe('The model JSON object. May include "scenarios": [{ "name", "description", "overrides": { name: value } }], which Loop imports as saved scenarios.'),
    description: z.string().optional(),
    overwrite: z.boolean().optional(),
    allowErrors: z.boolean().optional(),
  },
  annotations: { destructiveHint: false },
}, handler(args => save(args, FOLDER)));

server.registerPrompt('build_model', {
  title: 'Build a Loop model',
  description: 'Describe a system; the assistant builds, checks, runs and saves a Loop model for it.',
  argsSchema: { system: z.string().describe('The system to model, in plain words') },
}, ({ system }) => ({
  messages: [{
    role: 'user',
    content: { type: 'text', text: `Build a Loop system dynamics model of this system:\n\n${system}\n\n${WORKFLOW}\nAsk me about anything essential you can't reasonably assume, and list the assumptions you made.` },
  }],
}));

await server.connect(new StdioServerTransport());
console.error(`Loop MCP ${VERSION} ready — models folder: ${FOLDER}`);
