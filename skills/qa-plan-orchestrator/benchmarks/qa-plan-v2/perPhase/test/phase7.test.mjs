import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluate } from '../phase7.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIXTURE_RUN_DIR = resolve(__dirname, '..', '..', 'fixtures', 'BCIN-7289')

function makeFinalizedRunDir(featureId, opts = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'phase7-'))
  mkdirSync(join(tmp, 'context'), { recursive: true })
  if (opts.qaPlanFinal !== false) {
    writeFileSync(join(tmp, 'qa_plan_final.md'), opts.qaPlanFinalContent || '# Final Plan\n', 'utf8')
  }
  if (opts.finalizationRecord !== false) {
    writeFileSync(
      join(tmp, 'context', `finalization_record_${featureId}.md`),
      opts.finalizationRecordContent || '# Finalization Record\n\n- Source: drafts/qa_plan_phase6_r1.md\n',
      'utf8',
    )
  }
  if (opts.finalPlanSummary !== false) {
    writeFileSync(
      join(tmp, 'context', `final_plan_summary_${featureId}.md`),
      '# Summary\n\nLooks good.\n',
      'utf8',
    )
  }
  return tmp
}

describe('perPhase/phase7 — finalization', () => {
  it('passes against the BCIN-7289 fixture (finalization artifacts present)', async () => {
    const result = await evaluate({
      runDir: FIXTURE_RUN_DIR,
      featureId: 'BCIN-7289',
      task: { feature_id: 'BCIN-7289' },
      run: {},
    })
    // qa_plan_final.md isn't in the fixture (only context/ and expected/ are
    // snapshotted) — we expect missing=true but the record + summary checks
    // should still pass independently.
    expect(result.validators.find((v) => v.name === 'finalization_record_present').ok).toBe(true)
    expect(result.validators.find((v) => v.name === 'final_plan_summary_present').ok).toBe(true)
    expect(result.validators.find((v) => v.name === 'finalization_record_has_source').ok).toBe(true)
  })

  it('passes when all three finalization artifacts are present', async () => {
    const tmp = makeFinalizedRunDir('X-1')
    const result = await evaluate({ runDir: tmp, featureId: 'X-1', task: {}, run: {} })
    expect(result.missing).toBe(false)
    expect(result.validators.every((v) => v.ok)).toBe(true)
    expect(result.quantitative.qa_plan_final_byte_size).toBeGreaterThan(0)
  })

  it('flags missing Source line in finalization record', async () => {
    const tmp = makeFinalizedRunDir('X-2', {
      finalizationRecordContent: '# Record\n\nNo source line.\n',
    })
    const result = await evaluate({ runDir: tmp, featureId: 'X-2', task: {}, run: {} })
    expect(result.validators.find((v) => v.name === 'finalization_record_has_source').ok).toBe(false)
  })
})
