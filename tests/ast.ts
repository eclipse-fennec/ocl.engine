/**
 * Test helpers: tiny builders for @emfts/ocl.model AST nodes plus a duck-typed
 * mock EObject. The engine dispatches via OclSwitch (eClass), so AST nodes must
 * be real factory instances; property access only needs the small EObject
 * surface the evaluator actually touches (eClass().getEStructuralFeature,
 * getFeatureID, eGet, and feature.getName()).
 */
import { OclFactory, CollectionKind, ConstraintKind } from '@emfts/ocl.model'
import type {
  OclExpression, Variable, IntegerLiteralExp, RealLiteralExp, StringLiteralExp,
  BooleanLiteralExp, OperationCallExp, PropertyCallExp, IfExp, LetExp,
  VariableExp, CollectionLiteralExp, IteratorExp, IterateExp, TupleLiteralExp,
  Constraint,
} from '@emfts/ocl.model'

const f = OclFactory.eINSTANCE

export function int(n: number): IntegerLiteralExp {
  const e = f.createIntegerLiteralExp(); e.integerSymbol = n; return e
}
export function real(n: number): RealLiteralExp {
  const e = f.createRealLiteralExp(); e.realSymbol = n; return e
}
export function str(s: string): StringLiteralExp {
  const e = f.createStringLiteralExp(); e.stringSymbol = s; return e
}
export function bool(b: boolean): BooleanLiteralExp {
  const e = f.createBooleanLiteralExp(); e.booleanSymbol = b; return e
}
export function nullLit(): OclExpression {
  return f.createNullLiteralExp() as unknown as OclExpression
}
export function invalidLit(): OclExpression {
  return f.createInvalidLiteralExp() as unknown as OclExpression
}

/** Operation call: `source.name(...args)` or stdlib op like `+`, `and`, `size`. */
export function op(name: string, source?: OclExpression, ...args: OclExpression[]): OperationCallExp {
  const e = f.createOperationCallExp()
  e.name = name
  if (source !== undefined) e.ownedSource = source
  for (const a of args) e.ownedArguments.push(a)
  return e
}

export function variable(name: string): Variable {
  const v = f.createVariable(); v.name = name; return v
}
export function varRef(v: Variable): VariableExp {
  const e = f.createVariableExp(); e.referredVariable = v; return e
}

export function ifExp(cond: OclExpression, then: OclExpression, els: OclExpression): IfExp {
  const e = f.createIfExp(); e.ownedCondition = cond; e.ownedThen = then; e.ownedElse = els; return e
}

/** `let v = init in body` */
export function letExp(name: string, init: OclExpression, body: (v: Variable) => OclExpression): LetExp {
  const e = f.createLetExp()
  const v = variable(name); v.ownedInit = init
  e.ownedVariable = v
  e.ownedIn = body(v)
  return e
}

/** Property access `source.featureName` against a (mock) EObject. */
export function prop(source: OclExpression, featureName: string): PropertyCallExp {
  const e = f.createPropertyCallExp()
  e.ownedSource = source
  const feature = { getName: () => featureName } as any
  e.referredProperty = feature
  return e
}

export function collection(kind: keyof typeof CollectionKind, ...items: OclExpression[]): CollectionLiteralExp {
  const e = f.createCollectionLiteralExp()
  e.kind = CollectionKind[kind]
  for (const it of items) {
    const part = f.createCollectionItem(); part.ownedItem = it; e.ownedParts.push(part)
  }
  return e
}

/** Integer range collection `Sequence{first..last}`. */
export function range(kind: keyof typeof CollectionKind, first: OclExpression, last: OclExpression): CollectionLiteralExp {
  const e = f.createCollectionLiteralExp()
  e.kind = CollectionKind[kind]
  const part = f.createCollectionRange(); part.ownedFirst = first; part.ownedLast = last
  e.ownedParts.push(part)
  return e
}

/** Iterator `source->name(iter | body(iter))`. */
export function iterator(name: string, source: OclExpression, iterName: string, body: (v: Variable) => OclExpression): IteratorExp {
  const e = f.createIteratorExp()
  e.name = name
  e.ownedSource = source
  const v = variable(iterName)
  e.ownedIterators.push(v)
  e.ownedBody = body(v)
  return e
}

/** `source->iterate(iter; acc = accInit | body(iter, acc))`. */
export function iterate(
  source: OclExpression, iterName: string, accName: string, accInit: OclExpression,
  body: (iter: Variable, acc: Variable) => OclExpression,
): IterateExp {
  const e = f.createIterateExp()
  e.ownedSource = source
  const iter = variable(iterName); e.ownedIterators.push(iter)
  const acc = variable(accName); acc.ownedInit = accInit; e.ownedResult = acc
  e.ownedBody = body(iter, acc)
  return e
}

export function tuple(parts: Record<string, OclExpression>): TupleLiteralExp {
  const e = f.createTupleLiteralExp()
  for (const [name, init] of Object.entries(parts)) {
    const p = f.createTupleLiteralPart(); p.name = name; p.ownedInit = init; e.ownedParts.push(p)
  }
  return e
}

/** Build a Constraint as produced by ocl.langium's OclAstConverter. */
export function constraint(specification: OclExpression, kind: keyof typeof ConstraintKind = 'inv', name = 'c'): Constraint {
  const c = f.createConstraint()
  c.name = name
  c.kind = ConstraintKind[kind]
  c.specification = specification
  return c
}

/** Minimal duck-typed EObject for property-access / constraint tests. */
export function mockEObject(values: Record<string, unknown>): any {
  const eClass = {
    getEStructuralFeature: (n: string) =>
      n in values ? ({ getName: () => n }) : undefined,
    getFeatureID: () => 0,
  }
  return {
    eClass: () => eClass,
    eGet: (sf: { getName: () => string }) => values[sf.getName()],
  }
}

export { f as factory, CollectionKind, ConstraintKind }
