// The I/O boundary under the cross-run index: real temp dirs, real files.
//
// The index enumerates RUN DIRECTORIES and joins each to its durable record.
// Two sources, deliberately:
//
//   run tree        the authority on what exists right now, including runs no
//                   report has ever been generated for. Enumerated by directory
//                   listing, never through `latest` — that pointer is written
//                   only on finalize, so following it hides every mid-flight and
//                   abandoned run, which are the ones worth seeing.
//   durable record  the authority on the reduced facts (gate verdict, metrics),
//                   because it was produced by each skill's own pipeline.
//
// STATUS IS DERIVED LIVE, not read from the record: a durable record stamped
// last week would still claim `in_progress` for a run that has since gone quiet.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { UNKNOWN_FINGERPRINT, provenanceFingerprint } from '../digest.mjs'
import { collectIndexRows } from '../indexIo.mjs'

// collectIndexRows returns { rows, walkErrors } — the pair exists so a directory
// the walk could not read is REPORTED rather than read as an empty tree. Tests
// that only care about the rows go through this.
const collectIndexRows_rows = (options) => collectIndexRows(options).rows

const SKILL = 'qa-plan-orchestrator'
const FEATURE = 'BCIN-8194'
const NOW = '2026-07-29T00:00:00.000Z'
const SHA = '46e934bb11535ae2097b86a074fb5b74369cdec5'

let root

const runDirFor = (runId, { skill = SKILL, feature = FEATURE } = {}) =>
  join(root, 'output', skill, feature, 'runs', runId)

function seedRun(runId, run, { trace = '', skill = SKILL, feature = FEATURE } = {}) {
  const dir = runDirFor(runId, { skill, feature })
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'run.json'), JSON.stringify(run), 'utf8')
  if (trace) writeFileSync(join(dir, 'trace.jsonl'), trace, 'utf8')
  return dir
}

function seedDurableText(runId, text, { skill = SKILL, feature = FEATURE } = {}) {
  const dir = join(root, 'runs', skill, feature)
  mkdirSync(dir, { recursive: true })
  const path = join(dir, `${runId}.json`)
  writeFileSync(path, text, 'utf8')
  return path
}

const seedDurable = (runId, report, options = {}) => seedDurableText(runId, JSON.stringify(report), options)

const durableReport = (runId, overrides = {}) => ({
  run: {
    skill: SKILL, feature: FEATURE, run_id: runId, status: 'finalized',
    fingerprint: 'bbbbbbbbbbbb',
    provenance: { version_at_start: '0.15.56.0', git_sha: SHA, feature_type: 'parity-port', version_drifted: true },
  },
  completeness: { verdict: 'fail', violations: [{ type: 'untraced_stage' }, { type: 'untraced_stage' }] },
  metrics: { stages_ran: { value: 14, measurable: true, reason: null } },
  ...overrides,
})

const write = (runId) => ({
  run_key: runId.slice(-8),
  started_at: '2026-07-28T03:40:41.000Z',
  finalized_at: '2026-07-28T11:45:02.553Z',
  version_at_start: '0.15.56.0',
  git_sha: SHA,
  flags: [],
})

beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'run-trace-index-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('collectIndexRows — enumeration', () => {
  it('finds every run directory of a feature, in run-id order', () => {
    seedRun('20260728T034041Z-020d2b9d', write('20260728T034041Z-020d2b9d'))
    seedRun('20260717T011413Z-6d796d22', write('20260717T011413Z-6d796d22'))

    expect(collectIndexRows_rows({ mainRoot: root, now: NOW }).map((row) => row.run_id))
      .toEqual(['20260717T011413Z-6d796d22', '20260728T034041Z-020d2b9d'])
  })

  it('finds runs under EVERY skill, not a hard-coded pair', () => {
    seedRun('20260728T034041Z-020d2b9d', write('20260728T034041Z-020d2b9d'))
    seedRun('20260728T100433Z-e4466533', write('20260728T100433Z-e4466533'), { skill: 'qa-browser-test' })

    expect(collectIndexRows_rows({ mainRoot: root, now: NOW }).map((row) => row.skill).sort())
      .toEqual(['qa-browser-test', 'qa-plan-orchestrator'])
  })

  it('narrows to one skill and one feature when asked', () => {
    seedRun('r-8194', write('r-8194'))
    seedRun('r-8171', write('r-8171'), { feature: 'BCIN-8171' })

    expect(collectIndexRows_rows({ mainRoot: root, skill: SKILL, feature: 'BCIN-8171', now: NOW }).map((row) => row.run_id))
      .toEqual(['r-8171'])
  })

  it('returns an empty list rather than throwing when there is no output tree at all', () => {
    expect(collectIndexRows_rows({ mainRoot: root, now: NOW })).toEqual([])
  })

  // output/ holds 26 skill directories, most of which know nothing about run
  // trace. A skill with no <feature>/runs/ contributes nothing and must not make
  // the walk fail — a crash here would take out the whole index for one
  // unrelated directory.
  it('ignores skill directories that have no runs/ layout', () => {
    mkdirSync(join(root, 'output', 'wiki', 'some-page'), { recursive: true })
    seedRun('r-8194', write('r-8194'))

    expect(collectIndexRows_rows({ mainRoot: root, now: NOW }).map((row) => row.run_id)).toEqual(['r-8194'])
  })

  it('does not report untracked plan-quality output as managed filesystem blindness', () => {
    mkdirSync(join(root, 'output/plan-quality/untracked-campaign/trials'), { recursive: true })

    expect(collectIndexRows({ mainRoot: root, now: NOW })).toMatchObject({ rows: [], walkErrors: [] })
  })
})

describe('collectIndexRows — the durable join', () => {
  it('takes the gate verdict and metrics from the durable record', () => {
    seedRun('r1', write('r1'))
    seedDurable('r1', durableReport('r1'))

    const [row] = collectIndexRows_rows({ mainRoot: root, now: NOW })
    expect(row).toMatchObject({ indexed: true, index_reason: null, gate_verdict: 'fail', gate_violations: 2 })
    expect(row.metrics.stages_ran).toEqual({ value: 14, measurable: true, reason: null })
  })

  it('takes feature_type and version_drifted from the durable record provenance', () => {
    seedRun('r1', write('r1'))
    seedDurable('r1', durableReport('r1'))

    expect(collectIndexRows_rows({ mainRoot: root, now: NOW })[0])
      .toMatchObject({ feature_type: 'parity-port', version_drifted: true })
  })

  // The budget number, taken at the read boundary because that is the only place
  // it exists for a record already on disk. The report itself cannot carry it —
  // it IS the record, so the field would describe the file containing it — and
  // retro-filling old records is forbidden here for the same reason it is
  // forbidden for `generated_at`.
  it('measures the durable record and carries its byte size', () => {
    seedRun('r1', write('r1'))
    const path = seedDurable('r1', durableReport('r1'))

    expect(collectIndexRows_rows({ mainRoot: root, now: NOW })[0].durable_bytes)
      .toBe(Buffer.byteLength(readFileSync(path, 'utf8')))
  })

  // Multi-byte content is where a `.length` shortcut and a real byte count part
  // company, and the budget is stated in bytes.
  it('counts BYTES, not characters', () => {
    seedRun('r1', write('r1'))
    const report = durableReport('r1')
    report.run.provenance.legacy_reference = 'ü'.repeat(64)
    const path = seedDurable('r1', report)

    const [row] = collectIndexRows_rows({ mainRoot: root, now: NOW })
    expect(row.durable_bytes).toBe(Buffer.byteLength(readFileSync(path, 'utf8')))
    expect(row.durable_bytes).toBeGreaterThan(readFileSync(path, 'utf8').length)
  })

  // Null, never 0. A record nobody could read has an unknown size, and 0 bytes is
  // a claim about a file — the same `bytes: 0` vs `bytes: null` rule
  // artifactLedger.mjs's merge is built on.
  it.each([
    ['no record at all', () => {}],
    ['an unreadable record', () => seedDurableText('r1', '{ truncated')],
  ])('reports a null size for %s', (_label, seed) => {
    seedRun('r1', write('r1'))
    seed()

    expect(collectIndexRows_rows({ mainRoot: root, now: NOW })[0].durable_bytes).toBeNull()
  })

  // Un-indexed is a fact about the RECORD, not about the run. The run still has
  // a version and a fingerprint in run.json, so the eligibility question is still
  // answerable — only the numbers are missing, and the reason says which.
  it('lists a run with no durable record, carrying the reason and no numbers', () => {
    seedRun('r1', write('r1'))

    const [row] = collectIndexRows_rows({ mainRoot: root, now: NOW })
    expect(row.indexed).toBe(false)
    expect(row.index_reason).toMatch(/durable record/i)
    expect(row.gate_verdict).toBeNull()
    expect(row.metrics).toBeNull()
    expect(row.version).toBe('0.15.56.0')
  })

  it('treats an unparsable durable record as absent rather than half-admitting it', () => {
    seedRun('r1', write('r1'))
    seedDurableText('r1', '{ truncated')

    expect(collectIndexRows_rows({ mainRoot: root, now: NOW })[0].indexed).toBe(false)
  })

  // The mirror of the run.json defect 0.15.70.0 removed, on the record the L0
  // board takes every number from. NO_DURABLE_RECORD's text sends the operator
  // to the report CLI; saying it for a record that is present and merely
  // unreadable sends them to regenerate a file that is sitting right there.
  it('says WHY an unreadable durable record could not be read, not merely that it was not indexed', () => {
    seedRun('r1', write('r1'))
    seedDurableText('r1', '{ truncated')

    const [row] = collectIndexRows_rows({ mainRoot: root, now: NOW })
    expect(row.index_reason).toContain('not parsable JSON')
    expect(row.index_reason).toContain('r1.json')
  })

  it('distinguishes an EMPTY durable record from a truncated one', () => {
    seedRun('r1', write('r1'))
    seedDurableText('r1', '')

    expect(collectIndexRows_rows({ mainRoot: root, now: NOW })[0].index_reason).toContain('is empty')
  })

  // A permissions problem never reaches JSON.parse, so the outer catch is the
  // only frame that can see it — and it used to answer NO_DURABLE_RECORD.
  it.skipIf(process.getuid?.() === 0)('does NOT report a chmod-000 durable record as one that does not exist', () => {
    seedRun('r1', write('r1'))
    const path = seedDurableText('r1', JSON.stringify(durableReport('r1')))
    chmodSync(path, 0o000)
    try {
      const [row] = collectIndexRows_rows({ mainRoot: root, now: NOW })
      expect(row.indexed).toBe(false)
      expect(row.index_reason).toContain('EACCES')
      expect(row.index_reason).not.toContain('no durable record')
    } finally {
      chmodSync(path, 0o600)
    }
  })

  // Absent / truncated / unreadable are three findings with three different next
  // actions. The reason string is the only thing on the board that separates them.
  it.skipIf(process.getuid?.() === 0)('gives absent, truncated and unreadable records three different reasons', () => {
    seedRun('r-absent', write('r-absent'))
    seedRun('r-truncated', write('r-truncated'))
    seedRun('r-chmod', write('r-chmod'))
    seedDurableText('r-truncated', '{ truncated')
    const blocked = seedDurableText('r-chmod', JSON.stringify(durableReport('r-chmod')))
    chmodSync(blocked, 0o000)

    try {
      const reasons = collectIndexRows_rows({ mainRoot: root, now: NOW }).map((row) => row.index_reason)
      expect(reasons.every((reason) => typeof reason === 'string' && reason.length > 0)).toBe(true)
      expect(new Set(reasons).size).toBe(3)
    } finally {
      chmodSync(blocked, 0o600)
    }
  })

  // Not absence: something wrote those bytes, and no field can be read out of
  // them. Same rule reportIo.mjs applies to a run.json that parses to `[]`.
  it('reports a durable record that parses to a non-object as unreadable, naming the shape', () => {
    seedRun('r1', write('r1'))
    seedDurableText('r1', '[]')

    const [row] = collectIndexRows_rows({ mainRoot: root, now: NOW })
    expect(row.indexed).toBe(false)
    expect(row.index_reason).toContain('not a JSON object')
    expect(row.index_reason).toContain('an array')
  })
})

describe('collectIndexRows — provenance', () => {
  // Computed from run.json through the SAME pure function the reducer uses, so
  // an indexed and an un-indexed run of one generator land in one cohort. A
  // second implementation here would split that cohort silently.
  it('computes the fingerprint from run.json through provenanceFingerprint', () => {
    seedRun('r1', write('r1'))
    seedDurable('r1', durableReport('r1'))

    const [row] = collectIndexRows_rows({ mainRoot: root, now: NOW })
    expect(row.fingerprint).toBe(provenanceFingerprint({ version: '0.15.56.0', gitSha: SHA, flags: [] }))
    expect(row.fingerprint).not.toBe(UNKNOWN_FINGERPRINT)
  })

  // The two real pre-S0 BCIN-8194 runs. No VERSION, no git sha, nothing to
  // reconstruct them from.
  it('fingerprints a pre-S0 run to the unknown sentinel', () => {
    seedRun('20260717T011413Z-6d796d22', {
      run_key: '6d796d22', started_at: '2026-07-17T01:14:13.000Z', finalized_at: '2026-07-18T12:47:41.428Z',
    })

    const [row] = collectIndexRows_rows({ mainRoot: root, now: NOW })
    expect(row.version).toBeNull()
    expect(row.fingerprint).toBe(UNKNOWN_FINGERPRINT)
  })

  it('reports a run directory with no readable run.json without inventing its identity', () => {
    mkdirSync(runDirFor('r-empty'), { recursive: true })

    const [row] = collectIndexRows_rows({ mainRoot: root, now: NOW })
    expect(row).toMatchObject({ run_id: 'r-empty', run_key: null, version: null, fingerprint: UNKNOWN_FINGERPRINT })
  })

  // `unreadable_provenance` with nothing behind it cannot tell a chmod from a
  // truncated write, and only one of those is fixed by a chmod. The reader is
  // the one frame that knows which it hit.
  it('says WHY the provenance could not be read, not merely that it could not', () => {
    const dir = seedRun('r1', write('r1'))
    writeFileSync(join(dir, 'run.json'), '{"version_at_start": "0.15', 'utf8')

    const [row] = collectIndexRows_rows({ mainRoot: root, now: NOW })
    expect(row.provenance_readable).toBe(false)
    expect(row.provenance_read_failure).toContain('not parsable JSON')
    expect(row.provenance_read_failure).toContain('run.json')
  })

  it('carries no read failure for a run.json that is simply absent', () => {
    mkdirSync(runDirFor('r-empty'), { recursive: true })

    expect(collectIndexRows_rows({ mainRoot: root, now: NOW })[0].provenance_read_failure).toBeNull()
  })
})

describe('collectIndexRows — status is derived live', () => {
  it('classifies a finalized run as finalized', () => {
    seedRun('r1', write('r1'))
    expect(collectIndexRows_rows({ mainRoot: root, now: NOW })[0].status).toBe('finalized')
  })

  // The durable record's own status was computed at report time. Deriving it here
  // against `now` is what keeps a week-old record from claiming a run is live.
  it('does NOT inherit a stale status from the durable record', () => {
    seedRun('r1', { run_key: 'k', started_at: '2026-07-01T00:00:00.000Z', finalized_at: null })
    seedDurable('r1', durableReport('r1', { run: { ...durableReport('r1').run, status: 'in_progress' } }))

    expect(collectIndexRows_rows({ mainRoot: root, now: NOW })[0].status).toBe('abandoned')
  })

  it('reads the trace tail so a paused live run is in_progress rather than abandoned', () => {
    const recent = JSON.stringify({ kind: 'stage', ts: '2026-07-28T23:00:00.000Z', stage: 'phase4a', lifecycle: 'open' })
    seedRun('r1', { run_key: 'k', started_at: '2026-07-01T00:00:00.000Z', finalized_at: null }, { trace: `${recent}\n` })

    expect(collectIndexRows_rows({ mainRoot: root, now: NOW })[0].status).toBe('in_progress')
  })

  // `finalized_at` and `started_at` are both read out of run.json, so a
  // truncated one leaves this classifier with two nulls that mean "could not
  // look" and no way to tell. It used to answer `in_progress` — the status the
  // board paints as unremarkable, on the run whose state file was destroyed.
  it('classifies a run whose run.json could not be read as unknown, not in_progress', () => {
    const recent = JSON.stringify({ kind: 'stage', ts: '2026-07-28T23:00:00.000Z', stage: 'phase4a', lifecycle: 'open' })
    const dir = seedRun('r1', { run_key: 'k', started_at: '2026-07-01T00:00:00.000Z' }, { trace: `${recent}\n` })
    writeFileSync(join(dir, 'run.json'), '{"run_key": "k", "start', 'utf8')

    const [row] = collectIndexRows_rows({ mainRoot: root, now: NOW })
    expect(row.status).toBe('unknown')
    expect(row.provenance_readable).toBe(false)
  })

  // ABSENT is still not unreadable here either. A minted directory that never
  // wrote run.json is an ordinary mid-flight or abandoned run, not a damaged one.
  it('leaves a run directory with no run.json on the ordinary live/abandoned scale', () => {
    mkdirSync(runDirFor('r-empty'), { recursive: true })

    expect(collectIndexRows_rows({ mainRoot: root, now: NOW })[0].status).toBe('abandoned')
  })
})
