// skills/qa-browser-test/scripts/lib/pipeline/cliPositionals.mjs
// The sub-command verbs that take a positional argument before their flags, split out
// of pipeline/cliArgs.mjs's parseArgs under the qa-browser-test size ratchet. Pure.

// Which option name each verb's leading positional lands under. Two verbs share
// `unitId` — mark-object-dispatched and mark-scenario-dispatched name the same thing.
const POSITIONAL_KEYS = {
  'write-meta': 'scenarioId',
  'write-object-meta': 'objectName',
  'update-meta': 'metaId',
  'mark-object-dispatched': 'unitId',
  'mark-scenario-dispatched': 'unitId',
  'write-standalone-usage': 'fileId',
}

/**
 * Pure: `{ key, value }` for a verb that claims its first argument, or null.
 *
 * `Object.hasOwn` is load-bearing, not defensive style — the same reason
 * stageHandlerFor uses it (#446). POSITIONAL_KEYS is an object literal and inherits
 * Object.prototype, so a bare lookup answers `constructor`, `toString`, `valueOf` and
 * `hasOwnProperty` with an inherited value. `stage` is raw operator input, so
 * `runStage.mjs constructor <dir> foo` would otherwise claim `foo` under a key named
 * by a function. It is pinned by cliArgs.test.mjs's C4 rather than left implicit.
 *
 * A token that looks like a flag is never claimed: a verb invoked with flags only must
 * not swallow the first one as its positional.
 */
export function readLeadingPositional(stage, rest) {
  if (!Object.hasOwn(POSITIONAL_KEYS, stage)) return null
  if (rest.length === 0 || rest[0].startsWith('--')) return null
  return { key: POSITIONAL_KEYS[stage], value: rest[0] }
}
