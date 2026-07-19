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
      if (tf.interpolation === 'discrete') return xy[i].y;
      const t = (inputVal - xy[i].x) / (xy[i + 1].x - xy[i].x);
      return xy[i].y + t * (xy[i + 1].y - xy[i].y);
    }
  }
  return xy[xy.length - 1].y;
}
