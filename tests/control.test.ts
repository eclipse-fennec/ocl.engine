import { describe, it, expect } from 'vitest'
import { OclEngine, OclInvalid } from '../src/index'
import { int, str, bool, op, ifExp, letExp, varRef } from './ast'

const engine = new OclEngine()
const ev = (e: any) => engine.evaluate(e, { self: null }).value

describe('if expression', () => {
  it('takes then-branch when condition is true', () => {
    expect(ev(ifExp(bool(true), str('yes'), str('no')))).toBe('yes')
  })
  it('takes else-branch when condition is false', () => {
    expect(ev(ifExp(bool(false), str('yes'), str('no')))).toBe('no')
  })
  it('evaluates condition expression', () => {
    expect(ev(ifExp(op('<', int(1), int(2)), int(10), int(20)))).toBe(10)
  })
  it('invalid condition yields invalid', () => {
    expect(ev(ifExp(op('/', int(1), int(0)), int(1), int(2)))).toBe(OclInvalid)
  })
})

describe('let expression', () => {
  it('binds a variable usable in the body', () => {
    // let x = 5 in x + 1
    const e = letExp('x', int(5), (x) => op('+', varRef(x), int(1)))
    expect(ev(e)).toBe(6)
  })
  it('nested let binds both variables', () => {
    // let a = 2 in (let b = 3 in a * b)
    const e = letExp('a', int(2), (a) =>
      letExp('b', int(3), (b) => op('*', varRef(a), varRef(b))))
    expect(ev(e)).toBe(6)
  })
})
