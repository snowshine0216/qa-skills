// coverageRepair.cli.test.mjs — CLI-level regression coverage for scripts/coverageRepair.mjs.
//
// Finding 2 (docs/2026-07-14-parity-recall-residual-autodev/items/001-pr-review.md): round-2 `open`
// used to stamp `{ path, validated: true }` on ANY `--telemetry` file without ever running the real
// content validator against its bytes. These tests spawn the real CLI as a subprocess (no mocking the
// module under test) and prove: (a) a properly sanitized telemetry file opens the round and marks
// `validated: true`, and (b) a non-sanitized telemetry file at the same allowlisted path is REJECTED
// — the CLI exits non-zero, prints a clear error, and writes neither the context file nor a new ledger
// row for round 2.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SCRIPT_PATH = resolve(__dirname, '..', 'scripts', 'coverageRepair.mjs')

const HASH = (s) => createHash('sha256').update(s).digest('hex')
const SCORE_SHA = 'f'.repeat(64)
const CTX_SHA_ROUND1 = 'c'.repeat(64) // placeholder digest for the seeded round-1 ledger row

function sanitizedTelemetry(spineSha, scoreSha) {
  return {
    schema_version: 1,
    feature_id: 'BCIN-8337',
    source_spine_sha256: spineSha,
    source_score_sha256: scoreSha,
    categories: [
      { dimension_id: 'grid-structure', total_count: 2, deterministic_covered_count: 1, unresolved_count: 1 },
    ],
    unmapped: { total_count: 0, deterministic_covered_count: 0, unresolved_count: 0 },
  }
}

function nonSanitizedTelemetry(spineSha, scoreSha) {
  // Extra free-form key ("note") is not in the allowlisted schema — validateTelemetry must reject it.
  return {
    schema_version: 1,
    feature_id: 'BCIN-8337',
    source_spine_sha256: spineSha,
    source_score_sha256: scoreSha,
    categories: [
      { dimension_id: 'grid-structure', total_count: 2, deterministic_covered_count: 1, unresolved_count: 1 },
    ],
    unmapped: { total_count: 0, deterministic_covered_count: 0, unresolved_count: 0 },
    note: 'leaked free-form field a real sanitize run would never emit',
  }
}

function seededRound1Ledger() {
  return {
    schema_version: 1,
    feature_id: 'BCIN-8337',
    max_rounds: 2,
    rounds: [
      {
        round: 1,
        kind: 'source-expansion',
        status: 'scored',
        context_path: 'context/coverage_repair_context_round-1.json',
        context_sha256: CTX_SHA_ROUND1,
        telemetry_path: null,
        telemetry_sha256: null,
        started_at: '2026-07-14T10:00:00.000Z',
        finished_at: '2026-07-14T11:00:00.000Z',
        score_bundle_path: 'eval/score_bundle_r1.json',
        score_bundle_sha256: SCORE_SHA,
      },
    ],
  }
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

function runOpenRound2(tmpDir, { telemetryContent }) {
  const primaryPath = join(tmpDir, 'primary.txt')
  const spinePath = join(tmpDir, 'spine.json')
  const spineIdsPath = join(tmpDir, 'spine-ids.json')
  const telemetryPath = join(tmpDir, 'telemetry.json')
  const allowPath = join(tmpDir, 'allow.json')
  const sourcesPath = join(tmpDir, 'sources.json')
  const ledgerPath = join(tmpDir, 'ledger.json')
  const contextOutPath = join(tmpDir, 'context', 'coverage_repair_context_round-2.json')

  writeFileSync(primaryPath, 'primary source bytes')
  writeJson(spinePath, { dimensions: ['grid-structure'] })
  writeJson(spineIdsPath, ['grid-structure'])
  writeJson(telemetryPath, telemetryContent(HASH('spine bytes placeholder'), HASH('score bytes placeholder')))
  writeJson(allowPath, {
    primarySourcePaths: [primaryPath],
    capabilityArticlePaths: [],
    sourceSpinePath: spinePath,
    sanitizedTelemetryPath: telemetryPath,
  })
  writeJson(sourcesPath, [{ path: primaryPath, kind: 'primary-source' }])
  writeJson(ledgerPath, seededRound1Ledger())

  const result = spawnSync(
    process.execPath,
    [
      SCRIPT_PATH, 'open',
      '--round', '2',
      '--feature-id', 'BCIN-8337',
      '--allow', allowPath,
      '--sources', sourcesPath,
      '--spine', spinePath,
      '--telemetry', telemetryPath,
      '--spine-ids', spineIdsPath,
      '--context-out', contextOutPath,
      '--ledger', ledgerPath,
      '--started-at', '2026-07-14T12:00:00.000Z',
    ],
    { timeout: NODE_TIMEOUT_MS, env: { ...process.env } },
  )

  return { result, contextOutPath, ledgerPath }
}

describe('coverageRepair.mjs CLI — round-2 telemetry validation at the firewall boundary', () => {
  let tmpDir

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'coverage-repair-cli-'))
  })

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true })
  })

  it('opens round 2 and marks validated:true when the telemetry file is properly sanitized', () => {
    const { result, contextOutPath, ledgerPath } = runOpenRound2(tmpDir, { telemetryContent: sanitizedTelemetry })

    expect(result.status).toBe(0)
    expect(existsSync(contextOutPath)).toBe(true)

    const ctx = JSON.parse(readFileSync(contextOutPath, 'utf8'))
    expect(ctx.telemetry.validated).toBe(true)

    const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8'))
    expect(ledger.rounds).toHaveLength(2)
    expect(ledger.rounds[1]).toMatchObject({ round: 2, kind: 'telemetry-repair', status: 'open' })
  })

  it('rejects and does NOT open the round when the telemetry file is NOT sanitized (extra free-form key)', () => {
    const { result, contextOutPath, ledgerPath } = runOpenRound2(tmpDir, { telemetryContent: nonSanitizedTelemetry })

    expect(result.status).not.toBe(0)
    expect(String(result.stderr)).toMatch(/failed content validation/)

    // Fail-closed: neither the context file nor a second ledger row was ever written.
    expect(existsSync(contextOutPath)).toBe(false)
    const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8'))
    expect(ledger.rounds).toHaveLength(1)
  })

  it('rejects a telemetry file with a non-spine dimension_id (also non-sanitized)', () => {
    const badDimension = (spineSha, scoreSha) => ({
      schema_version: 1,
      feature_id: 'BCIN-8337',
      source_spine_sha256: spineSha,
      source_score_sha256: scoreSha,
      categories: [
        { dimension_id: 'not-a-real-spine-dimension', total_count: 1, deterministic_covered_count: 1, unresolved_count: 0 },
      ],
      unmapped: { total_count: 0, deterministic_covered_count: 0, unresolved_count: 0 },
    })
    const { result, contextOutPath, ledgerPath } = runOpenRound2(tmpDir, { telemetryContent: badDimension })

    expect(result.status).not.toBe(0)
    expect(String(result.stderr)).toMatch(/failed content validation/)
    expect(existsSync(contextOutPath)).toBe(false)
    const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8'))
    expect(ledger.rounds).toHaveLength(1)
  })
})

// Finding 5: coverageRepair.mjs now writes through the shared lib/json-io.mjs atomic writer instead
// of a locally reimplemented (non-fsyncing) one. This is a smoke test that every verb's write path
// (sanitize's telemetry output, open's context+ledger, abort's ledger close) still round-trips valid
// JSON through the swapped writer — a regression here would mean the wrapper broke, not that the firewall broke.
describe('coverageRepair.mjs CLI — shared atomic writer smoke test across all verbs', () => {
  it('sanitize -> open round 1 -> abort round 1 all read back valid JSON written by the swapped writer', { timeout: 65000 }, () => {
    const tmpDir = mkdtempSync(join(tmpdir(), 'coverage-repair-writer-smoke-'))
    try {
      const leavesPath = join(tmpDir, 'leaves.json')
      const spineIdsPath = join(tmpDir, 'spine-ids.json')
      const sanitizeOutPath = join(tmpDir, 'eval', 'coverage_telemetry_round-2.json')
      const primaryPath = join(tmpDir, 'primary.txt')
      const spinePath = join(tmpDir, 'spine.json')
      const allowPath = join(tmpDir, 'allow.json')
      const sourcesPath = join(tmpDir, 'sources.json')
      const ledgerPath = join(tmpDir, 'ledger.json')
      const contextOutPath = join(tmpDir, 'context', 'coverage_repair_context_round-1.json')

      writeJson(leavesPath, [{ dimension_id: 'grid-structure', deterministic_covered: true }])
      writeJson(spineIdsPath, ['grid-structure'])
      writeFileSync(primaryPath, 'primary source bytes')
      writeJson(spinePath, { dimensions: ['grid-structure'] })
      writeJson(allowPath, {
        primarySourcePaths: [primaryPath],
        capabilityArticlePaths: [],
        sourceSpinePath: spinePath,
        sanitizedTelemetryPath: sanitizeOutPath,
      })
      writeJson(sourcesPath, [{ path: primaryPath, kind: 'primary-source' }])

      const sanitizeResult = spawnSync(
        process.execPath,
        [SCRIPT_PATH, 'sanitize', '--leaves', leavesPath, '--spine-ids', spineIdsPath, '--feature-id', 'BCIN-8337', '--spine-sha256', HASH('spine'), '--score-sha256', HASH('score'), '--out', sanitizeOutPath],
        { timeout: NODE_TIMEOUT_MS, env: { ...process.env } },
      )
      expect(sanitizeResult.status).toBe(0)
      expect(JSON.parse(readFileSync(sanitizeOutPath, 'utf8')).schema_version).toBe(1)

      const openResult = spawnSync(
        process.execPath,
        [SCRIPT_PATH, 'open', '--round', '1', '--feature-id', 'BCIN-8337', '--allow', allowPath, '--sources', sourcesPath, '--spine', spinePath, '--context-out', contextOutPath, '--ledger', ledgerPath, '--started-at', '2026-07-14T10:00:00.000Z'],
        { timeout: NODE_TIMEOUT_MS, env: { ...process.env } },
      )
      expect(openResult.status).toBe(0)
      const ledgerAfterOpen = JSON.parse(readFileSync(ledgerPath, 'utf8'))
      expect(ledgerAfterOpen.rounds).toHaveLength(1)
      expect(ledgerAfterOpen.rounds[0].status).toBe('open')

      const abortResult = spawnSync(
        process.execPath,
        [SCRIPT_PATH, 'abort', '--round', '1', '--ledger', ledgerPath, '--finished-at', '2026-07-14T10:30:00.000Z'],
        { timeout: NODE_TIMEOUT_MS, env: { ...process.env } },
      )
      expect(abortResult.status).toBe(0)
      const ledgerAfterAbort = JSON.parse(readFileSync(ledgerPath, 'utf8'))
      expect(ledgerAfterAbort.rounds[0].status).toBe('aborted')
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})
