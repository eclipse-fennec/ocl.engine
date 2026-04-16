import type { EObject, EClassifier } from '@emfts/core'
import type { OclExpression, Constraint } from '@emfts/ocl.model'
import { OclEvaluator, type OclResult, type OclDiagnostic } from './OclEvaluator'
import { OclEvalEnvironment } from './OclEvalEnvironment'
import { OclInvalid } from './OclInvalid'

export interface OclContext {
  /** The object on which OCL expressions are evaluated */
  self: unknown
  /** Additional variable bindings */
  variables?: Map<string, unknown>
  /** All objects for allInstances() */
  extent?: EObject[]
}

export interface OclEngineOptions {
  maxDepth?: number
  timeoutMs?: number
}

/**
 * Main OCL evaluation engine facade.
 * Port of Fennec OclEngineImpl.java.
 */
export class OclEngine {
  private readonly cache = new Map<string, OclExpression>()
  private readonly options: OclEngineOptions

  constructor(options?: OclEngineOptions) {
    this.options = options ?? {}
  }

  /**
   * Evaluates a pre-parsed OCL expression against a context.
   */
  evaluate(expression: OclExpression, context: OclContext): OclResult {
    const env = OclEvalEnvironment.root(context)
    const evaluator = new OclEvaluator(env, {
      maxDepth: this.options.maxDepth,
      timeoutMs: this.options.timeoutMs,
    })
    return evaluator.evaluate(expression)
  }

  /**
   * Evaluates a constraint and returns whether it holds (for invariants).
   */
  evaluateConstraint(constraint: Constraint, context: OclContext): {
    valid: boolean
    value: unknown
    diagnostics: OclDiagnostic[]
  } {
    if (!constraint.specification) {
      return { valid: false, value: OclInvalid, diagnostics: [{ severity: 'error', message: 'Constraint has no specification' }] }
    }
    const result = this.evaluate(constraint.specification, context)
    const valid = result.value === true
    return { valid, ...result }
  }

  /**
   * Evaluates multiple constraints against an object.
   */
  validateAll(constraints: Constraint[], eObject: EObject, extent?: EObject[]): {
    constraint: Constraint
    valid: boolean
    value: unknown
    diagnostics: OclDiagnostic[]
  }[] {
    const context: OclContext = { self: eObject, extent }
    return constraints.map(c => ({
      constraint: c,
      ...this.evaluateConstraint(c, context),
    }))
  }

  clearCache(): void {
    this.cache.clear()
  }
}
