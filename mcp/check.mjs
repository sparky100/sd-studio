// Fails if the files Loop serves (public/downloads/) are out of date: a
// fresh build of the server must match public/downloads/loop-mcp.mjs, and
// the extension must contain that same server and the current manifest.
// The bundle carries copies of Loop's engine and analysis code, so any
// change to those needs `npm run pack` here. Runs in CI (mcp-bundle.yml).
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { versionInfo } from './versionInfo.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const published = fileURLToPath(new URL('../public/downloads/', import.meta.url));
const mcpb = fileURLToPath(new URL('./node_modules/@anthropic-ai/mcpb/dist/cli/cli.js', import.meta.url));
const tmp = mkdtempSync(path.join(os.tmpdir(), 'loop-mcp-check-'));
const problems = [];
try {
  execFileSync(process.execPath, [`${here}build.mjs`], { stdio: ['ignore', 'ignore', 'inherit'] });
  const fresh = readFileSync(`${here}dist/loop-mcp.mjs`);
  const read = f => { try { return readFileSync(f); } catch { return null; } };
  const served = read(`${published}loop-mcp.mjs`);
  if (!served) problems.push('public/downloads/loop-mcp.mjs is missing');
  else if (!served.equals(fresh)) problems.push('public/downloads/loop-mcp.mjs is out of date');

  if (!read(`${published}loop.mcpb`)) problems.push('public/downloads/loop.mcpb is missing');
  else {
    execFileSync(process.execPath, [mcpb, 'unpack', `${published}loop.mcpb`, tmp], { stdio: 'ignore' });
    if (!readFileSync(path.join(tmp, 'server', 'loop-mcp.mjs')).equals(fresh)) problems.push('public/downloads/loop.mcpb contains an out-of-date server');
    const inBundle = JSON.parse(readFileSync(path.join(tmp, 'manifest.json'), 'utf8'));
    const current = JSON.parse(readFileSync(`${here}bundle/manifest.json`, 'utf8'));
    if (JSON.stringify(inBundle) !== JSON.stringify(current)) problems.push('public/downloads/loop.mcpb contains an out-of-date manifest');
  }
  // version.json must describe the server being served...
  const expected = versionInfo(here);
  const servedInfo = read(`${published}version.json`);
  if (!servedInfo) problems.push('public/downloads/version.json is missing');
  else if (JSON.stringify(JSON.parse(servedInfo)) !== JSON.stringify(expected)) problems.push('public/downloads/version.json is out of date');
  // ...and a changed server must carry a new version, or installed copies
  // never learn there is an update. LOOP_BASE_VERSION_JSON is the base
  // branch's version.json (CI supplies it on a pull request).
  const basePath = process.env.LOOP_BASE_VERSION_JSON;
  const baseRaw = basePath ? read(basePath) : null;
  if (baseRaw && baseRaw.length) {
    let base = null;
    try { base = JSON.parse(baseRaw); } catch { base = null; }
    if (base && base.serverSha256 && base.serverSha256 !== expected.serverSha256 && base.version === expected.version) {
      problems.push(`the server changed but its version is still ${expected.version} — bump "version" in mcp/package.json and mcp/bundle/manifest.json, and update mcp/release.json, so installed copies are told to update`);
    }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
if (problems.length) {
  console.error(`The Loop MCP downloads need attention:\n- ${problems.join('\n- ')}\nThen run: cd mcp && npm ci && npm run pack — and commit public/downloads/.`);
  process.exit(1);
}
console.log('Loop MCP downloads are up to date.');
