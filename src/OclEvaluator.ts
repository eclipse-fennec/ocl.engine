import type { EObject, EStructuralFeature, EClass } from '@emfts/core'
import { OclSwitch } from '@emfts/ocl.model/OclSwitch'
import type {
  IntegerLiteralExp, RealLiteralExp, StringLiteralExp, BooleanLiteralExp,
  NullLiteralExp, InvalidLiteralExp, UnlimitedNaturalLiteralExp, EnumLiteralExp,
  TypeExp, VariableExp, IfExp, LetExp,
  PropertyCallExp, OperationCallExp, IteratorExp, IterateExp,
  CollectionLiteralExp, CollectionItem, CollectionRange,
  TupleLiteralExp, MapLiteralExp, MessageExp,
  OclExpression, Variable, ClassifierType
} from '@emfts/ocl.model'
import { CollectionKind } from '@emfts/ocl.model'
import { OclInvalid } from './OclInvalid'
import { OclEvalEnvironment } from './OclEvalEnvironment'
import * as OclStdlib from './OclStdlib'
import type { OclContext } from './OclEngine'

/**
 * Internal sentinel for OCL null (OclVoid).
 * The OclSwitch treats undefined return as "not handled".
 * We use this sentinel to distinguish OCL null from "case not handled".
 */
const OCL_NULL = Symbol('OCL_NULL')

export interface OclDiagnostic {
  severity: 'error' | 'warning'
  message: string
}

export interface OclResult {
  value: unknown
  diagnostics: OclDiagnostic[]
}

/**
 * Core OCL expression evaluator using OclSwitch for dispatch.
 * Port of Fennec OclEvaluator.java.
 */
export class OclEvaluator extends OclSwitch<unknown> {
  private env: OclEvalEnvironment
  private readonly diagnostics: OclDiagnostic[] = []
  private depth = 0
  private readonly maxDepth: number
  private readonly deadlineMs: number

  // 1-entry feature resolution cache
  private lastResolvedClass: EClass | null = null
  private lastResolvedInput: EStructuralFeature | null = null
  private lastResolvedOutput: EStructuralFeature | null = null

  constructor(env: OclEvalEnvironment, options?: { maxDepth?: number; timeoutMs?: number }) {
    super()
    this.env = env
    this.maxDepth = options?.maxDepth ?? 500
    this.deadlineMs = options?.timeoutMs ? Date.now() + options.timeoutMs : 0
  }

  evaluate(expression: OclExpression): OclResult {
    const result = this.eval(expression)
    return { value: result, diagnostics: this.diagnostics }
  }

  /**
   * Internal evaluation entry point. Unwraps OCL_NULL sentinel.
   */
  private eval(expression: OclExpression | undefined): unknown {
    if (!expression) return null

    if (++this.depth > this.maxDepth) {
      --this.depth
      return this.addError('Maximum evaluation depth exceeded: ' + this.maxDepth)
    }
    if (this.checkTimeout()) {
      --this.depth
      return this.addError('Evaluation timeout exceeded')
    }

    try {
      const result = this.doSwitch(expression as unknown as EObject)
      return result === OCL_NULL ? null : result
    } finally {
      --this.depth
    }
  }

  private static wrapNull(value: unknown): unknown {
    return value === null || value === undefined ? OCL_NULL : value
  }

  // --- Literal Expressions ---

  override caseIntegerLiteralExp(exp: IntegerLiteralExp): unknown {
    return exp.integerSymbol ?? 0
  }

  override caseRealLiteralExp(exp: RealLiteralExp): unknown {
    return exp.realSymbol ?? 0.0
  }

  override caseStringLiteralExp(exp: StringLiteralExp): unknown {
    return exp.stringSymbol ?? ''
  }

  override caseBooleanLiteralExp(exp: BooleanLiteralExp): unknown {
    return exp.booleanSymbol ?? false
  }

  override caseNullLiteralExp(_exp: NullLiteralExp): unknown {
    return OCL_NULL
  }

  override caseInvalidLiteralExp(_exp: InvalidLiteralExp): unknown {
    return OclInvalid
  }

  override caseUnlimitedNaturalLiteralExp(exp: UnlimitedNaturalLiteralExp): unknown {
    const value = exp.unlimitedNaturalSymbol ?? 0
    if (value === -1) return Infinity // * = unlimited
    return value
  }

  override caseEnumLiteralExp(exp: EnumLiteralExp): unknown {
    return exp.referredLiteral
  }

  override caseTypeExp(exp: TypeExp): unknown {
    return exp.referredType
  }

  // --- Structural Expressions ---

  override caseVariableExp(exp: VariableExp): unknown {
    const variable = exp.referredVariable
    if (!variable) return this.addError('Unresolved variable reference')
    const name = variable.name
    if (!name) return this.addError('Variable has no name')

    if (this.env.contains(name)) {
      return OclEvaluator.wrapNull(this.env.lookup(name))
    }

    // Implicit self — bare name resolves to self.featureName
    if (this.env.contains('self')) {
      const self = this.env.lookup('self')
      if (isEObject(self)) {
        const sf = self.eClass().getEStructuralFeature(name)
        if (sf) return OclEvaluator.wrapNull(self.eGet(sf))
      } else if (self !== null && typeof self === 'object' && name in (self as object)) {
        // Schema-less: bare name resolves to a plain-object property
        return OclEvaluator.wrapNull((self as Record<string, unknown>)[name])
      }
    }

    return this.addError('Unresolved variable: ' + name)
  }

  override caseIfExp(exp: IfExp): unknown {
    const condition = this.eval(exp.ownedCondition)
    if (condition === OclInvalid) return OclInvalid
    if (typeof condition !== 'boolean') {
      return this.addError('if-condition must be Boolean, got: ' + typeof condition)
    }
    return OclEvaluator.wrapNull(condition ? this.eval(exp.ownedThen) : this.eval(exp.ownedElse))
  }

  override caseLetExp(exp: LetExp): unknown {
    const variable = exp.ownedVariable
    if (!variable) return this.addError('LetExp has no variable')

    let value: unknown = null
    if (variable.ownedInit) {
      value = this.eval(variable.ownedInit)
    }

    const previousEnv = this.env
    try {
      this.env = this.env.nested(variable.name!, value)
      return OclEvaluator.wrapNull(this.eval(exp.ownedIn))
    } finally {
      this.env = previousEnv
    }
  }

  // --- Property Access ---

  override casePropertyCallExp(exp: PropertyCallExp): unknown {
    const sf = exp.referredProperty
    // Property name: from the resolved EStructuralFeature, or the syntactic name
    // carried by the parser/converter (schema-less evaluation against plain objects).
    const propName = sf?.getName() ?? (exp as { name?: string }).name
    if (!propName) return this.addError('Unresolved property')

    const source = this.eval(exp.ownedSource)

    // Safe navigation
    if (source === null && exp.isSafe) return OCL_NULL

    // Null/Invalid handling
    const nullCheck = this.checkNullInvalid(source, "property '" + propName + "'")
    if (nullCheck !== null) return nullCheck

    // Tuple part access (tuples are represented as Map)
    if (source instanceof Map) {
      const value = source.get(propName)
      return value === undefined ? OCL_NULL : value
    }

    // Implicit collect: source is array, apply property to each element
    if (Array.isArray(source)) {
      return source.map(elem => {
        const value = this.readProperty(elem, sf, propName)
        return value === OclInvalid ? OclInvalid : (value ?? null)
      })
    }

    const value = this.readProperty(source, sf, propName)
    if (value === OclInvalid) {
      return this.addError('Property access requires an EObject or object, got: ' + typeof source)
    }
    return value === null || value === undefined ? OCL_NULL : value
  }

  /**
   * Reads a property/feature value from a single source.
   * - EObject: by resolved EStructuralFeature, or by name (schema-less)
   * - plain object: by name (schema-less, like the Langium evaluator)
   * - primitive: OclInvalid (property access not applicable)
   * Returns `undefined` when the feature is absent on an EObject.
   */
  private readProperty(source: unknown, sf: EStructuralFeature | undefined, propName: string): unknown {
    if (isEObject(source)) {
      const eo = source as EObject
      const resolved = sf ? this.resolveFeature(eo, sf) : eo.eClass().getEStructuralFeature(propName)
      return resolved ? eo.eGet(resolved) : undefined
    }
    if (source !== null && typeof source === 'object') {
      return (source as Record<string, unknown>)[propName]
    }
    return OclInvalid
  }

  // --- Operation Call ---

  override caseOperationCallExp(exp: OperationCallExp): unknown {
    let source = this.eval(exp.ownedSource)
    const opName = exp.name

    // Implicit self
    if (source === null && !exp.ownedSource && this.env.contains('self')) {
      source = this.env.lookup('self')
    }

    // Safe navigation
    if (source === null && exp.isSafe) return OCL_NULL

    // allInstances()
    if (opName === 'allInstances') {
      return OclEvaluator.wrapNull(this.evaluateAllInstances(source))
    }

    // OclAny null/invalid-safe operations
    if (isNullSafeOperation(opName!)) {
      const args = this.evaluateArguments(exp.ownedArguments)
      return OclEvaluator.wrapNull(OclStdlib.dispatch(opName!, source, args))
    }

    // Three-valued boolean logic
    if (isBooleanThreeValuedOp(opName!) &&
        (typeof source === 'boolean' || source === OclInvalid || source === null)) {
      const args = this.evaluateArguments(exp.ownedArguments)
      return this.evaluateThreeValuedBoolean(opName!, source, args)
    }

    // Null/Invalid handling for other operations
    const nullCheck = this.checkNullInvalid(source, "operation '" + opName + "'")
    if (nullCheck !== null) return nullCheck

    const args = this.evaluateArguments(exp.ownedArguments)

    // Check for OclInvalid in arguments
    for (const arg of args) {
      if (arg === OclInvalid) return OclInvalid
    }

    // 1. Try Ecore model operation
    if (exp.referredOperation && isEObject(source)) {
      try {
        return OclEvaluator.wrapNull((source as EObject).eInvoke?.(exp.referredOperation as any, args))
      } catch (e) {
        return this.addError('Operation invocation failed: ' + opName)
      }
    }

    // 2. Try standard library
    const result = OclStdlib.dispatch(opName!, source, args)
    if (result !== OclStdlib.NOT_FOUND) {
      return OclEvaluator.wrapNull(result)
    }

    return this.addError('Unknown operation: ' + opName + ' on ' + typeof source)
  }

  // --- Collection Literals ---

  override caseCollectionLiteralExp(exp: CollectionLiteralExp): unknown {
    const elements: unknown[] = []
    const parts = exp.ownedParts ?? []

    for (const part of parts) {
      const partObj = part as unknown as EObject
      const className = partObj.eClass().getName()
      if (className === 'CollectionItem') {
        const item = part as unknown as CollectionItem
        elements.push(this.eval(item.ownedItem))
      } else if (className === 'CollectionRange') {
        const range = part as unknown as CollectionRange
        const first = this.eval(range.ownedFirst)
        const last = this.eval(range.ownedLast)
        if (typeof first !== 'number' || typeof last !== 'number') {
          if (first === OclInvalid || last === OclInvalid || first === null || last === null) {
            return OclInvalid
          }
          return this.addError('Collection range requires Integer bounds')
        }
        for (let i = first; i <= last; i++) elements.push(i)
      }
    }

    const kind = exp.kind
    switch (kind) {
      case CollectionKind.Set: return [...new Set(elements)]
      case CollectionKind.OrderedSet: {
        const seen = new Set<unknown>()
        return elements.filter(e => { if (seen.has(e)) return false; seen.add(e); return true })
      }
      case CollectionKind.Bag:
      case CollectionKind.Sequence:
      case CollectionKind.Collection:
      default:
        return [...elements]
    }
  }

  // --- Tuple Literals ---

  override caseTupleLiteralExp(exp: TupleLiteralExp): unknown {
    const tuple = new Map<string, unknown>()
    for (const part of exp.ownedParts ?? []) {
      let value: unknown = null
      if (part.ownedInit) {
        value = this.eval(part.ownedInit)
      }
      tuple.set(part.name!, value)
    }
    return tuple
  }

  // --- Map Literals ---

  override caseMapLiteralExp(exp: MapLiteralExp): unknown {
    const map = new Map<unknown, unknown>()
    for (const part of exp.ownedParts ?? []) {
      const key = this.eval(part.ownedKey)
      const value = this.eval(part.ownedValue)
      map.set(key, value)
    }
    return map
  }

  // --- Iterator Expressions ---

  override caseIteratorExp(exp: IteratorExp): unknown {
    let source = this.eval(exp.ownedSource)

    if (source === null && exp.isSafe) return OCL_NULL

    // Arrow on non-collection → implicit oclAsSet
    if (!Array.isArray(source) && !(source instanceof Map)) {
      if (source === null) source = []
      else if (source === OclInvalid) { /* propagate */ }
      else source = [source]
    }

    const nullCheck = this.checkNullInvalid(source, "iterator '" + exp.name + "'")
    if (nullCheck !== null) return nullCheck

    if (!Array.isArray(source)) {
      return this.addError('Iterator source must be a Collection, got: ' + typeof source)
    }

    const iterVars = exp.ownedIterators ?? []
    const iterName = exp.name

    switch (iterName) {
      case 'select': return OclEvaluator.wrapNull(this.iteratorSelect(source, iterVars, exp.ownedBody!))
      case 'reject': return OclEvaluator.wrapNull(this.iteratorReject(source, iterVars, exp.ownedBody!))
      case 'collect': return OclEvaluator.wrapNull(this.iteratorCollect(source, iterVars, exp.ownedBody!))
      case 'collectNested': return OclEvaluator.wrapNull(this.iteratorCollectNested(source, iterVars, exp.ownedBody!))
      case 'forAll': return OclEvaluator.wrapNull(this.iteratorForAll(source, iterVars, exp.ownedBody!))
      case 'exists': return OclEvaluator.wrapNull(this.iteratorExists(source, iterVars, exp.ownedBody!))
      case 'any': return OclEvaluator.wrapNull(this.iteratorAny(source, iterVars, exp.ownedBody!))
      case 'one': return OclEvaluator.wrapNull(this.iteratorOne(source, iterVars, exp.ownedBody!))
      case 'isUnique': return OclEvaluator.wrapNull(this.iteratorIsUnique(source, iterVars, exp.ownedBody!))
      case 'sortedBy': return OclEvaluator.wrapNull(this.iteratorSortedBy(source, iterVars, exp.ownedBody!))
      case 'closure': return OclEvaluator.wrapNull(this.iteratorClosure(source, iterVars, exp.ownedBody!))
      default: return this.addError('Unknown iterator: ' + iterName)
    }
  }

  override caseIterateExp(exp: IterateExp): unknown {
    let source = this.eval(exp.ownedSource)

    if (source === null && exp.isSafe) return OCL_NULL

    if (!Array.isArray(source) && !(source instanceof Map)) {
      if (source === null) source = []
      else if (source === OclInvalid) { /* propagate */ }
      else source = [source]
    }

    const nullCheck = this.checkNullInvalid(source, 'iterate')
    if (nullCheck !== null) return nullCheck

    if (!Array.isArray(source)) {
      return this.addError('Iterate source must be a Collection')
    }

    const accVar = exp.ownedResult
    if (!accVar) return this.addError('IterateExp has no accumulator')

    let accValue = accVar.ownedInit ? this.eval(accVar.ownedInit) : null
    const iterVars = exp.ownedIterators ?? []

    const previousEnv = this.env
    try {
      for (const element of source) {
        this.env = previousEnv.nested(iterVars[0].name!, element)
        this.env = this.env.nested(accVar.name!, accValue)
        accValue = this.eval(exp.ownedBody)
        if (accValue === OclInvalid) return OclInvalid
      }
      return OclEvaluator.wrapNull(accValue)
    } finally {
      this.env = previousEnv
    }
  }

  // --- Iterator implementations ---

  private iteratorSelect(source: unknown[], iterVars: Variable[], body: OclExpression): unknown {
    const result: unknown[] = []
    const previousEnv = this.env
    try {
      for (const element of source) {
        this.env = previousEnv.nested(iterVars[0].name!, element)
        const bodyResult = this.eval(body)
        if (bodyResult === OclInvalid || bodyResult === null) return OclInvalid
        if (bodyResult === true) result.push(element)
      }
      return result
    } finally {
      this.env = previousEnv
    }
  }

  private iteratorReject(source: unknown[], iterVars: Variable[], body: OclExpression): unknown {
    const result: unknown[] = []
    const previousEnv = this.env
    try {
      for (const element of source) {
        this.env = previousEnv.nested(iterVars[0].name!, element)
        const bodyResult = this.eval(body)
        if (bodyResult === OclInvalid || bodyResult === null) return OclInvalid
        if (bodyResult !== true) result.push(element)
      }
      return result
    } finally {
      this.env = previousEnv
    }
  }

  private iteratorCollect(source: unknown[], iterVars: Variable[], body: OclExpression): unknown {
    const result: unknown[] = []
    const previousEnv = this.env
    try {
      for (const element of source) {
        this.env = previousEnv.nested(iterVars[0].name!, element)
        const bodyResult = this.eval(body)
        // collect flattens one level
        if (Array.isArray(bodyResult)) {
          result.push(...bodyResult)
        } else {
          result.push(bodyResult)
        }
      }
      return result
    } finally {
      this.env = previousEnv
    }
  }

  private iteratorCollectNested(source: unknown[], iterVars: Variable[], body: OclExpression): unknown {
    const result: unknown[] = []
    const previousEnv = this.env
    try {
      for (const element of source) {
        this.env = previousEnv.nested(iterVars[0].name!, element)
        result.push(this.eval(body))
      }
      return result // collectNested does NOT flatten
    } finally {
      this.env = previousEnv
    }
  }

  private iteratorForAll(source: unknown[], iterVars: Variable[], body: OclExpression): unknown {
    // Three-valued: false > invalid > null > true
    let hasInvalid = false
    let hasNull = false
    const previousEnv = this.env
    try {
      for (const element of source) {
        this.env = previousEnv.nested(iterVars[0].name!, element)
        const bodyResult = this.eval(body)
        if (bodyResult === false) return false
        if (bodyResult === OclInvalid) hasInvalid = true
        else if (bodyResult !== true) hasNull = true
      }
      return hasInvalid ? OclInvalid : hasNull ? null : true
    } finally {
      this.env = previousEnv
    }
  }

  private iteratorExists(source: unknown[], iterVars: Variable[], body: OclExpression): unknown {
    // Three-valued: true > invalid > null > false
    let hasInvalid = false
    let hasNull = false
    const previousEnv = this.env
    try {
      for (const element of source) {
        this.env = previousEnv.nested(iterVars[0].name!, element)
        const bodyResult = this.eval(body)
        if (bodyResult === true) return true
        if (bodyResult === OclInvalid) hasInvalid = true
        else if (bodyResult !== false) hasNull = true
      }
      return hasInvalid ? OclInvalid : hasNull ? null : false
    } finally {
      this.env = previousEnv
    }
  }

  private iteratorAny(source: unknown[], iterVars: Variable[], body: OclExpression): unknown {
    let hasInvalid = false
    const previousEnv = this.env
    try {
      for (const element of source) {
        this.env = previousEnv.nested(iterVars[0].name!, element)
        const bodyResult = this.eval(body)
        if (bodyResult === true) return element
        if (bodyResult === OclInvalid) hasInvalid = true
      }
      return hasInvalid ? OclInvalid : null
    } finally {
      this.env = previousEnv
    }
  }

  private iteratorOne(source: unknown[], iterVars: Variable[], body: OclExpression): unknown {
    let foundOne = false
    let hasInvalid = false
    const previousEnv = this.env
    try {
      for (const element of source) {
        this.env = previousEnv.nested(iterVars[0].name!, element)
        const bodyResult = this.eval(body)
        if (bodyResult === true) {
          if (foundOne) return false
          foundOne = true
        } else if (bodyResult !== false) {
          hasInvalid = true
        }
      }
      if (hasInvalid) return OclInvalid
      return foundOne
    } finally {
      this.env = previousEnv
    }
  }

  private iteratorIsUnique(source: unknown[], iterVars: Variable[], body: OclExpression): unknown {
    const seen = new Set<unknown>()
    const previousEnv = this.env
    try {
      for (const element of source) {
        this.env = previousEnv.nested(iterVars[0].name!, element)
        const bodyResult = this.eval(body)
        if (bodyResult === OclInvalid) return OclInvalid
        if (seen.has(bodyResult)) return false
        seen.add(bodyResult)
      }
      return true
    } finally {
      this.env = previousEnv
    }
  }

  private iteratorSortedBy(source: unknown[], iterVars: Variable[], body: OclExpression): unknown {
    const elements = [...source]
    const keys: unknown[] = []
    const previousEnv = this.env
    try {
      for (const element of elements) {
        this.env = previousEnv.nested(iterVars[0].name!, element)
        const key = this.eval(body)
        if (key === OclInvalid) return OclInvalid
        keys.push(key)
      }
      const indices = elements.map((_, i) => i)
      indices.sort((i, j) => OclStdlib.compareOcl(keys[i], keys[j]))
      return indices.map(i => elements[i])
    } finally {
      this.env = previousEnv
    }
  }

  private iteratorClosure(source: unknown[], iterVars: Variable[], body: OclExpression): unknown {
    const result: unknown[] = []
    const visited = new Set<unknown>()
    const workList = [...source]
    let iterations = 0
    const previousEnv = this.env
    try {
      while (workList.length > 0) {
        if (++iterations > 10000) {
          this.addError('Closure iteration limit exceeded')
          return OclInvalid
        }
        const element = workList.shift()!
        if (visited.has(element)) continue
        visited.add(element)
        result.push(element)
        this.env = previousEnv.nested(iterVars[0].name!, element)
        const bodyResult = this.eval(body)
        if (Array.isArray(bodyResult)) {
          workList.push(...bodyResult)
        } else if (bodyResult !== null && bodyResult !== OclInvalid) {
          workList.push(bodyResult)
        }
      }
      return result
    } finally {
      this.env = previousEnv
    }
  }

  // --- Message Expression ---

  override caseMessageExp(_exp: MessageExp): unknown {
    return this.addError('MessageExp (^^ operator) is not yet supported')
  }

  // --- Fallback ---

  override defaultCase(object: EObject): unknown {
    return this.addError('Unsupported expression type: ' + object.eClass().getName())
  }

  // --- Internal helpers ---

  private checkTimeout(): boolean {
    return this.deadlineMs !== 0 && Date.now() > this.deadlineMs
  }

  private evaluateArguments(argExps: OclExpression[]): unknown[] {
    if (!argExps) return []
    return argExps.map(arg => this.eval(arg))
  }

  private checkNullInvalid(source: unknown, context: string): unknown | null {
    if (source === OclInvalid) return OclInvalid
    if (source === null || source === undefined) return null // LENIENT: propagate null
    return null // proceed with evaluation
  }

  private evaluateAllInstances(typeObj: unknown): unknown {
    const ctx = this.env.getContext()
    if (!ctx.extent) {
      return this.addError('allInstances() requires a model extent in the evaluation context')
    }
    if (isEObject(typeObj) && 'referredClassifier' in (typeObj as any)) {
      const classifier = (typeObj as ClassifierType).referredClassifier
      if (classifier && typeof (classifier as any).isInstance === 'function') {
        return ctx.extent.filter(e => (classifier as any).isInstance(e))
      }
    }
    return this.addError('allInstances() requires an EClass type argument')
  }

  private evaluateThreeValuedBoolean(opName: string, source: unknown, args: unknown[]): unknown {
    const src = typeof source === 'boolean' ? source : null
    const arg = args.length > 0 && typeof args[0] === 'boolean' ? args[0] as boolean : null

    switch (opName) {
      case 'not': return src !== null ? !src : OclInvalid
      case 'and': {
        if (src === false || arg === false) return false
        if (src === true && arg === true) return true
        return OclInvalid
      }
      case 'or': {
        if (src === true || arg === true) return true
        if (src === false && arg === false) return false
        return OclInvalid
      }
      case 'implies': {
        if (src === false || arg === true) return true
        if (src === true && arg === false) return false
        return OclInvalid
      }
      case 'xor': {
        if (src !== null && arg !== null) return src !== arg
        return OclInvalid
      }
      default: return OclInvalid
    }
  }

  private resolveFeature(eo: EObject, sf: EStructuralFeature): EStructuralFeature {
    const eClass = eo.eClass()

    // 1-entry cache hit
    if (eClass === this.lastResolvedClass && sf === this.lastResolvedInput) {
      return this.lastResolvedOutput!
    }

    let resolved = sf
    if (eClass.getFeatureID(sf) === -1) {
      const byName = eClass.getEStructuralFeature(sf.getName()!)
      if (byName) resolved = byName
    }

    this.lastResolvedClass = eClass
    this.lastResolvedInput = sf
    this.lastResolvedOutput = resolved
    return resolved
  }

  private addError(message: string): typeof OclInvalid {
    this.diagnostics.push({ severity: 'error', message })
    return OclInvalid
  }
}

function isEObject(obj: unknown): obj is EObject {
  return obj !== null && typeof obj === 'object' && 'eClass' in (obj as any) && typeof (obj as any).eClass === 'function'
}

function isNullSafeOperation(opName: string): boolean {
  switch (opName) {
    case 'oclIsUndefined':
    case 'oclIsInvalid':
    case '=':
    case '<>':
    case 'oclIsKindOf':
    case 'oclIsTypeOf':
    case 'oclAsType':
    case 'oclAsSet':
    case 'oclType':
    case 'toString':
      return true
    default:
      return false
  }
}

function isBooleanThreeValuedOp(opName: string): boolean {
  switch (opName) {
    case 'and':
    case 'or':
    case 'implies':
    case 'xor':
    case 'not':
      return true
    default:
      return false
  }
}
