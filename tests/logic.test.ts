import { describe, it, expect } from 'vitest'
import { OclEngine, OclInvalid } from '../src/index'
import { bool, op, invalidLit } from './ast'

const engine = new OclEngine()
const ev = (e: any) => engine.evaluate(e, { self: null }).value

describe('boolean logic (two-valued)', () => {
  it('and true/true', () => expect(ev(op('and', bool(true), bool(true)))).toBe(true))
  it('and true/false', () => expect(ev(op('and', bool(true), bool(false)))).toBe(false))
  it('or false/true', () => expect(ev(op('or', bool(false), bool(true)))).toBe(true))
  it('or false/false', () => expect(ev(op('or', bool(false), bool(false)))).toBe(false))
  it('not', () => expect(ev(op('not', bool(true)))).toBe(false))
  it('xor', () => expect(ev(op('xor', bool(true), bool(false)))).toBe(true))
  it('implies true=>false', () => expect(ev(op('implies', bool(true), bool(false)))).toBe(false))
  it('implies false=>anything', () => expect(ev(op('implies', bool(false), bool(false)))).toBe(true))
})

describe('three-valued logic with invalid', () => {
  // true or X = true regardless of X (short-circuit)
  it('true or invalid = true', () => expect(ev(op('or', bool(true), invalidLit()))).toBe(true))
  // false and X = false regardless of X
  it('false and invalid = false', () => expect(ev(op('and', bool(false), invalidLit()))).toBe(false))
  // true and invalid cannot be decided => invalid
  it('true and invalid = invalid', () => expect(ev(op('and', bool(true), invalidLit()))).toBe(OclInvalid))
  // false or invalid cannot be decided => invalid
  it('false or invalid = invalid', () => expect(ev(op('or', bool(false), invalidLit()))).toBe(OclInvalid))
  // false implies X = true
  it('false implies invalid = true', () => expect(ev(op('implies', bool(false), invalidLit()))).toBe(true))
})
