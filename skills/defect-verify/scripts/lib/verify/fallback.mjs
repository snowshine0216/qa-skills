// `fallback [--json]` (V2.3): read-only, the fallback toggle as triage reads it (env + .env), so the orchestrator
// knows before dispatching the inclusion agents whether to add FALLBACK_SLOT=<slot> (Auto batch step 2).
// { enabled, slot }: slot is null while the fallback is off, so there is nothing to pass.
import { fallbackEnabledOf, fallbackSlotOf } from './triage.mjs'

export const FALLBACK_USAGE = 'Usage: verify.mjs fallback [--json]'

export const runFallback = async (args, deps) => {
  if (args.some((a) => a !== '--json')) return { code: 1, stdout: '', stderr: `${FALLBACK_USAGE}\n` }
  const enabled = fallbackEnabledOf(deps.env)
  const slot = enabled ? fallbackSlotOf(deps.env) : null
  const stdout = args.includes('--json')
    ? JSON.stringify({ enabled, slot }) + '\n'
    : (enabled ? `fallback on: FALLBACK_SLOT=${slot}\n` : 'fallback off\n')
  return { code: 0, stdout, stderr: '' }
}
