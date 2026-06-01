import { describe, it, expect } from 'vitest'
import { OclEngine } from '../src/index'
import { str, int, op } from './ast'

const engine = new OclEngine()
const ev = (e: any) => engine.evaluate(e, { self: null }).value

describe('string operations', () => {
  it('size', () => expect(ev(op('size', str('hello')))).toBe(5))
  it('concat', () => expect(ev(op('concat', str('foo'), str('bar')))).toBe('foobar'))
  it('+ as string concat', () => expect(ev(op('+', str('a'), str('b')))).toBe('ab'))
  it('substring (1-based, inclusive)', () => expect(ev(op('substring', str('hello'), int(1), int(3)))).toBe('hel'))
  it('toUpper', () => expect(ev(op('toUpper', str('abc')))).toBe('ABC'))
  it('toLower', () => expect(ev(op('toLower', str('ABC')))).toBe('abc'))
  it('trim', () => expect(ev(op('trim', str('  x  ')))).toBe('x'))
  it('toInteger', () => expect(ev(op('toInteger', str('123')))).toBe(123))
  it('characters', () => expect(ev(op('characters', str('ab')))).toEqual(['a', 'b']))
  it('equality', () => expect(ev(op('=', str('x'), str('x')))).toBe(true))
})
