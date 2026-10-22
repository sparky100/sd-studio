// The contents of public/downloads/version.json: the server's version, a
// one-line summary of what changed (release.json), and a hash of the
// built server. Shared by pack.mjs (writes it) and check.mjs (checks it).
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

export function versionInfo(here) {
  const pkg = JSON.parse(readFileSync(`${here}package.json`, 'utf8'));
  const release = JSON.parse(readFileSync(`${here}release.json`, 'utf8'));
  const server = readFileSync(`${here}dist/loop-mcp.mjs`);
  return {
    version: pkg.version,
    notes: String(release.notes || ''),
    serverSha256: createHash('sha256').update(server).digest('hex'),
  };
}
