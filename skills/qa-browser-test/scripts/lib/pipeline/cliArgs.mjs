// skills/qa-browser-test/scripts/lib/pipeline/cliArgs.mjs
// Slice 8 (Task 13) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/) relocated the CLI-argument
// parser here verbatim from runStage.mjs. parseArgs has since been decomposed on its
// own terms under the qa-browser-test size ratchet, across three collaborators:
// cliPositionals (the verbs that take a leading argument), cliFlagTable (the flag ->
// option mapping and its coercions) and cliRemovedFlags (the options that must still
// fail loudly). What is left here is the order in which they are applied, characterized
// by test/pipeline/cliArgs.test.mjs.

import { readLeadingPositional } from './cliPositionals.mjs'
import { valueFlagFor, valuelessFlagFor } from './cliFlagTable.mjs'
import { isRemovedFlag, removedFlagTakesValue, exitOnRemovedFlag } from './cliRemovedFlags.mjs'
import { parseProfileFlags } from '../environment/profileCli.mjs'

// Parse CLI args
export function parseArgs(argv) {
  const [stage, runDir, ...rest] = argv
  const opts = { stage, runDir }
  const profiles = parseProfileFlags(rest)
  if (profiles.cliDefault || Object.keys(profiles.overrides).length || Object.keys(profiles.supporting).length) {
    opts.profiles = profiles
  }

  // A verb's leading positional is claimed before the flag loop, so `--unit-id` given
  // as a flag still wins over the positional of the same name.
  const positional = readLeadingPositional(stage, rest)
  if (positional) opts[positional.key] = positional.value

  for (let i = positional ? 1 : 0; i < rest.length; i += 1) {
    const flag = rest[i]
    if (isRemovedFlag(flag)) {
      if (removedFlagTakesValue(flag)) i += 1 // consume value
      exitOnRemovedFlag(flag) // never returns
      continue // unreachable in production; keeps the branch closed if exit is stubbed
    }
    const valueless = valuelessFlagFor(flag)
    if (valueless) { opts[valueless] = true; continue }
    const spec = valueFlagFor(flag)
    // Anything else is ignored outright — no throw, no usage error. The parser is
    // deliberately permissive; the sub-command handlers own validation.
    if (spec) opts[spec.key] = spec.coerce(rest[++i])
  }

  // Also read from env vars (set by run.sh)
  if (!opts.scenarioFilter && process.env.SCENARIO_FILTER) { opts.scenarioFilter = process.env.SCENARIO_FILTER }
  return opts
}
