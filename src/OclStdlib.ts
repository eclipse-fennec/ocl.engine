import type { EObject, EClassifier } from '@emfts/core'
import type { OclType, PrimitiveType, AnyType, ClassifierType, CollectionType, MapType } from '@emfts/ocl.model'
import { CollectionKind, OclFactory } from '@emfts/ocl.model'
import { OclInvalid } from './OclInvalid'

/** Sentinel for "operation not found" — distinct from null and OclInvalid. */
export const NOT_FOUND = Symbol('NOT_FOUND')

/**
 * OCL Standard Library operation dispatch.
 * Port of Fennec OclStdlib.java.
 */
export function dispatch(name: string, source: unknown, args: unknown[]): unknown {
  // OclAny operations apply to all types
  let result = dispatchOclAny(name, source, args)
  if (result !== NOT_FOUND) return result

  if (typeof source === 'boolean') return dispatchBoolean(name, source, args)
  if (typeof source === 'number') {
    if (Number.isInteger(source)) return dispatchInteger(name, source, args)
    return dispatchReal(name, source, args)
  }
  if (typeof source === 'string') return dispatchString(name, source, args)
  if (source instanceof Map) return dispatchMap(name, source, args)
  if (Array.isArray(source)) {
    const ordered = dispatchOrderedCollection(name, source, args)
    if (ordered !== NOT_FOUND) return ordered
    return dispatchCollection(name, source, args)
  }
  if (source instanceof Set) return dispatchCollection(name, [...source], args)

  return NOT_FOUND
}

// --- Helpers ---

function isEObject(obj: unknown): obj is EObject {
  return obj !== null && typeof obj === 'object' && 'eClass' in (obj as any)
}

function oclEquals(left: unknown, right: unknown): unknown {
  if (left === OclInvalid || right === OclInvalid) return OclInvalid
  if (left instanceof Map && right instanceof Map) {
    if (left.size !== right.size) return false
    for (const [k, v] of left) {
      if (!right.has(k) || oclEquals(v, right.get(k)) !== true) return false
    }
    return true
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) return false
    for (let i = 0; i < left.length; i++) {
      if (oclEquals(left[i], right[i]) !== true) return false
    }
    return true
  }
  // Numeric cross-type equality: 5.0 === 5
  if (typeof left === 'number' && typeof right === 'number') return left === right
  // OclType equality by name
  if (isOclType(left) && isOclType(right)) return left.name === right.name
  return left === right
}

function isOclType(obj: unknown): obj is OclType {
  return obj !== null && typeof obj === 'object' && 'name' in (obj as any) && isEObject(obj)
    && (obj as EObject).eClass()?.getName() !== undefined
}

function oclContains(col: unknown[], element: unknown): boolean {
  return col.some(e => oclEquals(e, element) === true)
}

function extractClassifier(typeArg: unknown): EClassifier | null {
  if (isEObject(typeArg) && 'referredClassifier' in (typeArg as any)) {
    return (typeArg as ClassifierType).referredClassifier as unknown as EClassifier
  }
  if (isEObject(typeArg) && typeof (typeArg as any).isInstance === 'function') {
    return typeArg as unknown as EClassifier
  }
  return null
}

export function matchesPrimitiveType(source: unknown, typeName: string): boolean {
  switch (typeName) {
    case 'Integer': return typeof source === 'number' && Number.isInteger(source)
    case 'Real': return typeof source === 'number'
    case 'String': return typeof source === 'string'
    case 'Boolean': return typeof source === 'boolean'
    case 'OclVoid': return source === null || source === undefined
    default: return false
  }
}

function asNumber(v: unknown): number {
  return typeof v === 'number' ? v : 0
}

function asString(v: unknown): string {
  return typeof v === 'string' ? v : String(v)
}

// --- OclAny (OCL v2.4 Section 11.2) ---

function dispatchOclAny(name: string, source: unknown, args: unknown[]): unknown {
  switch (name) {
    case '=': return oclEquals(source, args[0])
    case '<>': {
      const eq = oclEquals(source, args[0])
      return eq === OclInvalid ? OclInvalid : !(eq as boolean)
    }
    case 'oclIsUndefined': return source === null || source === undefined || source === OclInvalid
    case 'oclIsInvalid': return source === OclInvalid
    case 'oclIsKindOf': return oclIsKindOf(source, args[0])
    case 'oclIsTypeOf': return oclIsTypeOf(source, args[0])
    case 'oclAsType': return oclAsType(source, args[0])
    case 'oclAsSet': {
      if (source === OclInvalid) return OclInvalid
      if (source === null || source === undefined) return []
      return [source]
    }
    case 'oclType': return oclType(source)
    case 'oclContainer': {
      if (source === null || source === undefined || source === OclInvalid) return OclInvalid
      if (isEObject(source)) return (source as EObject).eContainer?.() ?? null
      return OclInvalid
    }
    case 'oclContents': {
      if (source === null || source === undefined || source === OclInvalid) return OclInvalid
      if (isEObject(source)) return [...(source as EObject).eContents()]
      return OclInvalid
    }
    case 'toString': return source === null || source === undefined ? OclInvalid : String(source)
    default: return NOT_FOUND
  }
}

function oclType(source: unknown): unknown {
  if (source === null || source === undefined) return makePrimitiveType('OclVoid')
  if (source === OclInvalid) return makePrimitiveType('OclInvalid')
  if (isEObject(source)) return (source as EObject).eClass()
  if (typeof source === 'number') {
    return Number.isInteger(source) ? makePrimitiveType('Integer') : makePrimitiveType('Real')
  }
  if (typeof source === 'string') return makePrimitiveType('String')
  if (typeof source === 'boolean') return makePrimitiveType('Boolean')
  if (Array.isArray(source)) {
    const ct = OclFactory.eINSTANCE.createCollectionType()
    ct.kind = CollectionKind.Sequence
    return ct
  }
  if (source instanceof Map) return OclFactory.eINSTANCE.createMapType()
  return OclInvalid
}

const primitiveTypeCache = new Map<string, PrimitiveType>()
function makePrimitiveType(name: string): PrimitiveType {
  let pt = primitiveTypeCache.get(name)
  if (!pt) {
    pt = OclFactory.eINSTANCE.createPrimitiveType()
    pt.name = name
    primitiveTypeCache.set(name, pt)
  }
  return pt
}

function oclIsKindOf(source: unknown, typeArg: unknown): unknown {
  if (source === OclInvalid || source === null || source === undefined) return OclInvalid
  if (isOclType(typeArg) && 'name' in (typeArg as any)) {
    const typeName = (typeArg as OclType).name
    if (typeName === 'OclAny') return true
    if (matchesPrimitiveType(source, typeName!)) return true
    // Integer conforms to Real
    if (typeName === 'Real' && typeof source === 'number' && Number.isInteger(source)) return true
  }
  const classifier = extractClassifier(typeArg)
  if (classifier && typeof (classifier as any).isInstance === 'function') {
    return (classifier as any).isInstance(source)
  }
  return false
}

function oclIsTypeOf(source: unknown, typeArg: unknown): unknown {
  if (source === OclInvalid || source === null || source === undefined) return OclInvalid
  if (isOclType(typeArg) && 'name' in (typeArg as any)) {
    return matchesPrimitiveType(source, (typeArg as OclType).name!)
  }
  const classifier = extractClassifier(typeArg)
  if (classifier && isEObject(source)) {
    return (source as EObject).eClass() === classifier
  }
  return false
}

function oclAsType(source: unknown, typeArg: unknown): unknown {
  if (source === null || source === undefined) return null
  if (isOclType(typeArg) && 'name' in (typeArg as any)) {
    return matchesPrimitiveType(source, (typeArg as OclType).name!) ? source : OclInvalid
  }
  const classifier = extractClassifier(typeArg)
  if (classifier && typeof (classifier as any).isInstance === 'function') {
    return (classifier as any).isInstance(source) ? source : OclInvalid
  }
  return OclInvalid
}

// --- Boolean (OCL v2.4 Section 11.4) ---

function dispatchBoolean(name: string, source: boolean, args: unknown[]): unknown {
  switch (name) {
    case 'not': return !source
    case 'and': return source && (args[0] as boolean)
    case 'or': return source || (args[0] as boolean)
    case 'xor': return source !== (args[0] as boolean)
    case 'implies': return !source || (args[0] as boolean)
    case 'toString': return String(source)
    default: return NOT_FOUND
  }
}

// --- Integer (OCL v2.4 Section 11.5) ---

function dispatchInteger(name: string, source: number, args: unknown[]): unknown {
  switch (name) {
    case '+': {
      if (args.length === 0) return source
      const arg = asNumber(args[0])
      return Number.isInteger(args[0] as number) ? source + arg : source + arg
    }
    case '-': {
      if (args.length === 0) return -source
      return source - asNumber(args[0])
    }
    case '*': return source * asNumber(args[0])
    case '/': {
      const d = asNumber(args[0])
      if (d === 0) return OclInvalid
      return source / d // always returns Real
    }
    case 'div': {
      const d = asNumber(args[0])
      if (d === 0) return OclInvalid
      return Math.trunc(source / d)
    }
    case 'mod': {
      const d = asNumber(args[0])
      if (d === 0) return OclInvalid
      return source % d
    }
    case 'abs': return Math.abs(source)
    case 'max': return Math.max(source, asNumber(args[0]))
    case 'min': return Math.min(source, asNumber(args[0]))
    case '<': return source < asNumber(args[0])
    case '<=': return source <= asNumber(args[0])
    case '>': return source > asNumber(args[0])
    case '>=': return source >= asNumber(args[0])
    case 'toReal': return source + 0.0 // ensure it's a float conceptually
    case 'toInteger': return source
    case 'floor': return source
    case 'ceiling': return source
    case 'round': return source
    case 'toString': return String(source)
    default: return NOT_FOUND
  }
}

// --- Real (OCL v2.4 Section 11.5) ---

function dispatchReal(name: string, source: number, args: unknown[]): unknown {
  switch (name) {
    case '+': {
      if (args.length === 0) return source
      return source + asNumber(args[0])
    }
    case '-': {
      if (args.length === 0) return -source
      return source - asNumber(args[0])
    }
    case '*': return source * asNumber(args[0])
    case '/': {
      const d = asNumber(args[0])
      if (d === 0) return OclInvalid
      return source / d
    }
    case 'abs': return Math.abs(source)
    case 'max': return Math.max(source, asNumber(args[0]))
    case 'min': return Math.min(source, asNumber(args[0]))
    case 'floor': return Math.floor(source)
    case 'ceiling': return Math.ceil(source)
    case 'round': return Math.round(source)
    case '<': return source < asNumber(args[0])
    case '<=': return source <= asNumber(args[0])
    case '>': return source > asNumber(args[0])
    case '>=': return source >= asNumber(args[0])
    case 'toInteger': return Math.trunc(source)
    case 'toReal': return source
    case 'toString': return String(source)
    default: return NOT_FOUND
  }
}

// --- String (OCL v2.4 Section 11.7) ---

function dispatchString(name: string, source: string, args: unknown[]): unknown {
  switch (name) {
    case 'size': return source.length
    case '+':
    case 'concat': return source + asString(args[0])
    case 'substring': {
      const lower = asNumber(args[0])
      const upper = asNumber(args[1])
      if (lower < 1 || upper > source.length || lower > upper) return OclInvalid
      return source.substring(lower - 1, upper)
    }
    case 'toUpperCase':
    case 'toUpper': return source.toUpperCase()
    case 'toLowerCase':
    case 'toLower': return source.toLowerCase()
    case 'trim': return source.trim()
    case 'indexOf': {
      const idx = source.indexOf(asString(args[0]))
      return idx + 1 // 1-based, 0 if not found
    }
    case 'lastIndexOf': {
      const idx = source.lastIndexOf(asString(args[0]))
      return idx + 1
    }
    case 'at': {
      const idx = asNumber(args[0])
      if (idx < 1 || idx > source.length) return OclInvalid
      return source.charAt(idx - 1)
    }
    case 'characters': return [...source]
    case 'toInteger': {
      const n = parseInt(source.trim(), 10)
      return isNaN(n) ? OclInvalid : n
    }
    case 'toReal': {
      const n = parseFloat(source.trim())
      return isNaN(n) ? OclInvalid : n
    }
    case 'toBoolean': return source === 'true'
    case 'matches': {
      try { return new RegExp(asString(args[0])).test(source) }
      catch { return OclInvalid }
    }
    case 'replaceAll': {
      try { return source.replace(new RegExp(asString(args[0]), 'g'), asString(args[1])) }
      catch { return OclInvalid }
    }
    case 'replaceFirst': {
      try { return source.replace(new RegExp(asString(args[0])), asString(args[1])) }
      catch { return OclInvalid }
    }
    case 'substituteAll': return source.replaceAll(asString(args[0]), asString(args[1]))
    case 'substituteFirst': {
      const target = asString(args[0])
      const idx = source.indexOf(target)
      if (idx < 0) return OclInvalid
      return source.substring(0, idx) + asString(args[1]) + source.substring(idx + target.length)
    }
    case 'equalsIgnoreCase': return source.toLowerCase() === asString(args[0]).toLowerCase()
    case 'startsWith': return source.startsWith(asString(args[0]))
    case 'endsWith': return source.endsWith(asString(args[0]))
    case '<': return source < asString(args[0])
    case '<=': return source <= asString(args[0])
    case '>': return source > asString(args[0])
    case '>=': return source >= asString(args[0])
    case 'toString': return source
    case 'tokenize': {
      const delimiters = args.length > 0 ? asString(args[0]) : ' \t\n\r\f'
      if (!delimiters) return source ? [source] : []
      const regex = new RegExp(`[${delimiters.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&')}]+`)
      return source.split(regex).filter(s => s.length > 0)
    }
    // QVT-O extensions
    case 'length': return source.length
    case 'firstToUpper': return source.length === 0 ? source : source.charAt(0).toUpperCase() + source.slice(1)
    case 'normalizeSpace': return source.trim().replace(/\s+/g, ' ')
    case 'replace': return source.replaceAll(asString(args[0]), asString(args[1]))
    case 'substringBefore': {
      const idx = source.indexOf(asString(args[0]))
      return idx < 0 ? null : source.substring(0, idx)
    }
    case 'substringAfter': {
      const match = asString(args[0])
      const idx = source.indexOf(match)
      return idx < 0 ? null : source.substring(idx + match.length)
    }
    case 'format':
    case '%': {
      // Simple format — just use template-style replacement
      try {
        const a = args[0]
        if (Array.isArray(a)) {
          let i = 0
          return source.replace(/%[sd]/g, () => String(a[i++] ?? ''))
        }
        return source.replace(/%[sd]/, String(a))
      } catch { return OclInvalid }
    }
    default: return NOT_FOUND
  }
}

// --- Collection (OCL v2.4 Section 11.7) ---

function dispatchCollection(name: string, source: unknown[], args: unknown[]): unknown {
  switch (name) {
    case 'size': return source.length
    case 'isEmpty': return source.length === 0
    case 'notEmpty': return source.length > 0
    case 'includes': return oclContains(source, args[0])
    case 'excludes': return !oclContains(source, args[0])
    case 'includesAll': {
      if (!Array.isArray(args[0])) return OclInvalid
      return (args[0] as unknown[]).every(e => oclContains(source, e))
    }
    case 'excludesAll': {
      if (!Array.isArray(args[0])) return OclInvalid
      return (args[0] as unknown[]).every(e => !oclContains(source, e))
    }
    case 'count': return source.filter(e => oclEquals(e, args[0]) === true).length
    case 'flatten': {
      const flat: unknown[] = []
      flatten(source, flat)
      return flat
    }
    case 'including': return [...source, args[0]]
    case 'excluding': {
      const toRemove = args[0]
      return source.filter(e => oclEquals(e, toRemove) !== true)
    }
    case 'union': {
      if (!Array.isArray(args[0])) return OclInvalid
      return [...source, ...(args[0] as unknown[])]
    }
    case 'intersection': {
      if (!Array.isArray(args[0])) return OclInvalid
      const other = args[0] as unknown[]
      const remaining = [...other]
      const result: unknown[] = []
      for (const e of source) {
        const idx = remaining.findIndex(r => oclEquals(e, r) === true)
        if (idx >= 0) {
          result.push(e)
          remaining.splice(idx, 1)
        }
      }
      return result
    }
    case '-': {
      if (!Array.isArray(args[0])) return OclInvalid
      const toRemove = [...(args[0] as unknown[])]
      const result: unknown[] = []
      for (const e of source) {
        const idx = toRemove.findIndex(r => oclEquals(e, r) === true)
        if (idx >= 0) {
          toRemove.splice(idx, 1) // remove one occurrence
        } else {
          result.push(e)
        }
      }
      return result
    }
    case 'symmetricDifference': {
      if (!Array.isArray(args[0])) return OclInvalid
      const other = args[0] as unknown[]
      const result: unknown[] = source.filter(e => !oclContains(other, e))
      for (const o of other) {
        if (!oclContains(source, o)) result.push(o)
      }
      return result
    }
    case 'asSet': return [...new Set(source)]
    case 'asBag': return [...source]
    case 'asSequence': return [...source]
    case 'asOrderedSet': {
      const seen = new Set<unknown>()
      return source.filter(e => { if (seen.has(e)) return false; seen.add(e); return true })
    }
    case 'selectByKind': {
      return source.filter(e => oclIsKindOf(e, args[0]) === true)
    }
    case 'selectByType': {
      return source.filter(e => oclIsTypeOf(e, args[0]) === true)
    }
    case 'sum': {
      let sum = 0
      for (const e of source) {
        if (typeof e !== 'number') return OclInvalid
        sum += e
      }
      return sum
    }
    case 'max': {
      if (source.length === 0) return OclInvalid
      let max = source[0]
      for (let i = 1; i < source.length; i++) {
        if (compareOcl(source[i], max) > 0) max = source[i]
      }
      return max
    }
    case 'min': {
      if (source.length === 0) return OclInvalid
      let min = source[0]
      for (let i = 1; i < source.length; i++) {
        if (compareOcl(source[i], min) < 0) min = source[i]
      }
      return min
    }
    case 'product': {
      if (!Array.isArray(args[0])) return OclInvalid
      const other = args[0] as unknown[]
      const result: unknown[] = []
      for (const a of source) {
        for (const b of other) {
          result.push(new Map([['first', a], ['second', b]]))
        }
      }
      return result
    }
    case 'toString': return String(source)
    default: return NOT_FOUND
  }
}

// --- Ordered Collection: Sequence, OrderedSet ---

function dispatchOrderedCollection(name: string, source: unknown[], args: unknown[]): unknown {
  switch (name) {
    case 'first': return source.length === 0 ? OclInvalid : source[0]
    case 'last': return source.length === 0 ? OclInvalid : source[source.length - 1]
    case 'at': {
      const idx = asNumber(args[0])
      if (idx < 1 || idx > source.length) return OclInvalid
      return source[idx - 1]
    }
    case 'indexOf': {
      for (let i = 0; i < source.length; i++) {
        if (oclEquals(source[i], args[0]) === true) return i + 1
      }
      return OclInvalid
    }
    case 'reverse': return [...source].reverse()
    case 'append': return [...source, args[0]]
    case 'prepend': return [args[0], ...source]
    case 'insertAt': {
      const idx = asNumber(args[0])
      if (idx < 1 || idx > source.length + 1) return OclInvalid
      const result = [...source]
      result.splice(idx - 1, 0, args[1])
      return result
    }
    case 'subSequence':
    case 'subOrderedSet': {
      const lower = asNumber(args[0])
      const upper = asNumber(args[1])
      if (lower < 1 || upper > source.length || lower > upper) return OclInvalid
      return source.slice(lower - 1, upper)
    }
    default: return NOT_FOUND
  }
}

// --- Map (OCL v2.5) ---

function dispatchMap(name: string, source: Map<unknown, unknown>, args: unknown[]): unknown {
  switch (name) {
    case 'size': return source.size
    case 'isEmpty': return source.size === 0
    case 'notEmpty': return source.size > 0
    case 'includes': return source.has(args[0])
    case 'excludes': return !source.has(args[0])
    case 'includesValue': return [...source.values()].some(v => oclEquals(v, args[0]) === true)
    case 'excludesValue': return ![...source.values()].some(v => oclEquals(v, args[0]) === true)
    case 'get':
    case 'at': return source.get(args[0]) ?? null
    case 'keys': return [...source.keys()]
    case 'values': return [...source.values()]
    case 'including': {
      const result = new Map(source)
      result.set(args[0], args[1])
      return result
    }
    case 'excluding': {
      const result = new Map(source)
      result.delete(args[0])
      return result
    }
    case 'union': {
      if (!(args[0] instanceof Map)) return OclInvalid
      const result = new Map(source)
      for (const [k, v] of args[0] as Map<unknown, unknown>) result.set(k, v)
      return result
    }
    case 'toString': return String(source)
    case 'hasKey': return source.has(args[0])
    case 'defaultget': {
      return source.has(args[0]) ? source.get(args[0]) : args[1]
    }
    default: return NOT_FOUND
  }
}

// --- Utility functions ---

function flatten(source: unknown[], result: unknown[]): void {
  for (const e of source) {
    if (Array.isArray(e)) flatten(e, result)
    else result.push(e)
  }
}

export function compareOcl(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0
  if (typeof a === 'boolean' && typeof b === 'boolean') return (a ? 1 : 0) - (b ? 1 : 0)
  return 0
}
