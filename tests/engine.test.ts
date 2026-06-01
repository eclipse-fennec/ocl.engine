import { describe, it, expect } from 'vitest'
import { OclEngine, OclInvalid } from '../src/index'
import { int, str, bool, op, prop, varRef, variable, constraint, mockEObject } from './ast'

describe('OclEngine.evaluate', () => {
  const engine = new OclEngine()
  it('returns value and an (empty) diagnostics array on success', () => {
    const result = engine.evaluate(op('+', int(1), int(2)), { self: null })
    expect(result.value).toBe(3)
    expect(result.diagnostics).toEqual([])
  })
  it('reports a diagnostic for an unknown operation', () => {
    const result = engine.evaluate(op('bogusOp', int(1)), { self: null })
    expect(result.value).toBe(OclInvalid)
    expect(result.diagnostics.length).toBeGreaterThan(0)
    expect(result.diagnostics[0].severity).toBe('error')
  })
})

describe('property access against an EObject', () => {
  const engine = new OclEngine()
  it('reads a feature via self', () => {
    // self.age
    const selfVar = variable('self')
    const e = prop(varRef(selfVar), 'age')
    const person = mockEObject({ age: 42 })
    expect(engine.evaluate(e, { self: person }).value).toBe(42)
  })
  it('compares a feature value', () => {
    // self.age >= 18
    const selfVar = variable('self')
    const e = op('>=', prop(varRef(selfVar), 'age'), int(18))
    expect(engine.evaluate(e, { self: mockEObject({ age: 21 }) }).value).toBe(true)
    expect(engine.evaluate(e, { self: mockEObject({ age: 16 }) }).value).toBe(false)
  })
})

describe('OclEngine.evaluateConstraint', () => {
  const engine = new OclEngine()

  it('valid invariant -> valid: true', () => {
    const c = constraint(op('>=', int(5), int(0)), 'inv', 'nonNegative')
    const r = engine.evaluateConstraint(c, { self: null })
    expect(r.valid).toBe(true)
    expect(r.value).toBe(true)
  })

  it('violated invariant -> valid: false', () => {
    const c = constraint(op('<', int(5), int(0)), 'inv', 'negative')
    expect(engine.evaluateConstraint(c, { self: null }).valid).toBe(false)
  })

  it('non-boolean result is not valid', () => {
    const c = constraint(int(42), 'inv')
    const r = engine.evaluateConstraint(c, { self: null })
    expect(r.valid).toBe(false)
    expect(r.value).toBe(42)
  })

  it('constraint without specification yields an error diagnostic', () => {
    const c = constraint(op('=', int(1), int(1)))
    ;(c as any).specification = undefined
    const r = engine.evaluateConstraint(c, { self: null })
    expect(r.valid).toBe(false)
    expect(r.diagnostics[0].severity).toBe('error')
  })

  // CoCL "derive"/"def" constraints carry a value expression, not a boolean.
  // The engine evaluates .specification regardless of kind; the value is exposed.
  it('derive-kind constraint exposes the computed value', () => {
    const c = constraint(op('+', int(3), int(4)), 'derive', 'total')
    const r = engine.evaluateConstraint(c, { self: null })
    expect(r.value).toBe(7)
  })
})

describe('OclEngine.validateAll', () => {
  const engine = new OclEngine()
  it('evaluates every constraint against one object', () => {
    const person = mockEObject({ age: 30 })
    const selfVar = variable('self')
    const c1 = constraint(op('>=', prop(varRef(selfVar), 'age'), int(0)), 'inv', 'ageNonNeg')
    const c2 = constraint(op('<', prop(varRef(selfVar), 'age'), int(18)), 'inv', 'isMinor')
    const results = engine.validateAll([c1, c2], person)
    expect(results).toHaveLength(2)
    expect(results[0].valid).toBe(true)
    expect(results[1].valid).toBe(false)
    expect(results[0].constraint).toBe(c1)
  })
})
