/**
 * Singleton sentinel for OCL's 'invalid' value (the sole instance of OclInvalid type).
 * Represents evaluation errors in OCL expressions.
 */
export const OclInvalid = Object.freeze({
  toString() { return 'OclInvalid' },
  [Symbol.toPrimitive]() { return 'OclInvalid' },
})

export type OclInvalidType = typeof OclInvalid
