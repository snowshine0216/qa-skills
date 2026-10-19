import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { captureExecutionAuthenticationSource } from './executionAuthenticationSource.mjs'

const fingerprint = (input) => createHash('sha256').update(canonicalLeanJson(input)).digest('hex')
const stale = () => Object.assign(new Error('EXECUTION_AUTHENTICATION_STALE: selection or account policy changed during authentication'),
  { code: 'EXECUTION_AUTHENTICATION_STALE' })

// Private unwind signal: the outermost execution owner must release its lifecycle
// claim before performing browser effects. Nested classic -> v3 shares this boundary.
const AUTHENTICATION_EFFECT = Symbol('execution-authentication-effect')
const authenticationEffect = (identity, perform, validateSource) => Object.assign(
  new Error('EXECUTION_AUTHENTICATION_EFFECT_REQUIRED'),
  { [AUTHENTICATION_EFFECT]: true, identity, perform, validateSource },
)

export async function executionAuthentication(boundary, input, authenticate, selectionIdentity) {
  if (!boundary) return authenticate(input)
  const identity = fingerprint({ input, selectionIdentity })
  const source = await captureExecutionAuthenticationSource(input.runDir)
  return boundary(identity, () => authenticate(input), async () => {
    // Revalidate fixture visibility, required identities, active reservations and
    // recovery fences without repeating login or creating another auth claim.
    const { prepareLaneAuthentication } = await import('../browser-session/ensureLanesAuthedPreparation.mjs')
    await prepareLaneAuthentication(input)
  }, async () => {
    if (source !== await captureExecutionAuthenticationSource(input.runDir)) throw stale()
  })
}

async function reloadState(state, runDir) {
  const task = await readJson(state.taskPath ?? join(runDir, 'task.json'), null)
  const run = await readJson(state.runPath ?? join(runDir, 'run.json'), null)
  if (!task || !run) throw stale()
  return { ...state, task, run }
}

// Called only inside the new lifecycle claim, never before waiting for its lock.
export const currentExecutionState = (state, opts) => opts.readExecutionState?.() ?? state

export async function runWithExecutionAuthentication(state, opts, operation) {
  if (opts.executionAuthentication) return operation(state, opts)
  const request = async (identity, perform, _revalidate, validateSource) => {
    throw authenticationEffect(identity, perform, validateSource)
  }
  try {
    return await operation(state, { ...opts, executionAuthentication: request })
  } catch (effect) {
    if (!effect?.[AUTHENTICATION_EFFECT]) throw effect
    if (opts.dispatchAdvanceClaim) {
      throw new Error('LIFECYCLE_EFFECT_SPLIT_REQUIRED: caller-held lock cannot span authentication')
    }
    const result = await effect.perform()
    const receipt = async (identity, _perform, revalidate) => {
      if (identity !== effect.identity) throw stale()
      await revalidate()
      return result
    }
    return operation(state, { ...opts, executionAuthentication: receipt,
      readExecutionState: async () => {
        await effect.validateSource()
        return reloadState(state, opts.runDir)
      } })
  }
}
