// Pure helper for live parameter slider range fallback — extracted so it
// can be unit-tested without any DOM or Supabase dependency.

export function computeSliderRange(param) {
  if (param.min != null && param.max != null && param.min < param.max) {
    return { min: param.min, max: param.max };
  }
  const v = param.value ?? 0;
  if (v === 0) return { min: 0, max: 10 };
  const half = Math.abs(v) * 0.5;
  return { min: v - half, max: v + half };
}
