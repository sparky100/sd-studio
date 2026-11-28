// One shared requestAnimationFrame loop that moves the replay dots along
// every pipe. Each PipeFlowEdge registers its dot path here and updates its
// speed when the scrub position changes; the loop writes stroke-dashoffset
// straight onto the SVG element, so the dots move every frame without React
// re-rendering anything. The loop only runs while at least one pipe is
// playing with a nonzero speed, and stops itself otherwise. Users who ask
// their device for reduced motion get still dots (the pipe's colour still
// shows a reversed flow).

const entries = new Set();
let rafId = 0;
let last = 0;

function prefersReducedMotion() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function active(e) {
  return e.playing && e.speed !== 0 && !!e.el;
}

function tick(now) {
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  let any = false;
  for (const e of entries) {
    if (!active(e)) continue;
    any = true;
    // Moving the dash pattern forward along the path = negative offset.
    e.phase = (e.phase + e.speed * dt) % 1000;
    e.el.setAttribute('stroke-dashoffset', String(-e.phase));
  }
  rafId = any ? window.requestAnimationFrame(tick) : 0;
  if (!any) last = 0;
}

function ensureRunning() {
  if (rafId || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
  if (prefersReducedMotion()) return;
  for (const e of entries) {
    if (active(e)) { rafId = window.requestAnimationFrame(tick); return; }
  }
}

// Returns a handle with update({ speed, playing }) and dispose().
export function registerPipeDots(el) {
  const entry = { el, speed: 0, playing: false, phase: 0 };
  entries.add(entry);
  return {
    update({ speed, playing }) {
      entry.speed = speed;
      entry.playing = playing;
      ensureRunning();
    },
    dispose() {
      entries.delete(entry);
      entry.el = null;
    },
  };
}

// Test hook.
export function _activePipeCount() {
  let n = 0;
  for (const e of entries) if (active(e)) n++;
  return n;
}
