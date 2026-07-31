// skills/qa-browser-test/scripts/lib/browser-session/captureFindingCommand.mjs
// PURE prompt text: the ONE way a dispatched unit calls `capture-finding` and proves it
// worked. Three blocks taught this command — the Preflight preamble (every unit, every
// stage), findingsCaptureBlock and staleCorrectionBlock (Stage 6) — and all three taught a
// BARE call whose result nothing looked at.
//
// WHY THE ASSERTION. `capture-finding` is the only thing that makes a finding durable, and
// it fails for reasons a unit can neither predict nor repair: the payload misses a schema
// key, the finding file is unreadable, the run's binding is stale. A unit that does not look
// at the answer reports `status: pass` while every durable observation it made was dropped.
// That is not hypothetical: the sixth pass's own probe captured ZERO findings and nobody
// noticed until afterwards.
//
// WHY IT ASSERTS THE EFFECT, NOT THE EXIT CODE. This skill has a measured family of commands
// that fail and still exit 0 — a refused `screenshot --filename`, `cd ""`, `open
// --no-headless` — and the standing answer is `test -f`: check what the command was supposed
// to DO. `capture-finding` happens to exit 2 today, but the same reasoning that produced
// `test -f` after every capture produces `grep -q '"stored":true'` here, and it additionally
// survives a future `{"ok":false}` that forgets to set an exit code.
//
// AND WHY IT REDIRECTS. `cmd | tail -3` reports TAIL's status, not the command's; a piped
// capture therefore reads as success unconditionally. The output still has to be READABLE —
// `error_code` is the entire diagnosis — so it goes to a file the failure branch cats, not
// to a pipe and not to /dev/null.
//
// NOT A SECOND `begin`. Stage 1 opens the run (pipeline/initStage.mjs → beginStrategyTestRun,
// which throws on all four child-failure modes), and every stage that builds a unit prompt
// re-asserts `status === active` through assertStrategyTestRunUsable before the prompt
// exists. A unit calling `begin` would either collide with that run or open a SECOND store
// that knowledge_save never finalizes; and teaching `capture-finding` to self-begin would
// erase RUN_NOT_ACTIVE, which is the one signal lib/strategy-test/runBinding.mjs exists to
// keep loud — treating it as "nothing to do" is precisely how BCIN-8194 recorded nothing for
// days. So the fix is to look at the answer, not to manufacture a run.

/**
 * The literal a failed capture prints. Greppable on purpose: it is what a reader scans a
 * unit transcript for, and what a unit is told to quote into `observations[]`.
 */
export const CAPTURE_FAILURE_MARKER = 'FINDING NOT STORED'

/**
 * Pure: the two bash lines that capture a finding and prove it landed.
 *
 * `<findingPath>.out` rather than a fixed name: `findingPath` is already the unit's private
 * attempt scratch dir under parallel lanes (unitPromptBlocks.findingFilePath), so deriving
 * the transcript from it keeps concurrent units off each other's files for free.
 */
export function captureFindingCommand({ runDir, findingPath } = {}) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    throw new Error('captureFindingCommand: runDir must be a non-empty string')
  }
  if (typeof findingPath !== 'string' || findingPath.length === 0) {
    throw new Error('captureFindingCommand: findingPath must be a non-empty string')
  }
  return `bin/strategy-test-run capture-finding "${runDir}" --from-file ${findingPath} --json > ${findingPath}.out 2>&1
grep -q '"stored":true' ${findingPath}.out || { echo "${CAPTURE_FAILURE_MARKER}"; cat ${findingPath}.out; }`
}

/**
 * Pure: what the marker means and what the unit owes when it fires.
 *
 * Rendered once per prompt, beside the first capture recipe — the stale-correction block
 * repeats the command but not this, because a second copy of the same paragraph is prompt
 * bulk that teaches nothing new.
 */
export function captureFindingContract() {
  return `\`${CAPTURE_FAILURE_MARKER}\` means the finding was DROPPED — it is nowhere on disk, and
your scenario status says nothing about it. When it fires:

- **Do not retry the capture**, and **do NOT run \`strategy-test-run begin\`.** The run you
  capture into is opened once by Stage 1 before any unit is dispatched. Beginning one here
  would open a second store that nothing finalizes, and repeating a call whose run binding is
  broken cannot heal it — the repair is the orchestrator's \`strategy-test-run rebind\`.
- **Say so in your result.** Add the finding's own \`finding\` and \`why\` text to
  \`observations[]\`, plus one entry reading \`${CAPTURE_FAILURE_MARKER}: <the error_code you saw>\`.
  \`observations[]\` is committed with your result, so that is the only place the observation
  survives at all — a unit that stays quiet reports success having recorded nothing.
- **Keep testing.** A capture failure is an instrumentation problem, not a test result: it
  never changes a step's PASS/FAIL and never blocks the scenario.`
}
