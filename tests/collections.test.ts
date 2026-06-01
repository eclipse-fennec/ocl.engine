import { describe, it, expect } from 'vitest'
import { OclEngine } from '../src/index'
import { int, op, collection, range } from './ast'

const engine = new OclEngine()
const ev = (e: any) => engine.evaluate(e, { self: null }).value

describe('collection literals', () => {
  it('Sequence keeps order and duplicates', () => {
    expect(ev(collection('Sequence', int(1), int(2), int(2), int(3)))).toEqual([1, 2, 2, 3])
  })
  it('Set removes duplicates', () => {
    expect(ev(collection('Set', int(1), int(2), int(2), int(3)))).toEqual([1, 2, 3])
  })
  it('OrderedSet removes duplicates but keeps order', () => {
    expect(ev(collection('OrderedSet', int(3), int(1), int(3), int(2)))).toEqual([3, 1, 2])
  })
  it('integer range expands inclusively', () => {
    expect(ev(range('Sequence', int(1), int(5)))).toEqual([1, 2, 3, 4, 5])
  })
})

describe('collection operations', () => {
  const seq = () => collection('Sequence', int(1), int(2), int(3), int(4))

  it('size', () => expect(ev(op('size', seq()))).toBe(4))
  it('isEmpty false', () => expect(ev(op('isEmpty', seq()))).toBe(false))
  it('isEmpty true', () => expect(ev(op('isEmpty', collection('Sequence')))).toBe(true))
  it('notEmpty', () => expect(ev(op('notEmpty', seq()))).toBe(true))
  it('includes', () => expect(ev(op('includes', seq(), int(3)))).toBe(true))
  it('excludes', () => expect(ev(op('excludes', seq(), int(9)))).toBe(true))
  it('count', () => expect(ev(op('count', collection('Sequence', int(1), int(1), int(2)), int(1)))).toBe(2))
  it('including appends', () => expect(ev(op('including', seq(), int(5)))).toEqual([1, 2, 3, 4, 5]))
  it('excluding removes', () => expect(ev(op('excluding', seq(), int(2)))).toEqual([1, 3, 4]))
  it('sum', () => expect(ev(op('sum', seq()))).toBe(10))
  it('max', () => expect(ev(op('max', seq()))).toBe(4))
  it('min', () => expect(ev(op('min', seq()))).toBe(1))
  it('union concatenates', () => {
    expect(ev(op('union', collection('Sequence', int(1)), collection('Sequence', int(2))))).toEqual([1, 2])
  })
  it('asSet dedups', () => {
    expect(ev(op('asSet', collection('Sequence', int(1), int(1), int(2))))).toEqual([1, 2])
  })
})
