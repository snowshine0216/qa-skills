// skills/qa-browser-test/scripts/test/defect-detection/candidateTriageRun.test.mjs
// The I/O edge that joins an executor's result.json to the C3 detection chain, over a
// real run directory. Integration by design: the thing under test IS the read/write.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { runCandidateTriage } from '../../lib/defect-detection/candidateTriageRun.mjs'
import { readDefects } from '../../lib/defect-detection/productDefectStore.mjs'

let runDir

const writeResult = (relDir, result) => {
  const dir = join(runDir, relDir)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'result.json'), JSON.stringify(result), 'utf8')
}

const netCandidate = (url, status) => ({
  channel: 'network', level: 'error', url, status, message: 'Not Found', ts: 4,
})

beforeEach(() => {
  // mkdtemp appends 6 random chars and `qa-<dir>-w1` must fit macOS's 17-char session
  // budget, so the prefix is capped at 5 chars including its dash.
  runDir = mkdtempSync(join(tmpdir(), 'ctri-'))
})
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

describe('runCandidateTriage', () => {
  it('binds a successful behavioral scan to the exact typed-store bytes and cursor', async () => {
    const store = `${JSON.stringify({ prior: true })}\n${JSON.stringify({ current: true })}\n`
    writeFileSync(join(runDir, 'behavioral_findings.jsonl'), store)

    await runCandidateTriage({ runDir })

    const report = JSON.parse(readFileSync(join(runDir, 'defect_candidates_triage.json'), 'utf8'))
    expect(report.behavioral_triage).toMatchObject({
      status: 'succeeded', store_sha256: sha256Bytes(store), store_cursor: 2,
    })
  })

  it('writes nothing when no unit emitted a candidate — an absent store is the normal shape', async () => {
    writeResult('scenarios/scenario-01', { scenario_id: 'scenario-01', status: 'pass' })
    const summary = await runCandidateTriage({ runDir })
    expect(summary.written).toBe(false)
    expect(summary.defectCount).toBe(0)
    expect(summary.triageFailureCount).toBe(0)
    expect(existsSync(join(runDir, 'product_defects.jsonl'))).toBe(false)
    expect(existsSync(join(runDir, 'defect_candidates_triage.json'))).toBe(true)
  })

  it('turns real candidates into a product-defect store Stage 9 can read', async () => {
    writeResult('scenarios/scenario-01', {
      scenario_id: 'scenario-01',
      status: 'pass',
      defect_candidates: [
        netCandidate('https://env/static/mstr-vi-react-105.js', 404),
        netCandidate('https://env/static/mstr-vi-react-106.js', 404),
      ],
    })
    const summary = await runCandidateTriage({ runDir })
    expect(summary.written).toBe(true)
    expect(summary.defectCount).toBe(2)

    const defects = await readDefects(join(runDir, 'product_defects.jsonl'))
    expect(defects.map((d) => d.source)).toEqual(['network', 'network'])
    expect(defects.map((d) => d.evidence.status)).toEqual([404, 404])
    expect(defects.every((d) => d.scenario_id === 'scenario-01')).toBe(true)
  })

  it('reads EVERY attempt when a unit was retried, so intermittency is measured not assumed', async () => {
    writeResult('scenarios/scenario-01/attempts/1', {
      scenario_id: 'scenario-01',
      defect_candidates: [netCandidate('https://env/a.js', 404), netCandidate('https://env/flaky.js', 500)],
    })
    writeResult('scenarios/scenario-01/attempts/2', {
      scenario_id: 'scenario-01',
      defect_candidates: [netCandidate('https://env/a.js', 404)],
    })
    // The promoted canonical result must NOT be counted a third time.
    writeResult('scenarios/scenario-01', {
      scenario_id: 'scenario-01',
      defect_candidates: [netCandidate('https://env/a.js', 404)],
    })

    await runCandidateTriage({ runDir })
    const defects = await readDefects(join(runDir, 'product_defects.jsonl'))
    const byUrl = new Map(defects.map((d) => [d.evidence.url, d]))
    expect(byUrl.get('https://env/a.js').evidence.attempts).toBe(2)
    expect(byUrl.get('https://env/a.js').intermittent).toBe(false)
    expect(byUrl.get('https://env/flaky.js').intermittent).toBe(true)
    expect(byUrl.get('https://env/flaky.js').confidence).toBe(0.5)
  })

  it('falls back to the canonical serial result when dispatch created only an attempt scratch directory', async () => {
    mkdirSync(join(runDir, 'scenarios', 'scenario-01', 'attempts', '1', 'scratch'), { recursive: true })
    writeResult('scenarios/scenario-01', {
      scenario_id: 'scenario-01',
      defect_candidates: [netCandidate('https://env/serial.js', 404)],
    })

    const summary = await runCandidateTriage({ runDir })

    expect(summary.defectCount).toBe(1)
    expect(summary.triageFailureCount).toBe(0)
    const defects = await readDefects(join(runDir, 'product_defects.jsonl'))
    expect(defects[0].evidence.url).toBe('https://env/serial.js')
  })

  it('scopes the attempt axis per unit — two scenarios never merge into one another', async () => {
    writeResult('scenarios/scenario-01', { defect_candidates: [netCandidate('https://env/a.js', 404)] })
    writeResult('scenarios/scenario-02', { defect_candidates: [netCandidate('https://env/a.js', 404)] })
    await runCandidateTriage({ runDir })
    const defects = await readDefects(join(runDir, 'product_defects.jsonl'))
    expect(defects.map((d) => d.scenario_id).sort()).toEqual(['scenario-01', 'scenario-02'])
    // Same failure, same fingerprint — Stage 9's fingerprint dedup is what collapses them.
    expect(new Set(defects.map((d) => d.fingerprint)).size).toBe(1)
  })

  it('is idempotent — a re-run of Stage 8 rewrites the store rather than doubling it', async () => {
    writeResult('scenarios/scenario-01', { defect_candidates: [netCandidate('https://env/a.js', 404)] })
    await runCandidateTriage({ runDir })
    const first = readFileSync(join(runDir, 'product_defects.jsonl'), 'utf8')
    await runCandidateTriage({ runDir, now: () => '2026-07-31T00:00:00.000Z' })
    const again = await readDefects(join(runDir, 'product_defects.jsonl'))
    expect(again.length).toBe(1)
    expect(first.split('\n').filter(Boolean).length).toBe(1)
  })

  it('survives an unreadable result.json without losing the units around it and reports the failure', async () => {
    mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'), '{ not json', 'utf8')
    writeResult('scenarios/scenario-02', { defect_candidates: [netCandidate('https://env/a.js', 404)] })
    const summary = await runCandidateTriage({ runDir })
    expect(summary.defectCount).toBe(1)
    expect(summary.triageFailureCount).toBe(1)
    const report = JSON.parse(readFileSync(join(runDir, 'defect_candidates_triage.json'), 'utf8'))
    expect(report.triage_failures[0]).toMatchObject({
      scenario_id: 'scenario-01',
      code: 'RESULT_UNREADABLE',
    })
    expect(report.triage_failures[0].detail).toMatch(/scenario-01\/result\.json is not parsable JSON/)
  })

  it('reports what an allowlist suppressed instead of dropping it silently', async () => {
    writeResult('scenarios/scenario-01', {
      defect_candidates: [netCandidate('https://env/expected.js', 404), netCandidate('https://env/real.js', 404)],
    })
    const summary = await runCandidateTriage({ runDir, allowlist: [{ urlPattern: 'expected.js' }] })
    expect(summary.defectCount).toBe(1)
    expect(summary.suppressedCount).toBe(1)
  })

  it('serializes suppression counts without suppressed candidate URLs or message bodies', async () => {
    writeResult('scenarios/scenario-01', {
      defect_candidates: [netCandidate('https://env/suppressed-secret.js', 404)],
    })

    await runCandidateTriage({ runDir, allowlist: [{ urlPattern: 'suppressed-secret.js' }] })

    const serialized = readFileSync(join(runDir, 'defect_candidates_triage.json'), 'utf8')
    expect(serialized).not.toContain('suppressed-secret.js')
    expect(serialized).not.toContain('Not Found')
  })

  it('persists raw, allowlisted, deduplicated, surviving and malformed counts without rewriting raw results', async () => {
    const result = {
      scenario_id: 'scenario-01',
      defect_candidates: [
        netCandidate('https://env/expected.js', 404),
        netCandidate('https://env/duplicate.js', 404),
        netCandidate('https://env/duplicate.js', 404),
        { source: 'console', channel: 'network', message: 'mismatch', ts: 5 },
      ],
    }
    writeResult('scenarios/scenario-01', result)
    const original = readFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'), 'utf8')

    await runCandidateTriage({ runDir, allowlist: [{ urlPattern: 'expected.js' }] })

    const report = JSON.parse(readFileSync(join(runDir, 'defect_candidates_triage.json'), 'utf8'))
    expect(report.counts).toEqual({
      raw_candidates: 4,
      valid_candidates: 3,
      allowlisted_candidates: 1,
      deduplicated_candidates: 1,
      fallback_suppressed_candidates: 0,
      surviving_product_defect_candidates: 1,
      triage_failures: 1,
    })
    expect(readFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'), 'utf8')).toBe(original)
  })

  it('groups surviving fingerprints and keeps unmatched 401/503/bundle failures visible', async () => {
    const original = {
      scenario_id: 'scenario-01',
      status: 'pass',
      defect_candidates: [
        netCandidate('https://env/static/chunk-app.js', 404),
        netCandidate('https://env/api/session', 401),
        { ...netCandidate('https://env/api/model', 503), message: 'Service Unavailable' },
      ],
    }
    writeResult('scenarios/scenario-01', original)
    writeResult('scenarios/scenario-02', {
      scenario_id: 'scenario-02',
      defect_candidates: [netCandidate('https://env/static/chunk-app.js', 404)],
    })
    const before = readFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'), 'utf8')

    const summary = await runCandidateTriage({ runDir })
    const report = JSON.parse(readFileSync(join(runDir, 'defect_candidates_triage.json'), 'utf8'))
    const defects = await readDefects(join(runDir, 'product_defects.jsonl'))
    const byStatus = new Map(defects.map((d) => [d.evidence.status, d]))
    const bundleGroup = report.groups.find((group) => group.representative.url.endsWith('chunk-app.js'))

    expect(summary.defectCount).toBe(4)
    expect(byStatus.get(401).evidence.url).toBe('https://env/api/session')
    expect(byStatus.get(503).evidence.url).toBe('https://env/api/model')
    expect(bundleGroup.count).toBe(2)
    expect(bundleGroup.members).toEqual([
      join(runDir, 'scenarios', 'scenario-01', 'result.json'),
      join(runDir, 'scenarios', 'scenario-02', 'result.json'),
    ])
    expect(readFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'), 'utf8')).toBe(before)
  })

  it('suppresses a surviving candidate only with exact fingerprint plus same-attempt fallback evidence', async () => {
    const recovered = netCandidate('https://env/static/chunk-fallback.js', 404)
    const unmatched = netCandidate('https://env/static/chunk-app.js', 404)
    writeResult('scenarios/scenario-01/attempts/1', {
      scenario_id: 'scenario-01',
      defect_candidates: [recovered, unmatched],
      successful_fallbacks: [{
        signal: recovered,
        kind: 'fallback_succeeded',
      }],
    })

    const summary = await runCandidateTriage({ runDir })
    const defects = await readDefects(join(runDir, 'product_defects.jsonl'))
    const report = JSON.parse(readFileSync(join(runDir, 'defect_candidates_triage.json'), 'utf8'))

    expect(summary.defectCount).toBe(1)
    expect(defects.map((d) => d.evidence.url)).toEqual(['https://env/static/chunk-app.js'])
    expect(report.counts.fallback_suppressed_candidates).toBe(1)
    expect(report.counts.surviving_product_defect_candidates).toBe(1)
  })

  it('removes a stale derived defect store when a rerun has no surviving candidates', async () => {
    writeResult('scenarios/scenario-01', { defect_candidates: [netCandidate('https://env/a.js', 404)] })
    await runCandidateTriage({ runDir })
    expect(existsSync(join(runDir, 'product_defects.jsonl'))).toBe(true)

    writeResult('scenarios/scenario-01', { scenario_id: 'scenario-01', status: 'pass' })
    await runCandidateTriage({ runDir })
    expect(existsSync(join(runDir, 'product_defects.jsonl'))).toBe(false)
  })
})
