#!/usr/bin/env node
// Regenerates PROMPT_PACK.md from the same buildPromptPackText() used by the
// in-app "AI Prompt Pack" download button in the Model Library, so the
// repo-committed copy never drifts from what that button actually produces.
//
// Usage: npm run prompt-pack

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildPromptPackText } from '../src/llm/prompts.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = join(__dirname, '..', 'PROMPT_PACK.md');

writeFileSync(OUT_PATH, buildPromptPackText());
console.log(`Wrote ${OUT_PATH}`);
