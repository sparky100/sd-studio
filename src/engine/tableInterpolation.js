// Pure table-function interpolation — extracted from integrator.js so that
// both the integrator (for table function evaluation) and equations.js (for
// LOOKUP()) can import it without circular dependency risk.

export function interpolateTable(tf, inputVal) {
  const xy = tf.xyData;
  if (!xy || xy.length === 0) return 0;
  if (inputVal <= xy[0].x) return xy[0].y;
  if (inputVal >= xy[xy.length - 1].x) return xy[xy.length - 1].y;

  for (let i = 0; i < xy.length - 1; i++) {
    if (inputVal >= xy[i].x && inputVal <= xy[i + 1].x) {
      // 3A (CR-08): duplicate x-points used to divide by zero here — the
      // NaN then propagated to the run-killing non-finite guard with a
      // misleading "check for a division that can hit zero" message. The
      // validator now rejects duplicate/unsorted xyData at model build,
      // but runtime configs can bypass validation (buildModel merges
      // arbitrary config), so guard defensively: take the later point.
      if (xy[i + 1].x === xy[i].x) return xy[i + 1].y;
      // 3A (CR-08): discrete mode used to return the PREVIOUS segment's y
      // exactly at a breakpoint (inputVal === xy[i+1].x matched segment i
      // first). A step function's value AT its step time is the new value,
      // so fall through to the next segment, whose left endpoint owns it.
      if (tf.interpolation === 'discrete') {
        if (inputVal < xy[i + 1].x) return xy[i].y;
        continue;
      }
      const t = (inputVal - xy[i].x) / (xy[i + 1].x - xy[i].x);
      return xy[i].y + t * (xy[i + 1].y - xy[i].y);
    }
  }
  return xy[xy.length - 1].y;
}
