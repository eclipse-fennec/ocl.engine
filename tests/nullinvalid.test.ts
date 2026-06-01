import { describe, it, expect } from 'vitest'
import { OclEngine, OclInvalid } from '../src/index'
import { int, op, nullLit, invalidLit } from './ast'

const engine = new OclEngine()
const ev = (e: any) => engine.evaluate(e, { self: null }).value

describe('null / invalid handling', () => {
  it('oclIsUndefined on null is true', () => {
    expect(ev(op('oclIsUndefined', nullLit()))).toBe(true)
  })
  it('oclIsUndefined on a value is false', () => {
    expect(ev(op('oclIsUndefined', int(5)))).toBe(false)
  })
  it('oclIsUndefined on invalid is true', () => {
    expect(ev(op('oclIsUndefined', invalidLit()))).toBe(true)
  })
  it('oclIsInvalid on invalid is true', () => {
    expect(ev(op('oclIsInvalid', invalidLit()))).toBe(true)
  })
  it('oclIsInvalid on a value is false', () => {
    expect(ev(op('oclIsInvalid', int(5)))).toBe(false)
  })
  it('invalid argument propagates through arithmetic', () => {
    // 1 + invalid => invalid
    expect(ev(op('+', int(1), invalidLit()))).toBe(OclInvalid)
  })
  it('= between null and null is true', () => {
    expect(ev(op('=', nullLit(), nullLit()))).toBe(true)
  })
})
