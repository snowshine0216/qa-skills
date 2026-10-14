import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { readLiveProgress } from '../../lib/execution-control/liveProgressRepository.mjs'
import { pointerFixture, rewriteContent, rewriteTerminal } from './fixtures/charterRiskLiveFixture.mjs'
const json = (path, value) => writeFileSync(path, canonicalLeanJson(value))
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

describe('live charter risk projection', () => {
  it('projects explored and not-explored charter risk separately from planned coverage', () => {
    const files = pointerFixture()
    const before = readFileSync(join(files.runDir, 'coverage_execution_manifest.json'), 'utf8')
    const progress = readLiveProgress(files.runDir)
    expect(progress.coverage.units).toMatchObject({ total: 1, status_counts: { pending: 1 } })
    expect(progress.exploration_risk).toMatchObject({ availability: 'available', total: 2,
      status_counts: { proposed: 0, running: 0, blocked: 0, inconclusive: 0,
        budget_exhausted: 0, cancelled: 0, passed: 0, finding: 1, not_explored: 1 },
      time: { spent_seconds: 12, outstanding_reserved_seconds: 300,
        refunded_seconds: 288, provenance: 'known' },
      actions: { used: 1, limit: 24, provenance: 'known' } })
    expect(progress.exploration_risk.records.find((row) => row.state === 'not_explored')).toMatchObject({ state: 'not_explored',
      reason: 'feature_absent', planned_credit: false })
    expect(readFileSync(join(files.runDir, 'coverage_execution_manifest.json'), 'utf8')).toBe(before)
  })
  it.each(['missing', 'corrupt', 'stale'])('%s risk journal is unavailable or partial, never verified zero', (mode) => {
    const files = pointerFixture(), path = join(files.runDir, 'exploration', 'risk_journal.jsonl')
    if (mode === 'missing') rmSync(path)
    if (mode === 'corrupt') writeFileSync(path, '{broken\n')
    if (mode === 'stale') writeFileSync(path, canonicalLeanJson({ ...files.record,
      result_sha256: 'f'.repeat(64) }))
    const risk = readLiveProgress(files.runDir).exploration_risk
    expect(['partial', 'unavailable']).toContain(risk.availability)
    expect(risk.status_counts).toBeNull()
    expect(risk.total).toBeNull()
  })
  it.each(['charter', 'auxiliary', 'candidate'])('rejects self-consistent malformed %s authority', (kind) => {
    const files = pointerFixture()
    if (kind === 'charter') rewriteContent(files, files.terminal, kind,
      { ...files.terminal.charter, hypothesis: null })
    if (kind === 'auxiliary') rewriteContent(files, files.terminal, kind,
      { ...files.terminal.auxiliary, schema_version: 'forged' })
    if (kind === 'candidate') rewriteTerminal(files, { ...files.result,
      behavioral_candidates: [{}] })
    const risk = readLiveProgress(files.runDir).exploration_risk
    expect(risk.availability).toBe('partial')
    expect(risk.status_counts).toBeNull()
  })
  it('projects missing applicability as not_explored', () => {
    const files = pointerFixture()
    const { applicability: _applicability, applicability_reason: _reason,
      ...charter } = files.unavailable.charter
    rewriteContent(files, files.unavailable, 'charter', charter)
    const record = readLiveProgress(files.runDir).exploration_risk.records
      .find((row) => row.charter_id === files.unavailable.id)
    expect(record).toMatchObject({ state: 'not_explored', reason: 'applicability_unavailable' })
  })
  it('fails partial instead of throwing on null budget and missing reservation digest', () => {
    const files = pointerFixture(), id = files.terminal.id
    const budgetPath = join(files.runDir, 'exploration', 'action-budgets', `${id}-1.json`)
    json(budgetPath, null)
    const pointerPath = join(files.runDir, 'exploration', 'commits', `${id}.json`)
    const pointer = readJson(pointerPath)
    json(pointerPath, { ...pointer, reservation_identity: { aux_id: id, generation: 1 } })
    let progress
    expect(() => { progress = readLiveProgress(files.runDir) }).not.toThrow()
    expect(progress.exploration_risk).toMatchObject({ availability: 'partial',
      total: null, status_counts: null })
  })
})
