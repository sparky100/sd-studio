// One rule for "this series does not really move". A swing smaller than a
// millionth of the series' own magnitude is floating-point drift or rounding,
// not behaviour, so a summary must call the series steady rather than
// describe turning points or oscillation in it. (A million people drifting by
// a billionth of a person is flat.) Relative to the series itself, so a
// quantity that is genuinely tiny but moves in proportion still counts.
export const NEGLIGIBLE_RELATIVE_SWING = 1e-6;

export function isNegligibleSwing(min, max) {
  const range = max - min;
  if (!(range >= 0)) return false;
  if (range === 0) return true;
  const scale = Math.max(Math.abs(min), Math.abs(max));
  return range <= NEGLIGIBLE_RELATIVE_SWING * scale;
}
