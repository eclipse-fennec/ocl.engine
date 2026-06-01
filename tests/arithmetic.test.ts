import { describe, it, expect } from 'vitest'
import { OclEngine, OclInvalid } from '../src/index'
import { int, real, op } from './ast'

const engine = new OclEngine()
const ev = (e: any) => engine.evaluate(e, { self: null }).value

describe('integer arithmetic', () => {
  it('addition', () => expect(ev(op('+', int(2), int(3)))).toBe(5))
  it('subtraction', () => expect(ev(op('-', int(10), int(4)))).toBe(6))
  it('unary minus', () => expect(ev(op('-', int(8)))).toBe(-8))
  it('multiplication', () => expect(ev(op('*', int(6), int(7)))).toBe(42))
  it('division returns Real', () => expect(ev(op('/', int(7), int(2)))).toBe(3.5))
  it('division by zero is invalid', () => expect(ev(op('/', int(1), int(0)))).toBe(OclInvalid))
  it('integer div truncates', () => expect(ev(op('div', int(7), int(2)))).toBe(3))
  it('mod', () => expect(ev(op('mod', int(7), int(3)))).toBe(1))
  it('div by zero is invalid', () => expect(ev(op('div', int(1), int(0)))).toBe(OclInvalid))
  it('abs', () => expect(ev(op('abs', int(-5)))).toBe(5))
  it('max', () => expect(ev(op('max', int(3), int(9)))).toBe(9))
  it('min', () => expect(ev(op('min', int(3), int(9)))).toBe(3))
})

describe('comparisons', () => {
  it('less than', () => expect(ev(op('<', int(2), int(3)))).toBe(true))
  it('less or equal', () => expect(ev(op('<=', int(3), int(3)))).toBe(true))
  it('greater than', () => expect(ev(op('>', int(2), int(3)))).toBe(false))
  it('greater or equal', () => expect(ev(op('>=', int(4), int(3)))).toBe(true))
  it('equality', () => expect(ev(op('=', int(5), int(5)))).toBe(true))
  it('inequality', () => expect(ev(op('<>', int(5), int(6)))).toBe(true))
})

describe('real arithmetic', () => {
  it('floor', () => expect(ev(op('floor', real(3.7)))).toBe(3))
  it('ceiling', () => expect(ev(op('ceiling', real(3.2)))).toBe(4))
  it('round', () => expect(ev(op('round', real(3.5)))).toBe(4))
  it('real addition', () => expect(ev(op('+', real(1.5), real(2.25)))).toBe(3.75))
})
