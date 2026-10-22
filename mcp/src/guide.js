// Loop's modelling method (skills/loop-modelling/SKILL.md): Describe or
// Interview (the three strategies of src/llm/interview/), structuring
// stocks, flows and feedback, which tool answers which question, evidence
// mode, and how to report. The format guide says what a model may contain;
// this says how to build a good one. The same file is the Claude skill, so
// the assistant gets the method whether or not the skill is installed.
import { readFileSync } from 'node:fs';

/* global __LOOP_GUIDE__, URL */
export function loadGuideText() {
  // The bundled server (build.mjs) inlines the file; running from source
  // reads it from the repo.
  const raw = typeof __LOOP_GUIDE__ !== 'undefined'
    ? __LOOP_GUIDE__
    : readFileSync(new URL('../skills/loop-modelling/SKILL.md', import.meta.url), 'utf8');
  return stripFrontmatter(raw);
}

// The skill's YAML header (name, description) is for Claude's skill loader,
// not for the reader.
export function stripFrontmatter(text) {
  return String(text).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n+/, '').trim();
}
