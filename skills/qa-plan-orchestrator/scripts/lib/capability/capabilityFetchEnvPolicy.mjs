// Batch 2B split of ensureCapabilityEvidence.mjs: the fetch-enable policy and
// env parsing for the capability-fetch lane. Item 4 (2026-07-17-capability-
// evidence-acquisition/plan.md) inverted the old opt-in default — the lane is
// now ON by default, so a `required` decision with no local article actually
// researches one instead of dying inert at CAPABILITY_FETCH gates forever.
// The burden sits on tests/evals to opt OUT explicitly, which is where it
// belongs — production runs and the CLI must not depend on an operator
// remembering a flag.
//
// The opt-out predicate is FAIL-SAFE, because the two error directions are
// not symmetric. A failed opt-IN was merely inert (degrades cleanly to
// ensureCapabilityEvidence's `unreachable` stage); a failed opt-OUT is a live
// network call plus a real credential read. So every plausible "off" token
// disables, and anything unrecognized THROWS rather than defaulting to live:
//
//   unset (undefined)              -> ENABLED  (the flip's whole purpose)
//   0 false no off n, '', blank    -> DISABLED (case-insensitive, trimmed)
//   1 true yes on y                -> ENABLED
//   anything else                  -> THROWS   (a typo must be loud)
//
// The empty-string case is load-bearing, not pedantry: dotenv turns a bare
// `FQPO_ENABLE_CAPABILITY_FETCH=` line into '', and this repo genuinely uses
// .env (TAVILY_API_KEY, JIRA_*, FEISHU_*). Treating '' as ENABLED silently
// armed live fetching AND real credential reads, slipping past
// test-setup/capability-fetch-isolation.mjs too (its `=== undefined` check
// does not normalize ''). Likewise 'no': an earlier revision of this repo's
// own test suite used 'no' to mean "off", so anything but disabling on it is
// a reclassification of a known-off token into a live one.
import { spawnSync } from 'node:child_process'
import { resolveConfluenceReadConfig } from '../../../../../lib/confluence/read-config.mjs'

const FETCH_DISABLING_VALUES = new Set(['0', 'false', 'no', 'off', 'n', ''])
const FETCH_ENABLING_VALUES = new Set(['1', 'true', 'yes', 'on', 'y'])

function isCapabilityFetchDisabled(env) {
  const raw = env.FQPO_ENABLE_CAPABILITY_FETCH
  if (raw === undefined || raw === null) return false // unset -> enabled (default-on)
  const value = String(raw).trim().toLowerCase()
  if (FETCH_DISABLING_VALUES.has(value)) return true
  if (FETCH_ENABLING_VALUES.has(value)) return false
  throw new Error(
    `FQPO_ENABLE_CAPABILITY_FETCH: unrecognized value ${JSON.stringify(String(raw))}. ` +
    `Accepted (case-insensitive): 0 | false | no | off | n | "" to DISABLE the capability-fetch lane, ` +
    `or 1 | true | yes | on | y to ENABLE it. Unset means ENABLED. ` +
    `Refusing to guess — an unrecognized value must never silently resolve to live network + real credentials.`,
  )
}

export function resolveCapabilityFetchExecFile(env = process.env) {
  return isCapabilityFetchDisabled(env) ? undefined : spawnSync
}

// I/O edge, and the exact counterpart of resolveCapabilityFetchExecFile above
// — same flag, same default-on/explicit-opt-out posture, for the same
// reason. Reading REAL Confluence credentials (env/.env tuple, then
// ~/.confluence-cli/config.json — which this repo's dev machines commonly
// have) is I/O, so it belongs here at the entry-point edge, never inside
// `runCapabilityFetch`, which takes config as pure data.
//
// This resolver MUST stay coupled to the exact same flag/predicate as
// resolveCapabilityFetchExecFile — the controller addendum to Task 4 is
// explicit that decoupling them (a separate "confluence on/off" flag) would
// permit an incoherent "subprocess on / Confluence off" state, which is
// precisely what caused a production bug where Confluence discovery could
// never run at all. Do not DRY this apart from the execFile resolver by
// giving it an independent gate.
//
// Returns null when opted out or when no complete credential tuple exists
// (the latter is runConfluenceAdapter's clean `error` attempt). The ONE case
// that does throw is an unrecognized FQPO_ENABLE_CAPABILITY_FETCH value,
// which propagates out of isCapabilityFetchDisabled deliberately: the
// try/catch below is scoped to the credential LOOKUP only, so a config typo
// stays loud instead of being swallowed into a silent "no credentials" null.
export function resolveCapabilityFetchConfluenceConfig(env = process.env) {
  if (isCapabilityFetchDisabled(env)) return null
  try {
    return resolveConfluenceReadConfig({ envConfig: env })
  } catch {
    return null
  }
}
