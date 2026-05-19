import { describe, test, expect } from 'vitest'
import { parseEquation, evaluateEquation } from '../../src/engine/equations.js'

function evalExpr(expr, variableNames, scope, rng) {
  const result = parseEquation(expr, variableNames || new Set())
  if (!result.ok) throw new Error(result.error)
  return evaluateEquation(result.ast, scope || {}, rng || null)
}

describe('parseEquation', () => {
  test('parses simple addition', () => {
    const r = parseEquation('2 + 3', new Set())
    expect(r.ok).toBe(true)
    expect(evaluateEquation(r.ast, {})).toBe(5)
  })

  test('parses multiplication with variables', () => {
    const r = parseEquation('a * b', new Set(['a', 'b']))
    expect(r.ok).toBe(true)
  })

  test('TIME is always valid without being in variableNames', () => {
    const r = parseEquation('TIME * 0.1', new Set())
    expect(r.ok).toBe(true)
  })

  test('parses MAX function', () => {
    const r = parseEquation('MAX(a, b)', new Set(['a', 'b']))
    expect(r.ok).toBe(true)
  })

  test('parses IF_THEN_ELSE', () => {
    const r = parseEquation('IF_THEN_ELSE(1, 10, 20)', new Set())
    expect(r.ok).toBe(true)
  })

  test('unknown variable returns error', () => {
    const r = parseEquation('UNKNOWN_VAR', new Set())
    expect(r.ok).toBe(false)
    expect(r.error).toContain('UNKNOWN_VAR')
  })

  test('unknown function returns error', () => {
    const r = parseEquation('UNKNOWN_FN(1)', new Set())
    expect(r.ok).toBe(false)
    expect(r.error).toContain('UNKNOWN_FN')
  })

  test('missing operator returns error', () => {
    const r = parseEquation('2 + * 3', new Set())
    expect(r.ok).toBe(false)
  })

  test('empty string returns error', () => {
    const r = parseEquation('', new Set())
    expect(r.ok).toBe(false)
  })

  test('unclosed parenthesis returns error', () => {
    const r = parseEquation('(2 + 3', new Set())
    expect(r.ok).toBe(false)
  })

  test('parses NORMAL call', () => {
    const r = parseEquation('NORMAL(0, 1)', new Set())
    expect(r.ok).toBe(true)
  })

  test('DELAY1 parses as valid function call', () => {
    const r = parseEquation('DELAY1(x, 5)', new Set(['x']))
    expect(r.ok).toBe(true)
    expect(r.ast.type).toBe('function')
    expect(r.ast.name).toBe('DELAY1')
  })

  test('DELAY1 evaluates to delayRef sentinel', () => {
    const result = evalExpr('DELAY1(x, 5)', new Set(['x']), { x: 10 })
    expect(result.__delayRef).toBe(true)
    expect(result.fnName).toBe('DELAY1')
  })
})

describe('evaluateEquation', () => {
  test('addition: 2+3=5', () => {
    expect(evalExpr('2 + 3')).toBe(5)
  })

  test('division: 10/4=2.5', () => {
    expect(evalExpr('10 / 4')).toBe(2.5)
  })

  test('exponentiation: 2^3=8', () => {
    expect(evalExpr('2 ^ 3')).toBe(8)
  })

  test('unary minus: -5', () => {
    expect(evalExpr('-5')).toBe(-5)
  })

  test('variable lookup: a*b with {a:3, b:4} = 12', () => {
    expect(evalExpr('a * b', new Set(['a', 'b']), { a: 3, b: 4 })).toBe(12)
  })

  test('MAX(3,7) = 7', () => {
    expect(evalExpr('MAX(3, 7)')).toBe(7)
  })

  test('MIN(3,7) = 3', () => {
    expect(evalExpr('MIN(3, 7)')).toBe(3)
  })

  test('ABS(-4) = 4', () => {
    expect(evalExpr('ABS(-4)')).toBe(4)
  })

  test('IF_THEN_ELSE(1, 10, 20) = 10', () => {
    expect(evalExpr('IF_THEN_ELSE(1, 10, 20)')).toBe(10)
  })

  test('IF_THEN_ELSE(0, 10, 20) = 20', () => {
    expect(evalExpr('IF_THEN_ELSE(0, 10, 20)')).toBe(20)
  })

  test('STEP(5, 3) with TIME=4 returns 5', () => {
    expect(evalExpr('STEP(5, 3)', new Set(), { TIME: 4 })).toBe(5)
  })

  test('STEP(5, 3) with TIME=2 returns 0', () => {
    expect(evalExpr('STEP(5, 3)', new Set(), { TIME: 2 })).toBe(0)
  })

  test('RAMP(2, 5) with TIME=8 returns 6', () => {
    expect(evalExpr('RAMP(2, 5)', new Set(), { TIME: 8 })).toBe(6)
  })

  test('RAMP(2, 5) with TIME=3 returns 0', () => {
    expect(evalExpr('RAMP(2, 5)', new Set(), { TIME: 3 })).toBe(0)
  })

  test('PULSE(10, 5, 2) with TIME=6 returns 10', () => {
    expect(evalExpr('PULSE(10, 5, 2)', new Set(), { TIME: 6 })).toBe(10)
  })

  test('PULSE(10, 5, 2) with TIME=7.1 returns 0', () => {
    expect(evalExpr('PULSE(10, 5, 2)', new Set(), { TIME: 7.1 })).toBe(0)
  })

  test('division by zero throws', () => {
    expect(() => evalExpr('1 / 0')).toThrow('Division by zero')
  })
})
