import { describe, test, expect } from 'vitest';
import { createDelay } from '../../src/engine/delays.js';

const DT = 0.1;

function runDelay(delayState, inputFn, steps) {
  const outputs = [];
  for (let i = 0; i < steps; i++) {
    const t = i * DT;
    delayState.setInput(inputFn(t));
    outputs.push(delayState.output());
    delayState.step(DT);
  }
  return outputs;
}

describe('DELAY1', () => {
  test('step response: output(t=5) ≈ 10*(1-e^(-1)) within 1%', () => {
    // Step from 0 to input=10, T=5, run 50 steps (t=0..5 at DT=0.1)
    const d = createDelay('DELAY1', 0, 5);
    const outputs = runDelay(d, () => 10, 51);
    const actual = outputs[50];
    const expected = 10 * (1 - Math.exp(-5 / 5));
    expect(Math.abs(actual - expected) / expected).toBeLessThan(0.01);
  });

  test('initial output equals initial input', () => {
    const d = createDelay('DELAY1', 7, 5);
    expect(d.output()).toBeCloseTo(7);
  });
});

describe('DELAY3', () => {
  test('DELAY3 peak time is strictly later than DELAY1 peak time', () => {
    // Step input from 0→10 at t=0, T=5, run 100 steps
    const d1 = createDelay('DELAY1', 0, 5);
    const d3 = createDelay('DELAY3', 0, 5);

    const out1 = [];
    const out3 = [];
    for (let i = 0; i < 100; i++) {
      d1.setInput(10); d3.setInput(10);
      out1.push(d1.output()); out3.push(d3.output());
      d1.step(DT); d3.step(DT);
    }

    // Rate of change = diff
    const rate1 = out1.map((v, i) => i === 0 ? 0 : out1[i] - out1[i-1]);
    const rate3 = out3.map((v, i) => i === 0 ? 0 : out3[i] - out3[i-1]);
    const peak1 = rate1.indexOf(Math.max(...rate1));
    const peak3 = rate3.indexOf(Math.max(...rate3));
    expect(peak3).toBeGreaterThan(peak1);
  });

  test('DELAY3 and DELAY1 both approach 10 asymptotically', () => {
    const d1 = createDelay('DELAY1', 0, 5);
    const d3 = createDelay('DELAY3', 0, 5);
    for (let i = 0; i < 500; i++) {
      d1.setInput(10); d3.setInput(10);
      d1.step(DT); d3.step(DT);
    }
    expect(d1.output()).toBeCloseTo(10, 0);
    expect(d3.output()).toBeCloseTo(10, 0);
  });
});

describe('SMOOTH', () => {
  test('SMOOTH is identical to DELAY1 for same inputs', () => {
    const d1 = createDelay('DELAY1', 5, 3);
    const sm = createDelay('SMOOTH', 5, 3);
    for (let i = 0; i < 30; i++) {
      d1.setInput(10); sm.setInput(10);
      expect(d1.output()).toBeCloseTo(sm.output(), 10);
      d1.step(DT); sm.step(DT);
    }
  });
});

describe('SMOOTH3', () => {
  test('SMOOTH3 is identical to DELAY3 for same inputs — same three-stage cascade under a different name', () => {
    const d3 = createDelay('DELAY3', 5, 3);
    const sm3 = createDelay('SMOOTH3', 5, 3);
    for (let i = 0; i < 30; i++) {
      d3.setInput(10); sm3.setInput(10);
      expect(d3.output()).toBeCloseTo(sm3.output(), 10);
      d3.step(DT); sm3.step(DT);
    }
  });
});

describe('DELAY_FIXED', () => {
  test('output is the value that entered T time units ago', () => {
    // T=2, DT=0.5 → bufLen=4
    const d = createDelay('DELAY_FIXED', 10, 2, 0.5);
    // Initial: output = 10
    expect(d.output()).toBeCloseTo(10);

    // Run 4 steps — should output initial (10)
    for (let i = 0; i < 4; i++) { d.setInput(10); d.step(0.5); }
    expect(d.output()).toBeCloseTo(10);

    // Change input to 20 — output should change after 4 more steps
    for (let i = 0; i < 4; i++) { d.setInput(20); d.step(0.5); }
    expect(d.output()).toBeCloseTo(20);
  });
});
