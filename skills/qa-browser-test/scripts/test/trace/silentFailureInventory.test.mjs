// B3's backlog gate — the swallowing catches that are STILL there, named.
//
// The plan counted seven sites and B3 converted seven. This file exists because
// a count in a commit message rots and a comment claiming "the rest are fine"
// cannot be checked. It scans for the three shapes the plan named — an
// empty/comment-only catch, `catch { return null }`, and a catch whose whole body
// is a console call — and fails when the set changes.
//
// So a new swallow cannot be added quietly: the author must either convert it or
// record it here WITH A REASON. That is the same idea as schema.mjs's
// `unmeasurable` one level up — the tool says what it cannot yet see, so gaps
// get closed deliberately instead of being mistaken for an absence of them.
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const HERE = dirname(fileURLToPath(import.meta.url))
const LIB = join(HERE, '..', '..', 'lib')
// Every entry is a deliberate decision, not a to-do. `site` is `<path>:<shape>`;
// the count is per file+shape so a second identical swallow in the same file is
// a change this gate reports.
const ACCEPTED = Object.freeze({
  // Pure, and NOT actually silent: classifyLaneOrigin — the only caller — turns
  // the null into an explicit `{ status: 'failed', error: … }` verdict of its
  // own. It also has no runDir, so a trace record here would have nowhere to go.
  'browser-session/ensureLanesAuthedPlan.mjs:RETURN_NULL': 1, // showStatus is a READ-ONLY viewer invoked outside the pipeline
  // (`run.sh --status`). It has no stage and no attempt, and appending records
  // from it would put rows in the trace of a run that is not running — inflating
  // a run's own record every time somebody looks at it.
  'run-context/showStatus.mjs:RETURN_NULL': 1, 'run-context/showStatusInvalidation.mjs:EMPTY_OR_COMMENT_ONLY': 1, // Inside withCommitLock's `finally`. Reaching the trace from here would import
  // stageAttempt -> eventsLogger -> commitLock, a real import cycle the ratchet
  // rejects. Both already console.warn with the errno, which is why these were
  // the two the conversion could most afford to leave.
  'unit-commit/commitLock.mjs:CONSOLE_ONLY': 2, 'unit-commit/commitLock.mjs:RETURN_NULL': 1, // parseCliFailure is a pure validation boundary: arbitrary malformed or
  // non-JSON command output is not a verified capture-failure artifact, so null
  // means "no complete evidence pair" and readCapturePair drops it. A rejected
  // MALFORMED_JSON finding is still retained because the CLI describes that
  // rejection with valid JSON (`ok: false` plus a string `error_code`).
  'unit-commit/captureFailureCommit.mjs:RETURN_NULL': 1, // credentialsSource is answering "can a unit source its credentials from this file?",
  // and for that question an unreadable candidate and a candidate that does not define the
  // names are THE SAME ANSWER: not a source. The false is the measurement, not a swallowed
  // error — the resolver goes on to the next candidate and, if none qualifies, returns
  // `{path: null}`, which buildCredentialsBlock renders as an explicit "no .env was found, // report blocked" section rather than a silently missing one. Throwing instead would fail
  // prompt construction (and so the whole dispatch) over an unreadable stray dotfile.
  'browser-session/credentialsSource.mjs:RETURN_NULL': 1, // Cancellation authority is a fail-closed measurement: unreadable, stale, or
  // mismatched dispatch/termination/budget input becomes null; commit emits typed
  // EXPLORATION_TERMINATION_AUTHORITY_INVALID and leaves reservation outstanding.
  'execution-control/auxiliaryUsage.mjs:RETURN_NULL': 1, // Settled recovery is fail-closed: null means pointer/result/terminal/settlement
  // authority is incomplete; commit rethrows its identity failure without mutation.
  // terminalCharge validates terminal evidence; on uncertainty inspectReservation
  // charges the full reserved seconds and rejects any mismatch with a prior settlement.
  'execution-control/auxiliaryBudget.mjs:RETURN_NULL': 1,
  'execution-control/auxiliaryTerminalLifecycle.mjs:RETURN_NULL': 1, // Confirmation evidence is untrusted: missing/unreadable/redirected files and
  // invalid JSON become null. Callers convert both sites to false validation, // expired/inconclusive disposition, and typed BEHAVIORAL_* failures.
  'exploration/behavioralConfirmationEvidence.mjs:RETURN_NULL': 2, // The trace's own never-throw boundary. Instrumentation that failed the run it
  // observes is the one outcome this whole layer is not allowed to produce, so
  // these catches ARE the contract rather than a lapse in it.
  'trace/stageAttempt.mjs:RETURN_NULL': 1, // llmSweep is the same boundary, one layer out.
  //
  // CONSOLE_ONLY is the module's outer guard: the sweep runs inside the stage
  // close, so a throw here would take a stage down over a bookkeeping read. It
  // warns with the same `WARN [run-trace]` prefix the writer uses, so a lost sweep
  // reads identically to a lost trace write in the persisted stage log.
  //
  // RETURN_NULL is readIfPresent, and the null is the MEASUREMENT rather than a
  // swallowed error: "the output is not on disk" is exactly what the sweep is
  // asking, and it turns that null into a `failed` lifecycle with a reason naming
  // the path. Distinguishing ENOENT from EACCES there would change nothing about
  // the record — either way the artifact is not readable at close.
  'trace/llmSweep.mjs:CONSOLE_ONLY': 1, 'trace/llmSweep.mjs:RETURN_NULL': 1, // observedIo's outer guard, the same boundary again: these rows are appended
  // from inside commit and report paths, and a throw would fail a unit commit over
  // a bookkeeping write. Its inner `inspect` catch is not counted by the scanner
  // because it returns a measurement object rather than a bare null — `present:
  // false, bytes: null` IS the finding there, not a swallowed error.
  'trace/observedIo.mjs:CONSOLE_ONLY': 1, // usagePromptLookup's readTextOrNull / readdirSync miss feeds parseJsonOrSymbol,
  // which converts the null into an explicit `{ ok: false, reason: 'missing' }`
  // its caller reports. The null is the measurement, not a swallowed error.
  'run-reporting/usagePromptLookup.mjs:RETURN_NULL': 1, // usageModelProvenance's readReceiptFile / readdirSync: an unreadable
  // receipt is the same measurement as missing — the null is the
  // measurement, not a forgotten swallow.
  'run-reporting/usageModelProvenance.mjs:RETURN_NULL': 1, // orchestratorUsage's readMarkdownUsage: an agent output with no usage block is
  // the NORMAL case for most agents, and the run-level `tokens_source` label
  // already reports the resulting coverage as `estimated_backfill`/`mixed`.
  // (Moved here from runUsageAggregator.mjs with the code, under #474 — same
  // single swallow, same reason, new file.)
  'run-reporting/orchestratorUsage.mjs:RETURN_NULL': 1, // sidecarBeside wraps sidecarPathFor: an unsafe label throws rather than
  // naming a path. The null is the measurement — "there is no usage sidecar
  // beside this output" — so resolvePromotedOutput still returns the output
  // without inventing a sidecar path or zeros (A5).
  'run-reporting/promotedOutputResolver.mjs:RETURN_NULL': 1, // usageHarvest's readJsonObject / readStagedSidecar: missing or unreadable
  // staged sidecar JSON is the same measurement as "no Usage". The null is the
  // measurement, not a forgotten swallow — harvest then returns emptyResult()
  // and writes nothing (A5: never invent zeros).
  'run-reporting/usageHarvest.mjs:RETURN_NULL': 2, // objectRecordEnrichment's readResultRecord: unreadable or missing
  // result_path JSON is the same answer as no creator result — mergeObjectRecord
  // then stamps identity_source: 'manifest_only'. The null is the measurement, // not a forgotten swallow (same pattern as usageHarvest). Throwing would fail
  // Stage 8.6 over a missing object result, which S1.2 forbids.
  'run-reporting/objectRecordEnrichment.mjs:RETURN_NULL': 1, // readSidecarDigest: unreadable qa_execution_contract.json is the same
  // measurement as missing — the null is the measurement, not a forgotten
  // swallow. Mode-off already skips the sidecar; an unreadable file must not
  // fail the whole run.
  'coverage-contract/clarificationClosure.mjs:RETURN_NULL': 1, })
function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) walk(path, out)
    else if (entry.name.endsWith('.mjs')) out.push(path)
  }
  return out
}
// Reads one catch block's body by brace balance, starting at the `catch (…) {`.
function catchBody(lines, index, afterBrace) {
  let body = afterBrace
  let depth = 1 + (afterBrace.match(/\{/g) || []).length - (afterBrace.match(/\}/g) || []).length
  let cursor = index
  while (depth > 0 && cursor < lines.length - 1) {
    cursor += 1
    body += `\n${lines[cursor]}`
    depth += (lines[cursor].match(/\{/g) || []).length - (lines[cursor].match(/\}/g) || []).length
  }
  return body.replace(/\}[^}]*$/, '')
}
function shapeOf(body) {
  // Split on `;` as well as newlines: a one-line
  // `catch (e) { console.error(e.message); process.exit(2) }` is TWO statements
  // and the second one is what makes it a loud failure rather than a swallow.
  const statements = body
    .split('\n') .flatMap((line) => line.replace(/\/\/.*$/, '').split(';')) .map((statement) => statement.trim()) .filter(Boolean)
  if (statements.length === 0) return 'EMPTY_OR_COMMENT_ONLY'
  if (statements.length === 1 && /^return null;?$/.test(statements[0])) return 'RETURN_NULL'
  // Console AND NOTHING ELSE, checked statement by statement. A regex over the
  // joined body reads `console.error(err) process.exit(2)` as one console call —
  // and that site is a LOUD failure, not a swallowed one.
  if (statements.every((statement) => statement.startsWith('console.'))) return 'CONSOLE_ONLY'
  return null
}
function scanSwallows() {
  const found = {}
  for (const file of walk(LIB)) {
    const lines = readFileSync(file, 'utf8').split('\n')
    for (let index = 0; index < lines.length; index += 1) {
      const match = /catch\s*(\([^)]*\))?\s*\{(.*)$/.exec(lines[index])
      if (!match) continue
      // A `catch {}` QUOTED IN A COMMENT is not a catch. Several of these
      // modules document the shapes they converted, and counting the prose
      // would make this gate fail on its own explanation.
      if (/\/\/|^\s*\*/.test(lines[index].slice(0, match.index))) continue
      const shape = shapeOf(catchBody(lines, index, match[2]))
      if (!shape) continue
      const key = `${relative(LIB, file)}:${shape}`
      found[key] = (found[key] ?? 0) + 1
    }
  }
  return found
}
describe('silent-failure inventory', () => {
  const found = scanSwallows()
  it('the scanner finds something (a scanner that matches nothing proves nothing)', () => {
    expect(Object.keys(found).length).toBeGreaterThan(0)
  })
  it('every remaining swallowing catch is one that was accepted on purpose', () => {
    const unaccepted = Object.keys(found).filter((key) => !Object.hasOwn(ACCEPTED, key)).sort()
    expect(unaccepted, 'new swallowed failure(s) — convert them or record them in ACCEPTED with a reason').toEqual([])
  })
  it('no accepted entry has quietly multiplied', () => {
    for (const [key, count] of Object.entries(ACCEPTED)) {
      expect(found[key] ?? 0, `${key} changed count`).toBe(count)
    }
  })
  // The converted seven, named. If one of them regresses to a swallow, the
  // previous test catches it; this one catches the opposite mistake — an entry
  // added to ACCEPTED for a site the conversion was supposed to cover.
  it('none of the seven converted sites is back in the accepted list', () => {
    for (const path of [ 'browser-session/sharedSession.mjs', 'unit-commit/unitContainer.mjs', 'unit-commit/commitUnitEvents.mjs', 'run-reporting/depClassifierUsageBackfill.mjs', ]) {
      expect(Object.keys(ACCEPTED).filter((key) => key.startsWith(`${path}:`))).toEqual([])
    }
  })
})
