// DELAY1, DELAY3, SMOOTH, DELAY_FIXED implementations.
// Managed by a delay registry; integrated alongside stocks each step.

/**
 * createDelayRegistry(model, dt, integrationMethod) → DelayRegistry
 *
 * Scans model equations for delay function calls and initialises state for each.
 * The integrator calls registry.getOutput() and registry.step() each tick.
 */
export function createDelayRegistry(model, dt, integrationMethod) {
  const delays = new Map(); // key → DelayState
  let delayCounter = 0;

  function registerDelay(fnName, initialInput, T) {
    const key = `d${delayCounter++}`;
    const state = createDelayState(fnName, initialInput, T, dt);
    delays.set(key, state);
    return key;
  }

  // Pre-scan model to find all delay calls and assign keys
  // Keys are deterministic (scan order: flows, auxiliaries, stocks)
  const delayMap = new Map(); // (variableId, argIndex) → key — not needed; registry is per-run

  return {
    registerDelay,
    getOutput(key) {
      const s = delays.get(key);
      return s ? s.output() : 0;
    },
    step(dt) {
      for (const state of delays.values()) state.step(dt);
    },
    reset() {
      for (const state of delays.values()) state.reset();
    },
    size: () => delays.size,
  };
}

// ── Delay state factories ─────────────────────────────────────────────────────

function createDelayState(fnName, initialInput, T, dt) {
  switch (fnName) {
    case 'DELAY1':
    case 'SMOOTH':
      return createDelay1State(initialInput, T);
    case 'DELAY3':
    case 'SMOOTH3': // same three-stage cascade as DELAY3 — SMOOTH3 is DELAY3 under a "perception/averaging" name, same relationship as SMOOTH/DELAY1 above
      return createDelay3State(initialInput, T);
    case 'DELAY_FIXED':
      return createDelayFixedState(initialInput, T, dt);
    default:
      throw new Error(`Unknown delay function: ${fnName}`);
  }
}

// DELAY1 / SMOOTH: single first-order exponential lag
// dOutput/dt = (input - output) / T
function createDelay1State(initialInput, T) {
  if (T <= 0) throw new Error(`DELAY1: time constant T must be positive, got ${T}`);
  let level = initialInput;
  let currentInput = initialInput;
  let currentT = T;

  return {
    setInput(v) { currentInput = v; },
    // 3A (FN-03/D3): variable delay times — T used to be captured once at
    // creation, silently freezing a stock-dependent time constant (e.g.
    // average_lifespan) at its first value for the whole run. The
    // integrator now pushes the freshly-evaluated T alongside every
    // setInput, so dOutput/dt tracks it, matching Vensim/Stella.
    setDelayTime(T2) {
      if (T2 <= 0) throw new Error(`DELAY1: time constant T must be positive, got ${T2}`);
      currentT = T2;
    },
    output() { return level; },
    step(dt) {
      // Euler step on the ODE
      level += dt * (currentInput - level) / currentT;
    },
    reset() { level = initialInput; currentInput = initialInput; currentT = T; },
  };
}

// DELAY3: three cascaded DELAY1 stages, each with time constant T/3
function createDelay3State(initialInput, T) {
  if (T <= 0) throw new Error(`DELAY3: time constant T must be positive, got ${T}`);
  let t3 = T / 3;
  let l1 = initialInput;
  let l2 = initialInput;
  let l3 = initialInput;
  let currentInput = initialInput;

  return {
    setInput(v) { currentInput = v; },
    // 3A (FN-03/D3): see createDelay1State's setDelayTime comment — each
    // of the three cascaded stages tracks the live T/3.
    setDelayTime(T2) {
      if (T2 <= 0) throw new Error(`DELAY3: time constant T must be positive, got ${T2}`);
      t3 = T2 / 3;
    },
    output() { return l3; },
    step(dt) {
      const newL1 = l1 + dt * (currentInput - l1) / t3;
      const newL2 = l2 + dt * (l1 - l2) / t3;
      const newL3 = l3 + dt * (l2 - l3) / t3;
      l1 = newL1; l2 = newL2; l3 = newL3;
    },
    reset() { l1 = l2 = l3 = initialInput; currentInput = initialInput; t3 = T / 3; },
  };
}

// DELAY_FIXED: pure pipeline (conveyor) delay
// Output emerges exactly T time units after input entered
function createDelayFixedState(initialInput, T, dt) {
  if (T <= 0) throw new Error(`DELAY_FIXED: delay time T must be positive, got ${T}`);
  const bufLen = Math.max(1, Math.round(T / dt));
  const actualDelay = bufLen * dt;
  if (Math.abs(actualDelay - T) > dt * 0.01) {
    // T/dt is not an integer — warn (non-blocking)
    // console.warn(`DELAY_FIXED: T=${T} is not an exact multiple of DT=${dt}; using ${bufLen} slots (delay=${actualDelay})`);
  }
  const buf = new Array(bufLen).fill(initialInput);
  let head = 0;
  let currentInput = initialInput;

  return {
    setInput(v) { currentInput = v; },
    // 3A (FN-03): deliberately NO setDelayTime here — a pipeline delay's
    // buffer length is physically fixed at creation (T/dt slots), so a
    // time-varying T can't be honoured the way the exponential delays now
    // do. The integrator detects the absence of setDelayTime, compares
    // the live T against this captured value, and pushes a run warning
    // the first time it drifts, instead of silently ignoring it.
    capturedDelayTime: T,
    output() { return buf[head]; },
    step(_dt) {
      buf[head] = currentInput;
      head = (head + 1) % bufLen;
    },
    reset() { buf.fill(initialInput); head = 0; currentInput = initialInput; },
  };
}

// ── Convenience: create a single named delay ──────────────────────────────────
export function createDelay(fnName, initialInput, T, dt) {
  return createDelayState(fnName, initialInput, T, dt);
}
