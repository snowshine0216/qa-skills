// Pure: assert a spawn manifest's declared env requirements are satisfied BEFORE
// any unit is dispatched.
//
// Why this exists: unit prompts reference credentials as shell vars
// ($QA_LIBRARY_DEFAULT_USER / $QA_LIBRARY_DEFAULT_PASS) and sessionBootstrap.mjs
// guards them with `: "${VAR:?...}"`. That guard fires INSIDE the subagent — after
// a lane, a browser, and a login attempt have already been paid for, once per unit,
// with nothing telling the orchestrator why. Worse, a lane that finds a credential
// missing is free to improvise. Checking the declared requirements up front turns
// that into one deterministic failure before the first dispatch.
//
// Credentials are declared BY NAME (`requires_env`), never by value: the manifest is
// serialized into the run dir, and the value is already delivered to subagents by
// process-env inheritance from run.sh's mktemp/trap-scoped exports.

// Pure: the union of every `requires_env` name declared across a manifest's requests.
//
// Array.isArray, not a bare `?? []`: a string `requires_env` would otherwise iterate
// per CHARACTER and assert on env vars named "Q", "A", … — a nonsense requirement
// that fails a valid dispatch. Anything that is not an array of names declares
// nothing, which `assertRequiredEnv` reports rather than passing over in silence.
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'

export function collectRequiredEnv(manifest) {
  const requests = Array.isArray(manifest?.requests) ? manifest.requests : []
  const names = new Set()
  for (const req of requests) {
    const declared = dispatchOf(req).requires_env
    if (!Array.isArray(declared)) continue
    for (const name of declared) {
      if (typeof name === 'string' && name.length > 0) names.add(name)
    }
  }
  return [...names].sort()
}

// Pure: a var that is present but blank is as useless as one that is absent — a
// blank password reaches the login form and burns an attempt against a shared
// account that locks after ~5 failures.
function isSatisfied(value) {
  return typeof value === 'string' && value.trim().length > 0
}

// Throws naming EVERY unsatisfied var at once — reporting them one per run would
// cost one full dispatch cycle per missing var. Names only: never echo a value,
// since this message reaches logs.
export function assertRequiredEnv(manifest, env) {
  const missing = collectRequiredEnv(manifest).filter((name) => !isSatisfied(env?.[name]))
  if (missing.length === 0) return
  throw new Error(
    `Missing required env for dispatch: ${missing.join(', ')}. ` +
    `Every unit prompt in this manifest references them, so dispatching would spin up a lane ` +
    `and a browser only to fail inside the subagent. Set them (see reference/cli-flags.md) and re-run.`,
  )
}
