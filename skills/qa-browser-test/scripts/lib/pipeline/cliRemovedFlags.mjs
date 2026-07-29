// skills/qa-browser-test/scripts/lib/pipeline/cliRemovedFlags.mjs
// The flags that were removed but must still fail LOUDLY rather than be ignored, split
// out of pipeline/cliArgs.mjs's parseArgs under the qa-browser-test size ratchet.
//
// Unknown flags are silently ignored by the parser, which is exactly why these need
// their own branch: a caller still passing `--env-url` would otherwise have its env
// config dropped on the floor and run against the wrong environment.

// flag -> the operator-facing explanation. `--findings-count` differs from the other
// three in consuming its value first; that is unobservable through process.exit, but it
// is preserved verbatim rather than tidied away.
const REMOVED = {
  '--env-url': 'multi-env',
  '--user': 'multi-env',
  '--credentials': 'multi-env',
  '--findings-count': 'per-unit',
}

/** Pure: does this flag name a removed option? */
export function isRemovedFlag(flag) {
  return Object.hasOwn(REMOVED, flag)
}

/** Pure: whether the removed flag consumes its value before the process exits. */
export function removedFlagTakesValue(flag) {
  return REMOVED[flag] === 'per-unit'
}

/**
 * I/O: report and exit 2. Never returns. The messages are byte-identical to the ones
 * runStageWriteObjectMeta.test.mjs asserts at the process boundary.
 */
export function exitOnRemovedFlag(flag) {
  if (REMOVED[flag] === 'per-unit') {
    console.error(`runStage.mjs: --findings-count was removed in the per-unit rework. Findings are computed automatically by write-object-meta.`)
  } else {
    console.error(`runStage.mjs: ${flag} was removed in the multi-env refactor. Callers must pass env config via QA_BROWSER_ENVS_JSON (set by run.sh via envParserCli.mjs).`)
  }
  process.exit(2)
}
