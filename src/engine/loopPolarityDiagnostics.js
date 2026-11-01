// Compare signed scores on this trajectory, never claim a global polarity.
export function loopPolarityDiagnostics(loop, intervals) {
  const expected = loop.type === 'B' ? -1 : 1;
  const mismatches = [];
  for (const interval of intervals || []) {
    const score = interval.shares?.find(s => s.loopId === loop.id)?.signedShare;
    if (!Number.isFinite(score) || Math.abs(score) <= 1e-10 || Math.sign(score) === expected) continue;
    const last = mismatches[mismatches.length - 1];
    if (last && last.end === interval.time) last.end = interval.timeEnd;
    else mismatches.push({ start: interval.time, end: interval.timeEnd });
  }
  return mismatches;
}
