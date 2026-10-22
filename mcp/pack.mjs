// Packs dist/loop-mcp.mjs into dist/loop.mcpb (a Claude Desktop extension
// the user installs by double-clicking), then publishes both to Loop's
// public/downloads/, where the app's "Connect AI app" dialog links to them.
// Run `npm run pack` (it builds first). check.mjs verifies the published
// copies are current.
import { mkdirSync, rmSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { versionInfo } from './versionInfo.mjs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const publish = fileURLToPath(new URL('../public/downloads/', import.meta.url));
const stage = `${here}.mcpb-stage`;
rmSync(stage, { recursive: true, force: true });
mkdirSync(`${stage}/server`, { recursive: true });
copyFileSync(`${here}dist/loop-mcp.mjs`, `${stage}/server/loop-mcp.mjs`);
copyFileSync(`${here}bundle/manifest.json`, `${stage}/manifest.json`);

// The manifest's version must match the package's.
const pkg = JSON.parse(readFileSync(`${here}package.json`, 'utf8'));
const manifest = JSON.parse(readFileSync(`${stage}/manifest.json`, 'utf8'));
if (manifest.version !== pkg.version) throw new Error(`bundle/manifest.json version ${manifest.version} ≠ package.json ${pkg.version}`);

// Run the CLI with node itself rather than node_modules/.bin, whose Windows
// shims can't be executed directly by execFileSync.
const mcpb = fileURLToPath(new URL('./node_modules/@anthropic-ai/mcpb/dist/cli/cli.js', import.meta.url));
execFileSync(process.execPath, [mcpb, 'validate', `${stage}/manifest.json`], { stdio: 'inherit' });
execFileSync(process.execPath, [mcpb, 'pack', stage, `${here}dist/loop.mcpb`], { stdio: 'inherit' });
rmSync(stage, { recursive: true, force: true });

mkdirSync(publish, { recursive: true });
copyFileSync(`${here}dist/loop.mcpb`, `${publish}loop.mcpb`);
copyFileSync(`${here}dist/loop-mcp.mjs`, `${publish}loop-mcp.mjs`);
// version.json — what an installed server checks to see whether it is out
// of date (src/updates.js). Carries a hash of the server, so CI can tell a
// changed server whose version was not bumped (check.mjs).
writeFileSync(`${publish}version.json`, `${JSON.stringify(versionInfo(here), null, 2)}\n`);
console.log(`Published to ${publish}`);
