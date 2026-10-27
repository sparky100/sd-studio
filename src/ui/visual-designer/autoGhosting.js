// Retained for the historical layout-baseline capture script only.
// Batch 10 retires automatic ghost creation, including direct callers of
// this former policy. Returning null preserves its existing no-change API.
// User actions create eligible ghosts through addGhostEntry in ghosts.js.
export function applyAutoGhostPolicy() {
  return null;
}
