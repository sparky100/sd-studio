import { describe, test, expect } from 'vitest';
import { MODEL_FORMAT_VERSION, formatFingerprint, fileFormatVersion, isNewerFormat, FORMAT_FIELD } from '../../src/engine/modelFormat.js';

// If this test fails, the engine's function catalog changed. A model using
// the new function cannot be read by an older Loop MCP server, so:
//   1. bump MODEL_FORMAT_VERSION in src/engine/modelFormat.js, and
//   2. update both pins below together.
// Older servers will then tell the user to update rather than report the
// model as invalid.
const PINNED_VERSION = 7;
const PINNED_FUNCTIONS = 'ABS,ARCCOS,ARCSIN,ARCTAN,COS,DATA,DELAY1,DELAY3,DELAY_FIXED,DELAY_N,EXP,EXPONENTIAL,FLOOR,FORECAST,IF_THEN_ELSE,INITIAL,INTEGER,LN,LOG,LOGNORMAL,LOOKUP,MAX,MEAN,MIN,MODULO,NORMAL,NPV,PINK_NOISE,POISSON,PULSE,PULSE_TRAIN,RAMP,ROUND,SAMPLE_IF_TRUE,SAMPLE_ON_CHANGE,SIN,SMOOTH,SMOOTH3,SMOOTH_N,SQRT,STEP,SUM,TAN,TREND,TRIANGULAR,UNIFORM,VMAX,VMIN,XIDZ,ZIDZ';

describe('the model format version', () => {
  test('is bumped whenever the function catalog changes', () => {
    expect(formatFingerprint(), 'The function catalog changed: bump MODEL_FORMAT_VERSION and update PINNED_VERSION and PINNED_FUNCTIONS together.').toBe(PINNED_FUNCTIONS);
    expect(MODEL_FORMAT_VERSION).toBe(PINNED_VERSION);
  });

  test('a file says which version it needs', () => {
    expect(fileFormatVersion({ [FORMAT_FIELD]: 3 })).toBe(3);
    expect(fileFormatVersion({})).toBeNull();
    expect(fileFormatVersion({ [FORMAT_FIELD]: 'x' })).toBeNull();
    expect(isNewerFormat({ [FORMAT_FIELD]: MODEL_FORMAT_VERSION + 1 })).toBe(true);
    expect(isNewerFormat({ [FORMAT_FIELD]: MODEL_FORMAT_VERSION })).toBe(false);
    expect(isNewerFormat({})).toBe(false);
  });
});
