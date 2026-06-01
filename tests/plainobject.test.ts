import { describe, it, expect } from 'vitest'
import { OclEngine } from '../src/index'
import { int, op, prop, varRef, variable, collection } from './ast'

const engine = new OclEngine()

describe('schema-less property access on plain JS objects', () => {
  it('reads a property from a plain self object', () => {
    // self.age
    const e = prop(varRef(variable('self')), 'age')
    expect(engine.evaluate(e, { self: { age: 42 } }).value).toBe(42)
  })

  it('reads a nested property', () => {
    // self.company.name
    const e = prop(prop(varRef(variable('self')), 'company'), 'name')
    expect(engine.evaluate(e, { self: { company: { name: 'Acme' } } }).value).toBe('Acme')
  })

  it('compares a plain-object property', () => {
    // self.age >= 18
    const e = op('>=', prop(varRef(variable('self')), 'age'), int(18))
    expect(engine.evaluate(e, { self: { age: 21 } }).value).toBe(true)
    expect(engine.evaluate(e, { self: { age: 16 } }).value).toBe(false)
  })

  it('applies collection operations to an array-valued property', () => {
    // self.items->size()
    const e = op('size', prop(varRef(variable('self')), 'items'))
    expect(engine.evaluate(e, { self: { items: [1, 2, 3] } }).value).toBe(3)
  })

  it('bare name resolves to a plain-object property via implicit self', () => {
    // `age` (no explicit self) -> self.age
    const e = varRef(variable('age'))
    expect(engine.evaluate(e, { self: { age: 7 } }).value).toBe(7)
  })

  it('missing property yields null', () => {
    const e = prop(varRef(variable('self')), 'missing')
    expect(engine.evaluate(e, { self: { age: 1 } }).value).toBeNull()
  })

  it('explicit variable binding still wins over implicit self', () => {
    const v = variable('x')
    const e = varRef(v)
    const vars = new Map<string, unknown>([['x', 99]])
    expect(engine.evaluate(e, { self: { x: 1 }, variables: vars }).value).toBe(99)
  })

  it('implicit collect: property over an array of plain objects', () => {
    // self.people.name  -> ['Ann','Bob']
    const e = prop(prop(varRef(variable('self')), 'people'), 'name')
    const ctx = { self: { people: [{ name: 'Ann' }, { name: 'Bob' }] } }
    expect(engine.evaluate(e, ctx).value).toEqual(['Ann', 'Bob'])
  })
})
