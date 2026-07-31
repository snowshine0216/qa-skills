// I/O: turn every captured raw patch into a first-class ledger row.
//
// The run-dir walk already descends into `context/`, so patches appear in the
// dashboard's artifact panel the moment they exist — as `undeclared` rows. That
// is the weakest possible showing for the artifact the whole of step 5 exists
// to produce: an undeclared row says "something was found here", where a
// declared one says "this phase produced this, and here is its size and hash".
//
// The index is declared statically in phaseDeclaredIo (it is written on every
// github run, including an empty one, so declaring it can never manufacture a
// missing_declared_artifact). The PARTS cannot be — how many there are, and
// what they are called, is knowable only after the capture. So they are emitted
// here, at the phase's own write boundary, as `declared: false, present: true`:
// this phase wrote them, and nothing promised in advance that it would.
//
// Best-effort throughout. A lost trace record must never turn a real
// PHASE_1_COMPLETE into a phase-1 halt — the same rule
// reconcileEvidenceStateArtifacts follows two functions away in
// postValidatePhase1.
import { readdir, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { buildIoRecord } from '../../../../../lib/run-trace/events.mjs'
import { resolveTraceAttempt } from '../workflowState/phaseLifecycle.mjs'

/** Pure: the directory one feature's raw patches live in, relative to the run. */
export const rawDiffDirName = (featureId) => `github_raw_diff_${featureId}`

/** Pure: sorted `.patch` names, so `part01` precedes `part02` in the ledger. */
export function orderPatchNames(names) {
  return (names ?? []).filter((name) => name.endsWith('.patch')).sort()
}

const tableCells = (line) => line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((cell) => cell.trim())
const isRule = (line) => /^\s*\|?\s*:?-{2,}/.test(line) && !/[A-Za-z]/.test(line)

// Pure: the first column of every body row of every markdown table, which for
// both the traceability table and the index is the change id.
function firstColumnValues(markdown) {
  const values = []
  const lines = String(markdown ?? '').split('\n')
  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i].includes('|') || !isRule(lines[i])) continue
    for (let j = i + 1; j < lines.length && lines[j].includes('|'); j += 1) {
      const cell = tableCells(lines[j])[0]
      if (cell) values.push(cell)
    }
  }
  return values
}

const EMPTY_MARKERS = ['_no matching changes found_', '_no raw diffs captured_']

/**
 * Pure: does the raw-diff index actually connect the traceability table to
 * files on disk? Returns the failures, in the order a reader would want them.
 *
 * The three ways this contract breaks, each named separately, because the fix
 * differs: a change with no patch (the capture was skipped), an index row
 * naming a file that is not there (the write failed or the name drifted), and a
 * patch on disk no index row mentions (a part nobody can find their way to).
 */
export function reconcileRawDiffIndex({ traceabilityText = '', indexText = '', patchNames = [] } = {}) {
  const empty = EMPTY_MARKERS.some((marker) => String(traceabilityText).includes(marker))
  const changeIds = empty ? [] : [...new Set(firstColumnValues(traceabilityText))]
  const indexRows = [...new Set(firstColumnValues(indexText))]
  const names = orderPatchNames(patchNames)
  const failures = []
  for (const changeId of changeIds) {
    if (!indexRows.includes(changeId)) {
      failures.push(`change ${changeId} has a traceability row but no raw-diff index row — its patch was never captured`)
    } else if (!names.some((name) => name.startsWith(`${changeId}.`))) {
      failures.push(`change ${changeId} is indexed but no ${changeId}.patch (or .partNN.patch) is on disk`)
    }
  }
  for (const name of names) {
    const changeId = name.replace(/\.part\d+\.patch$/, '').replace(/\.patch$/, '')
    if (!indexRows.includes(changeId)) {
      failures.push(`patch ${name} is on disk but no index row names ${changeId} — a reader cannot get from a change to this file`)
    }
  }
  return { failures, changeIds, indexRows, patchNames: names }
}

async function inspect(path) {
  const [size, hash] = await Promise.all([
    stat(path).then((info) => info.size).catch(() => null),
    readFile(path).then((buf) => createHash('sha256').update(buf).digest('hex')).catch(() => null),
  ])
  return { bytes: size, sha256: hash }
}

/**
 * I/O: one `io` record per captured `.patch`. Returns the paths recorded, so a
 * caller (and a test) can see what it did without re-reading the trace.
 *
 * Never throws.
 */
export async function recordRawDiffArtifacts({ runDir, featureId, phaseId = 'phase1' }) {
  const dir = join(runDir, 'context', rawDiffDirName(featureId))
  let names
  try {
    names = orderPatchNames(await readdir(dir))
  } catch {
    return []
  }
  if (names.length === 0) return []

  const recorded = []
  try {
    const attempt = await resolveTraceAttempt(runDir, phaseId)
    for (const name of names) {
      const path = join(dir, name)
      const { bytes, sha256 } = await inspect(path)
      await appendTrace(runDir, buildIoRecord({
        stage: phaseId,
        attempt,
        timestamp: nowIso(),
        direction: 'out',
        path,
        // Not declared: the part COUNT is only knowable after the capture, so
        // nothing promised this exact file in advance. It is still this
        // phase's output, and the ledger now says so.
        declared: false,
        present: bytes !== null,
        bytes,
        sha256,
      }))
      recorded.push(path)
    }
  } catch (error) {
    console.warn(`[phase1] raw-diff ledger rows not written (${error?.message || error})`)
  }
  return recorded
}

/**
 * Pure: check 3.7's recall comparison — which of a golden change set a later
 * run's traceability table failed to rediscover.
 *
 * RECALL, not equality. Extras are reported but are not a miss: the golden set
 * comes from the 2026-07-28 pilot, whose key expansion searched child DEFECTS
 * and not child STORIES, so a run built on the widened key set can legitimately
 * find changes the pilot never looked for. Only a DROP is a regression.
 *
 * `mode: 'backtest'` compares a run made under an `--as-of` cutoff, where the
 * change set legitimately SHRINKS: ids the pilot reached only through a key
 * created after the replay date are unreachable by design. Two things change,
 * and the second is the point of doing this rather than just relaxing the
 * check —
 *
 *   1. `excludedChangeIds` are removed from the golden set, so their absence is
 *      no longer a false recall regression.
 *   2. Finding one of them is a FAILURE, reported as `leaked`. In live mode an
 *      unexpected id means a wider search; under a cutoff it means the
 *      exclusion did not hold, and the run's whole baseline is contaminated.
 *
 * The live-mode golden fixture is never edited to match a backtest — it is the
 * record of what the pilot actually found. The backtest variant is a separate
 * fixture derived from the pilot's own traceability table.
 */
export function compareChangeSetRecall({ goldenChangeIds = [], traceabilityText = '', mode = 'live', excludedChangeIds = [] } = {}) {
  const found = new Set(firstColumnValues(traceabilityText))
  const backtest = mode === 'backtest'
  const excluded = new Set(backtest ? excludedChangeIds : [])
  const golden = [...new Set(goldenChangeIds)].filter((id) => !excluded.has(id))
  const missing = golden.filter((id) => !found.has(id))
  const leaked = [...excluded].filter((id) => found.has(id))
  const extra = [...found].filter((id) => !golden.includes(id) && !excluded.has(id) && /^(PR|COMMIT)-/i.test(id))
  return {
    ok: missing.length === 0 && leaked.length === 0,
    missing,
    extra,
    leaked,
    mode: backtest ? 'backtest' : 'live',
    goldenCount: golden.length,
    foundCount: found.size,
  }
}
