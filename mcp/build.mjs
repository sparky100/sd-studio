// Bundles the server and Loop's engine, validator and analysis code into
// one file, dist/loop-mcp.mjs, that runs with plain `node` — nothing to install.
import { build } from 'esbuild';
import { chmodSync } from 'node:fs';

const outfile = new URL('./dist/loop-mcp.mjs', import.meta.url).pathname;

await build({
  entryPoints: [new URL('./src/server.js', import.meta.url).pathname],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  // Some of the MCP SDK's dependencies are CommonJS and call require().
  banner: { js: "#!/usr/bin/env node\nimport { createRequire as __createRequire } from 'node:module';\nconst require = __createRequire(import.meta.url);" },
  legalComments: 'none',
  logLevel: 'warning',
});
chmodSync(outfile, 0o755);
console.log(`Built ${outfile}`);
