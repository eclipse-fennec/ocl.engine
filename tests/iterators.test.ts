import { describe, it, expect } from 'vitest'
import { OclEngine } from '../src/index'
import { int, op, collection, range, iterator, iterate, varRef } from './ast'

const engine = new OclEngine()
const ev = (e: any) => engine.evaluate(e, { self: null }).value

const nums = () => collection('Sequence', int(1), int(2), int(3), int(4))

describe('iterator expressions', () => {
  it('select keeps matching elements', () => {
    // nums->select(x | x > 2)
    const e = iterator('select', nums(), 'x', (x) => op('>', varRef(x), int(2)))
    expect(ev(e)).toEqual([3, 4])
  })
  it('reject drops matching elements', () => {
    const e = iterator('reject', nums(), 'x', (x) => op('>', varRef(x), int(2)))
    expect(ev(e)).toEqual([1, 2])
  })
  it('collect maps elements', () => {
    // nums->collect(x | x * 10)
    const e = iterator('collect', nums(), 'x', (x) => op('*', varRef(x), int(10)))
    expect(ev(e)).toEqual([10, 20, 30, 40])
  })
  it('forAll all satisfy', () => {
    const e = iterator('forAll', nums(), 'x', (x) => op('>', varRef(x), int(0)))
    expect(ev(e)).toBe(true)
  })
  it('forAll not all satisfy', () => {
    const e = iterator('forAll', nums(), 'x', (x) => op('>', varRef(x), int(2)))
    expect(ev(e)).toBe(false)
  })
  it('exists at least one', () => {
    const e = iterator('exists', nums(), 'x', (x) => op('=', varRef(x), int(3)))
    expect(ev(e)).toBe(true)
  })
  it('any returns first match', () => {
    const e = iterator('any', nums(), 'x', (x) => op('>', varRef(x), int(2)))
    expect(ev(e)).toBe(3)
  })
  it('isUnique true', () => {
    const e = iterator('isUnique', nums(), 'x', (x) => varRef(x))
    expect(ev(e)).toBe(true)
  })
  it('isUnique false', () => {
    const dup = collection('Sequence', int(1), int(1), int(2))
    const e = iterator('isUnique', dup, 'x', (x) => varRef(x))
    expect(ev(e)).toBe(false)
  })
  it('sortedBy orders ascending', () => {
    const unsorted = collection('Sequence', int(3), int(1), int(2))
    const e = iterator('sortedBy', unsorted, 'x', (x) => varRef(x))
    expect(ev(e)).toEqual([1, 2, 3])
  })
})

describe('iterate expression', () => {
  it('sums elements via accumulator', () => {
    // nums->iterate(x; acc = 0 | acc + x)
    const e = iterate(nums(), 'x', 'acc', int(0), (x, acc) => op('+', varRef(acc), varRef(x)))
    expect(ev(e)).toBe(10)
  })
  it('counts via accumulator over a range', () => {
    // (1..5)->iterate(x; acc = 0 | acc + 1)
    const e = iterate(range('Sequence', int(1), int(5)), 'x', 'acc', int(0), (_x, acc) => op('+', varRef(acc), int(1)))
    expect(ev(e)).toBe(5)
  })
})
