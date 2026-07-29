// Regression suite for the pre-landing review's three P0s.
//
// All three are the SAME defect class, and it is the one this whole plan exists
// to remove: an absence of evidence being reported as evidence of absence. A
// tool built to surface silent failure is the last place they may live, so each
// gets a test that fails on the pre-fix code.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { chmodSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ELIGIBILITY } from '../eligibility.mjs'
import { collectIndexRows } from '../indexIo.mjs'
import { buildCrossRunIndex } from '../crossRunIndex.mjs'
import { buildL0 } from '../dashboard/viewModel.mjs'
import { runTraceCli } from '../cli/runTrace.mjs'

// collectIndexRows returns { rows, walkErrors } — the pair exists so a directory
// the walk could not read is REPORTED rather than read as an empty tree. Tests
// that only care about the rows go through this.
const collectIndexRows_rows = (options) => collectIndexRows(options).rows

// The eligibility verdict is attached by buildCrossRunIndex, not by the I/O
// walk, so a test about a VERDICT has to read the row out of a built index.
const indexedRows = (floor = '0.15.53.0') => buildCrossRunIndex(
  collectIndexRows_rows({ mainRoot: root, now: '2026-07-29T00:00:00.000Z' }),
  { floor },
).features.flatMap((feature) => feature.runs)


const SKILL = 'qa-plan-orchestrator'
const FEATURE = 'BCIN-8194'
const SHA = '46e934bb11535ae2097b86a074fb5b74369cdec5'

let root
let out
const io = () => ({ log: (line) => out.push(String(line)), error: (line) => out.push(String(line)) })
const text = () => out.join('\n')

const stampedRun = (overrides = {}) => ({
  run_key: 'k',
  started_at: '2026-07-28T03:40:41.000Z',
  finalized_at: '2026-07-28T11:45:02.553Z',
  version_at_start: '0.15.56.0',
  git_sha: SHA,
  flags: [],
  ...overrides,
})

function seedRun(runId, run, { skill = SKILL, feature = FEATURE, cost = '', costName = 'cost_events.jsonl' } = {}) {
  const dir = join(root, 'output', skill, feature, 'runs', runId)
  mkdirSync(dir, { recursive: true })
  if (run !== null) writeFileSync(join(dir, 'run.json'), JSON.stringify(run), 'utf8')
  if (cost) writeFileSync(join(dir, costName), cost, 'utf8')
  return dir
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'run-trace-honesty-'))
  out = []
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

// ── P0-A ────────────────────────────────────────────────────────────────────
// The pure reducer takes `now` as a parameter so it can be replayed. The CLI is
// the I/O EDGE, and an edge that forwards a null clock turns every live run into
// an abandoned one — inverting the plan's central point on the DEFAULT
// invocation, which was the one path no test covered.
describe('P0-A: run status without an explicit --now', () => {
  it('reports a run that started seconds ago as in_progress, not abandoned', () => {
    seedRun('r-live', stampedRun({ started_at: new Date().toISOString(), finalized_at: null }))

    expect(runTraceCli(['index', '--main-root', root], io())).toBe(0)
    expect(text()).toMatch(/in_progress/)
    expect(text()).not.toMatch(/abandoned/)
  })

  it('still honours an explicit --now, so reports stay reproducible', () => {
    seedRun('r-old', stampedRun({ started_at: '2026-07-01T00:00:00.000Z', finalized_at: null }))

    runTraceCli(['index', '--main-root', root, '--now', '2026-07-29T00:00:00.000Z'], io())
    expect(text()).toMatch(/abandoned/)
  })
})

// ── P0-B ────────────────────────────────────────────────────────────────────
// The worst of the three: not merely silent, but a FALSE CLAIM. A run whose
// run.json is present and stamped but unreadable was reported as `unstamped`
// with the reason "run recorded no version ... cannot be reconstructed from
// git" — telling the operator a permissions problem is a permanent one.
describe('P0-B: a run.json that exists but cannot be read', () => {
  const seedUnreadable = () => {
    const dir = seedRun('r-eacces', stampedRun())
    chmodSync(join(dir, 'run.json'), 0o000)
    return dir
  }

  it('does not claim the run recorded no version', () => {
    const dir = seedUnreadable()
    try {
      const [row] = indexedRows()
      expect(row.eligibility.reason ?? '').not.toMatch(/recorded no version/)
      expect(row.eligibility.verdict).not.toBe(ELIGIBILITY.UNSTAMPED)
    } finally {
      chmodSync(join(dir, 'run.json'), 0o644)
    }
  })

  it('reports it as unreadable, with a reason naming the real, fixable cause', () => {
    const dir = seedUnreadable()
    try {
      const [row] = indexedRows()
      expect(row.eligibility.verdict).toBe(ELIGIBILITY.UNREADABLE)
      expect(row.eligibility.reason).toMatch(/could not be read|unreadable/i)
      expect(row.provenance_readable).toBe(false)
      // The verdict names a CLASS of problem; this names the instance. Without
      // it, a chmod and a truncated write reach the operator identically, and
      // only one of them is fixed by a chmod.
      expect(row.eligibility.reason).toContain('EACCES')
      expect(row.provenance_read_failure).toBe('EACCES')
    } finally {
      chmodSync(join(dir, 'run.json'), 0o644)
    }
  })

  it('keeps an unreadable run out of the metric population', () => {
    const dir = seedUnreadable()
    try {
      const [row] = indexedRows()
      expect(row.eligibility.verdict).not.toBe(ELIGIBILITY.ELIGIBLE)
    } finally {
      chmodSync(join(dir, 'run.json'), 0o644)
    }
  })

  // The honest opposite case: a genuinely absent run.json IS a pre-S0 run, and
  // `unstamped` is the true verdict for it. The fix must not blur these.
  it('still calls a genuinely absent run.json unstamped', () => {
    seedRun('r-pre-s0', null)

    const [row] = indexedRows()
    expect(row.eligibility.verdict).toBe(ELIGIBILITY.UNSTAMPED)
    expect(row.provenance_readable).toBe(true)
  })
})

// ── P0-C ────────────────────────────────────────────────────────────────────
// `chmod 000 output/` produced "NO_RUNS_FOUND: no run directory matched" and
// exit 3 — the tool reporting an empty board because it could not look, which is
// the precise shape of the failure the dashboard exists to make impossible.
describe('P0-C: a directory that cannot be walked', () => {
  it('reports an unreadable output root as an error, not as an empty index', () => {
    seedRun('r1', stampedRun())
    const outputRoot = join(root, 'output')
    chmodSync(outputRoot, 0o000)
    try {
      const code = runTraceCli(['index', '--main-root', root, '--now', '2026-07-29T00:00:00.000Z'], io())
      expect(code).not.toBe(3)
      expect(text()).toMatch(/UNREADABLE|could not be read|EACCES/i)
      expect(text()).not.toMatch(/NO_RUNS_FOUND/)
    } finally {
      chmodSync(outputRoot, 0o755)
    }
  })

  it('surfaces the unreadable path alongside the runs it COULD read', () => {
    seedRun('r1', stampedRun())
    seedRun('r2', stampedRun(), { feature: 'BCIN-8171' })
    const blocked = join(root, 'output', SKILL, 'BCIN-8171')
    chmodSync(blocked, 0o000)
    try {
      runTraceCli(['index', '--main-root', root, '--now', '2026-07-29T00:00:00.000Z'], io())
      expect(text()).toContain('r1')
      expect(text()).toMatch(/BCIN-8171/)
    } finally {
      chmodSync(blocked, 0o755)
    }
  })

  // The adversarial review's second P0: the first fix probed the skill and
  // feature directories but not runs/ itself, where `listRuns`'s bare
  // `catch { return [] }` still turned a blinded walk into an empty tree.
  it('reports an unreadable runs/ directory instead of an empty tree', () => {
    seedRun('r1', stampedRun())
    const runsRoot = join(root, 'output', SKILL, FEATURE, 'runs')
    chmodSync(runsRoot, 0o000)
    try {
      const code = runTraceCli(['index', '--main-root', root, '--now', '2026-07-29T00:00:00.000Z'], io())
      expect(code).toBe(4)
      expect(text()).toMatch(/UNREADABLE/)
      expect(text()).not.toMatch(/NO_RUNS_FOUND/)
    } finally {
      chmodSync(runsRoot, 0o755)
    }
  })

  it('gives --json the same exit code as the table on identical state', () => {
    seedRun('r1', stampedRun())
    const runsRoot = join(root, 'output', SKILL, FEATURE, 'runs')
    chmodSync(runsRoot, 0o000)
    try {
      const table = runTraceCli(['index', '--main-root', root, '--now', '2026-07-29T00:00:00.000Z'], io())
      const json = runTraceCli(['index', '--main-root', root, '--now', '2026-07-29T00:00:00.000Z', '--json'], io())
      expect(json).toBe(table)
      expect(json).toBe(4)
    } finally {
      chmodSync(runsRoot, 0o755)
    }
  })

  it('a genuinely empty tree is still NO_RUNS_FOUND with exit 3', () => {
    expect(runTraceCli(['index', '--main-root', root, '--now', '2026-07-29T00:00:00.000Z'], io())).toBe(3)
    expect(text()).toMatch(/NO_RUNS_FOUND/)
  })
})

// ── P1s worth pinning ───────────────────────────────────────────────────────
describe('P1: the reason a run has no numbers is rendered, not only stored', () => {
  it('shows why a run is not indexed in the table, not only under --json', () => {
    seedRun('r1', stampedRun())

    runTraceCli(['index', '--main-root', root, '--now', '2026-07-29T00:00:00.000Z'], io())
    expect(text()).toMatch(/durable record/i)
  })
})

describe('P1: qa-browser-test writes events.jsonl, not cost_events.jsonl', () => {
  // reportIo deliberately refuses to guess the filename for the GATE, because
  // reading the other skill's name there would report a run as never started.
  // The activity TAIL is the opposite case: it only ever moves the last-seen
  // timestamp forward, so reading both is strictly more truthful.
  it('reads the qa-browser-test cost channel when deriving run status', () => {
    const recent = JSON.stringify({ kind: 'start', stage: 's1', timestamp: new Date().toISOString(), lifecycle: 'open' })
    seedRun('r-qbt', stampedRun({ finalized_at: null, started_at: '2026-07-01T00:00:00.000Z' }), {
      skill: 'qa-browser-test', cost: `${recent}\n`, costName: 'events.jsonl',
    })

    const [row] = collectIndexRows_rows({ mainRoot: root, now: new Date().toISOString() })
    expect(row.status).toBe('in_progress')
  })
})

// ── P0-B, one file over ─────────────────────────────────────────────────────
// The same defect on the DURABLE RECORD, which is where every number the L0
// board shows comes from. A run whose record could not be read renders
// `not indexed` with no gate verdict and no metrics, so `index_reason` is the
// only thing separating "nobody has reduced this run yet" from "somebody could
// not read the reduction" — and the pre-fix code answered the first for both.
describe('P0-B(ii): a durable record that exists but cannot be read', () => {
  const seedDurableText = (runId, text) => {
    const dir = join(root, 'runs', SKILL, FEATURE)
    mkdirSync(dir, { recursive: true })
    const path = join(dir, `${runId}.json`)
    writeFileSync(path, text, 'utf8')
    return path
  }

  const durableFor = (runId) => ({
    run: { skill: SKILL, feature: FEATURE, run_id: runId, status: 'finalized', provenance: {} },
    completeness: { verdict: 'pass', violations: [] },
    metrics: {},
  })

  it.skipIf(process.getuid?.() === 0)('does not send the operator to regenerate a record that is sitting there', () => {
    seedRun('r-eacces-durable', stampedRun())
    const path = seedDurableText('r-eacces-durable', JSON.stringify(durableFor('r-eacces-durable')))
    chmodSync(path, 0o000)
    try {
      const [row] = indexedRows()
      expect(row.indexed).toBe(false)
      expect(row.index_reason).not.toMatch(/no durable record/)
      expect(row.index_reason).toContain('EACCES')
    } finally {
      chmodSync(path, 0o600)
    }
  })

  // The two places the reason has to survive to reach a screen: the index the
  // board is built from, and admissionOf, which picks the sentence the L0 row
  // shows for a run it did not admit.
  it('carries the reason through the index and onto the L0 board', () => {
    seedRun('r-truncated-durable', stampedRun())
    seedDurableText('r-truncated-durable', '{ truncated')

    const index = buildCrossRunIndex(
      collectIndexRows_rows({ mainRoot: root, now: '2026-07-29T00:00:00.000Z' }),
      { floor: '0.15.53.0' },
    )
    const [boardRun] = buildL0(index).features.flatMap((feature) => feature.runs)

    expect(boardRun.indexed).toBe(false)
    expect(boardRun.admission.label).toBe('not_indexed')
    expect(boardRun.index_reason).toContain('not parsable JSON')
    expect(boardRun.admission.reason).toContain('not parsable JSON')
  })

  it('names the record in the CLI index listing rather than printing a bare not_indexed', () => {
    seedRun('r-truncated-durable', stampedRun())
    seedDurableText('r-truncated-durable', '{ truncated')

    expect(runTraceCli(['index', '--main-root', root, '--now', '2026-07-29T00:00:00.000Z'], io())).toBe(0)
    expect(text()).toMatch(/not_indexed/)
    expect(text()).toMatch(/not parsable JSON/)
  })
})

describe('P1: CLI argument handling', () => {
  it('rejects a value-taking flag that swallowed the next flag', () => {
    expect(runTraceCli(['index', '--main-root', root, '--skill', '--json'], io())).toBe(2)
    expect(text()).toMatch(/--skill/)
  })

  it('validates the floor before deciding there is nothing to report', () => {
    expect(runTraceCli(['index', '--main-root', root, '--floor', 'nightly'], io())).toBe(2)
    expect(text()).toMatch(/INVALID_ELIGIBILITY_FLOOR/)
  })

  it('reports an unsafe path segment as a usage error, not a raw stack trace', () => {
    const code = runTraceCli(['index', '--main-root', root, '--skill', '../../etc', '--now', '2026-07-29T00:00:00.000Z'], io())
    expect(code).toBe(2)
    expect(text()).toMatch(/INVALID_LAYOUT_SEGMENT/)
  })
})
