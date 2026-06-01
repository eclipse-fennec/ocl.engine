import { describe, it, expect } from 'vitest'
import { OclEngine, OclInvalid } from '../src/index'
import { int, real, str, bool, nullLit, invalidLit, tuple } from './ast'

const engine = new OclEngine()
const ev = (e: any) => engine.evaluate(e, { self: null }).value

describe('literal expressions', () => {
  it('integer literal', () => expect(ev(int(42))).toBe(42))
  it('negative integer literal', () => expect(ev(int(-7))).toBe(-7))
  it('real literal', () => expect(ev(real(3.5))).toBe(3.5))
  it('string literal', () => expect(ev(str('hello'))).toBe('hello'))
  it('boolean true', () => expect(ev(bool(true))).toBe(true))
  it('boolean false', () => expect(ev(bool(false))).toBe(false))
  it('null literal evaluates to null', () => expect(ev(nullLit())).toBeNull())
  it('invalid literal evaluates to OclInvalid', () => expect(ev(invalidLit())).toBe(OclInvalid))

  it('tuple literal becomes a Map of parts', () => {
    const result = ev(tuple({ x: int(1), y: str('a') })) as Map<string, unknown>
    expect(result).toBeInstanceOf(Map)
    expect(result.get('x')).toBe(1)
    expect(result.get('y')).toBe('a')
  })
})
