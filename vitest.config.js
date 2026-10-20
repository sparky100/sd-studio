import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// `npm test` (`vitest run`, no path) previously ran every test file under
// one process-wide environment. `test:engine`/`test:ui` compensated by
// passing --environment explicitly, but the plain `npm test` command
// documented as "run all tests" (CLAUDE.md §12) always ran the jsdom-only
// tests/ui suite under node instead, failing every one of them with
// "document is not defined". Vitest 4 doesn't have a match-globs-to-
// environment option any more (the old `environmentMatchGlobs` config key
// is gone) — per-directory environments are expressed as Projects instead.
export default defineConfig({
  test: {
    globals: true,
    projects: [
      {
        extends: true,
        test: { name: 'engine', environment: 'node', include: ['tests/engine/**/*.test.js', 'tests/llm/**/*.test.js', 'tests/db/**/*.test.js', 'tests/mcp/**/*.test.js', 'tests/reports/**/*.test.js'] },
      },
      {
        extends: true,
        plugins: [react()],
        test: { name: 'ui', environment: 'jsdom', include: ['tests/ui/**/*.test.{js,jsx}'] },
      },
    ],
  },
})
