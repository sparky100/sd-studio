// Bundles the server and Loop's engine, validator and analysis code into
// one file, dist/loop-mcp.mjs, that runs with plain `node` — nothing to install.
import { build } from 'esbuild';
import { chmodSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const outfile = fileURLToPath(new URL('./dist/loop-mcp.mjs', import.meta.url));
// The modelling guide (the loop-modelling skill), inlined for loop_get_guide.
const guide = readFileSync(fileURLToPath(new URL('./skills/loop-modelling/SKILL.md', import.meta.url)), 'utf8');

await build({
  // Pin the working dir so the module comments esbuild emits for bundled
  // node_modules files (node_modules/... vs mcp/node_modules/...) don't
  // depend on the directory the build was launched from — otherwise
  // `node mcp/check.mjs` from the repo root would disagree with a `pack`
  // run from inside mcp/, purely on those path labels.
  absWorkingDir: fileURLToPath(new URL('.', import.meta.url)),
  // Keep dependency paths local to the checkout when node_modules is a
  // worktree junction; machine-specific real paths must not enter downloads.
  preserveSymlinks: true,
  entryPoints: [fileURLToPath(new URL('./src/server.js', import.meta.url))],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  // Some of the MCP SDK's dependencies are CommonJS and call require().
  banner: { js: "#!/usr/bin/env node\nimport { createRequire as __createRequire } from 'node:module';\nconst require = __createRequire(import.meta.url);" },
  define: { __LOOP_GUIDE__: JSON.stringify(guide) },
  legalComments: 'none',
  logLevel: 'warning',
});
chmodSync(outfile, 0o755);
console.log(`Built ${outfile}`);
