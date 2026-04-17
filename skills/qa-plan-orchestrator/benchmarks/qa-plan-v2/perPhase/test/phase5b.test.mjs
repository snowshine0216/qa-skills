import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluate } from '../phase5b.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIXTURE_RUN_DIR = resolve(__dirname, '..', '..', 'fixtures', 'BCIN-7289')

describe('perPhase/phase5b — checkpoint refactor', () => {
  it('passes against the BCIN-7289 fixture', async () => {
    const result = await evaluate({
      runDir: FIXTURE_RUN_DIR,
      featureId: 'BCIN-7289',
      task: { feature_id: 'BCIN-7289' },
      run: {},
    })
    expect(result.missing).toBe(false)
    expect(result.validators.find((v) => v.name === 'verdict_present').ok).toBe(true)
    expect(result.validators.find((v) => v.name === 'all_required_checkpoints_addressed').ok).toBe(true)
    expect(result.validators.find((v) => v.name === 'blocking_decision_documented').ok).toBe(true)
    expect(result.quantitative.verdict).toBe('accept')
    expect(result.quantitative.checkpoints_addressed).toBe(11)
  })

  it('detects missing checkpoints', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'phase5b-'))
    mkdirSync(join(tmp, 'context'), { recursive: true })
    writeFileSync(
      join(tmp, 'context', 'checkpoint_audit_X-1.md'),
      '# Audit\n\nCheckpoint 1: Pass\nCheckpoint 2: Pass\n',
      'utf8',
    )
    writeFileSync(
      join(tmp, 'context', 'checkpoint_delta_X-1.md'),
      '# Delta\n\n## Final Disposition\n\n- accept\n',
      'utf8',
    )
    const result = await evaluate({ runDir: tmp, featureId: 'X-1', task: {}, run: {} })
    expect(result.validators.find((v) => v.name === 'all_required_checkpoints_addressed').ok).toBe(false)
    expect(result.quantitative.missing_checkpoints.length).toBe(9)
  })
})
