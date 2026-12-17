// Pure table-function interpolation — extracted from integrator.js so that
// both the integrator (for table function evaluation) and equations.js (for
// LOOKUP()) can import it without circular dependency risk.

export function interpolateTable(tf, inputVal) {
  let xy = tf.xyData;
  if (!xy || xy.length === 0) return 0;
  // The validator rejects points that are not in increasing x order, but a
  // runtime config can bypass it. A descending or shuffled table used to
  // clamp or interpolate against the wrong neighbours and return a plausible
  // wrong number, so read it in x order instead (a sorted copy; the common
  // sorted case costs one pass and no allocation).
  for (let i = 1; i < xy.length; i++) {
    if (xy[i].x < xy[i - 1].x) { xy = [...xy].sort((p, q) => p.x - q.x); break; }
  }
  // 3F (FN-07): extrapolation mode. 'clamp' (the default, and the only
  // behaviour before 3F) holds the endpoint y outside the table's range;
  // 'linear' projects the first/last segment's slope onwards (Vensim's
  // LOOKUP EXTRAPOLATE / XMILE gf type="extrapolate"). Discrete tables
  // always clamp — a step function has no slope to project.
  const extrapolate = tf.extrapolation === 'linear' && tf.interpolation !== 'discrete' && xy.length >= 2;
  if (inputVal <= xy[0].x) {
    if (extrapolate && inputVal < xy[0].x && xy[1].x !== xy[0].x) {
      const slope = (xy[1].y - xy[0].y) / (xy[1].x - xy[0].x);
      return xy[0].y + slope * (inputVal - xy[0].x);
    }
    return xy[0].y;
  }
  if (inputVal >= xy[xy.length - 1].x) {
    const a = xy[xy.length - 2], b = xy[xy.length - 1];
    if (extrapolate && inputVal > b.x && b.x !== a.x) {
      const slope = (b.y - a.y) / (b.x - a.x);
      return b.y + slope * (inputVal - b.x);
    }
    return b.y;
  }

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
