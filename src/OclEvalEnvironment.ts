import type { OclContext } from './OclEngine'

/**
 * Runtime variable environment for OCL evaluation.
 * Implements a chain of scopes (linked list of frames).
 * Port of Fennec OclEvalEnvironment.java.
 */
export class OclEvalEnvironment {
  static readonly DEFAULT_OCL_LOCALE = 'en_us'

  private constructor(
    private readonly parent: OclEvalEnvironment | null,
    private readonly bindings: Map<string, unknown>,
    private readonly context: OclContext,
  ) {}

  static root(context: OclContext): OclEvalEnvironment {
    const bindings = new Map<string, unknown>()
    bindings.set('self', context.self)
    bindings.set('oclLocale', OclEvalEnvironment.DEFAULT_OCL_LOCALE)
    if (context.variables) {
      for (const [k, v] of context.variables) {
        bindings.set(k, v)
      }
    }
    return new OclEvalEnvironment(null, bindings, context)
  }

  nested(name: string, value: unknown): OclEvalEnvironment {
    const childBindings = new Map<string, unknown>()
    childBindings.set(name, value)
    return new OclEvalEnvironment(this, childBindings, this.context)
  }

  nestedMulti(additionalBindings: Map<string, unknown>): OclEvalEnvironment {
    return new OclEvalEnvironment(this, new Map(additionalBindings), this.context)
  }

  getContext(): OclContext {
    return this.context
  }

  lookup(name: string): unknown {
    if (this.bindings.has(name)) {
      return this.bindings.get(name)
    }
    if (this.parent) {
      return this.parent.lookup(name)
    }
    return undefined
  }

  contains(name: string): boolean {
    if (this.bindings.has(name)) {
      return true
    }
    if (this.parent) {
      return this.parent.contains(name)
    }
    return false
  }
}
