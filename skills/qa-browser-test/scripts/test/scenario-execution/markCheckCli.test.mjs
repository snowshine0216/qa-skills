import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// Measured, not guessed: these children were timed across a full idle run and
// three concurrent full-suite runs. The slowest sample in the repo was 13.6s and
// none of 417 exceeded 15s, so 30000 leaves >2x headroom over the measured tail —
// only a genuinely wedged child trips it. Bounding is the point: an unbounded slow
// child surfaces as a vitest testTimeout naming the TEST, while a bound surfaces as
// ETIMEDOUT naming the SPAWN, and spawnResilient then gives the transient one a retry.
//
// Comments go ABOVE the declaration: numericConstants() anchors on `\s*$`, so a
// trailing `// why` makes the value unresolvable and the gate silently falls back
// to its 30000 default.
const SPAWN_TIMEOUT_MS = 30000
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS
const ONE_SPAWN_BUDGET_MS = 60000

// Subprocess tests for the mark-check entry point: the Stage-6 task template teaches
// executors this exact command, so the contract that matters is the one a real process
// boundary enforces, not the one the module exports.
const SKILL_ROOT = resolve(import.meta.dirname, '..', '..', '..')
const CLI = join('scripts', 'lib', 'scenario-execution', 'markCheckCli.mjs')

const runCli = (args) =>
  spawnResilient(process.execPath, [CLI, ...args], { timeout: SPAWN_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8' })

let runDir

beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'mark-check-'))
})

afterEach(() => {
  rmSync(runDir, { recursive: true, force: true })
})

describe('markCheckCli --evidence accepts every shape the journal calls sufficient', () => {
  // checkJournal.hasSufficientEvidence accepts a non-blank string, but the CLI used to
  // JSON.parse the value outside its try block — so prose evidence, which the journal
  // considers valid, crashed the CLI with an unhandled SyntaxError and lost the verdict.
  it('records prose evidence rather than crashing on it', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const res = runCli([
      'mark-check', runDir, 'scenario-01', 'CHK-1',
      '--status', 'pass',
      '--evidence', 'rows reordered ascending by Cost: 2,640,094 then 3,893,367',
    ])
    expect(res.stderr).not.toMatch(/SyntaxError/)
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/\[mark-check\] committed CHK-1 \(pass\)/)
  })

  it('still parses JSON evidence into structured form', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const res = runCli([
      'mark-check', runDir, 'scenario-01', 'CHK-1',
      '--status', 'pass',
      '--evidence', '{"observed":"Books before Music","cells":["2640094","3893367"]}',
    ])
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/\[mark-check\] committed CHK-1 \(pass\)/)
  })

  // Malformed JSON must degrade to prose, never to a lost verdict: the evidence is still
  // non-empty, so the transition is still recorded.
  it('degrades malformed JSON to a prose string instead of losing the verdict', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const res = runCli([
      'mark-check', runDir, 'scenario-01', 'CHK-1',
      '--status', 'pass',
      '--evidence', '{"note": unquoted}',
    ])
    expect(res.stderr).not.toMatch(/SyntaxError/)
    expect(res.status).toBe(0)
  })

  // A bare observed cell value is valid JSON, but parsing it yields a number — and
  // hasSufficientEvidence rejects every non-string scalar. Parsing it would discard the very
  // observation the verdict rests on, so a scalar is kept as the prose the executor meant.
  it.each(['2640094', '0', 'null'])('keeps bare scalar %s as prose evidence', (scalar) => {
    const res = runCli([
      'mark-check', runDir, 'scenario-01', 'CHK-1', '--status', 'pass', '--evidence', scalar,
    ])
    expect(res.status).toBe(0)
  }, ONE_SPAWN_BUDGET_MS)

  // Structured-but-empty is genuinely no evidence, and must stay rejected.
  it.each(['{}', '[]'])('still rejects structurally-empty evidence %s', (empty) => {
    const res = runCli([
      'mark-check', runDir, 'scenario-01', 'CHK-1', '--status', 'pass', '--evidence', empty,
    ])
    expect(res.status).toBe(3)
  }, ONE_SPAWN_BUDGET_MS)
})

describe('markCheckCli rejects an evidence-less terminal status at the usage boundary', () => {
  // The original bug: the taught command carried no --evidence, the journal rejected it with
  // EVIDENCE_REQUIRED deep inside commitCheck, and executors piping the output never saw it.
  // The guard fails at the boundary with an actionable message naming the FLAG, but keeps
  // exit 3 — EVIDENCE_REQUIRED is the documented code for this condition, and reusing the
  // argv-usage exit 1 would conflate "you forgot a flag" with "your evidence was empty".
  it.each(['pass', 'fail', 'blocked'])('exits 3 with an actionable message for --status %s', (status) => {
    const res = runCli(['mark-check', runDir, 'scenario-01', 'CHK-1', '--status', status])
    expect(res.status).toBe(3)
    expect(res.stderr).toMatch(/--evidence/)
  }, ONE_SPAWN_BUDGET_MS)

  it('does not require evidence for a non-terminal status', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const res = runCli(['mark-check', runDir, 'scenario-01', 'CHK-1', '--status', 'in_progress'])
    expect(res.status).toBe(0)
  })

  it('treats blank-only evidence as absent', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const res = runCli([
      'mark-check', runDir, 'scenario-01', 'CHK-1', '--status', 'pass', '--evidence', '   ',
    ])
    expect(res.status).toBe(3)
    expect(res.stderr).toMatch(/--evidence/)
  })

  // An unparseable argv shape is a different failure from insufficient evidence, and must
  // keep its own exit code.
  it('keeps exit 1 for a genuine argv usage error', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const res = runCli(['mark-check', runDir, 'scenario-01', 'CHK-1'])
    expect(res.status).toBe(1)
    expect(res.stderr).toMatch(/Usage:/)
  })

  // An invalid status must still surface from the journal, not be masked by the guard.
  it('surfaces an invalid status rather than masking it', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const res = runCli(['mark-check', runDir, 'scenario-01', 'CHK-1', '--status', 'bogus'])
    expect(res.status).toBe(2)
    expect(res.stderr).toMatch(/invalid status/)
  })
})
