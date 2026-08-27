import { withNamedRunLock } from '../unit-commit/commitLock.mjs'
import { resolve } from 'node:path'

const DISPATCH_ADVANCE_LOCK = '.dispatch-advance.lock'
const claims = new WeakMap()
const aggregateClaims = new WeakMap()

function invalidClaim() {
  const error = new Error('DISPATCH_ADVANCE_CLAIM_INVALID: claim is inactive or belongs to another run')
  error.code = 'DISPATCH_ADVANCE_CLAIM_INVALID'
  return error
}

export function withDispatchAdvanceLock(runDir, advance, options = {}) {
  const canonicalRunDir = resolve(runDir)
  return withNamedRunLock(canonicalRunDir, DISPATCH_ADVANCE_LOCK, async () => {
    const claim = Object.freeze({ kind: 'dispatch-advance-claim' })
    const state = { active: true, runDir: canonicalRunDir }
    claims.set(claim, state)
    try {
      return await advance(claim)
    } finally {
      state.active = false
    }
  }, { ...options, preserveLiveOwner: true })
}

export function underDispatchAdvanceLock(runDir, claim, operation) {
  if (claim !== undefined) {
    const state = claims.get(claim)
    if (!state?.active || state.runDir !== resolve(runDir)) throw invalidClaim()
    return operation(claim)
  }
  return withDispatchAdvanceLock(runDir, operation)
}

export async function dispatchAggregateForClaim(runDir, claim, cached, compute) {
  const state = claims.get(claim)
  if (!state?.active || state.runDir !== resolve(runDir)) throw invalidClaim()
  if (cached && aggregateClaims.get(cached) === claim) return cached
  const aggregate = await compute()
  if (aggregate && typeof aggregate === 'object') aggregateClaims.set(aggregate, claim)
  return aggregate
}
