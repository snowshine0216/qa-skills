import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluate } from '../phase3.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIXTURE_RUN_DIR = resolve(__dirname, '..', '..', 'fixtures', 'BCIN-7289')

describe('perPhase/phase3 — coverage mapping', () => {
  it('passes on the BCIN-7289 fixture', async () => {
    const result = await evaluate({
      runDir: FIXTURE_RUN_DIR,
      featureId: 'BCIN-7289',
      task: { feature_id: 'BCIN-7289' },
      run: {},
    })

    expect(result.phase).toBe('phase3')
    expect(result.missing).toBe(false)
    expect(result.validators.find((v) => v.name === 'coverage_ledger_present').ok).toBe(true)
    expect(result.validators.find((v) => v.name === 'all_canonical_layers_referenced').ok).toBe(true)
    expect(result.validators.find((v) => v.name === 'every_feature_has_scenarios').ok).toBe(true)
    expect(result.quantitative.canonical_layers_referenced).toBeGreaterThanOrEqual(7)
    expect(result.quantitative.scenario_units_count).toBeGreaterThan(50)
    expect(result.quantitative.coverage_candidate_count).toBeGreaterThan(20)
    expect(result.artifact_paths).toContain('context/coverage_ledger_BCIN-7289.md')
  })

  it('reports missing artifact when ledger is absent', async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), 'phase3-empty-'))
    mkdirSync(join(tmpDir, 'context'), { recursive: true })

    const result = await evaluate({
      runDir: tmpDir,
      featureId: 'NOPE-1',
      task: { feature_id: 'NOPE-1' },
      run: {},
    })

    expect(result.missing).toBe(true)
    expect(result.validators.find((v) => v.name === 'coverage_ledger_present').ok).toBe(false)
  })

  it('detects orphan features when scenario units section is empty', async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), 'phase3-orphan-'))
    mkdirSync(join(tmpDir, 'context'), { recursive: true })
    writeFileSync(
      join(tmpDir, 'context', 'coverage_ledger_X-1.md'),
      '# Coverage Ledger — X-1\n\n## Scenario Units\n\n*(empty)*\n\n## Mandatory Coverage Candidates\n\n*(empty)*\n',
      'utf8',
    )

    const result = await evaluate({
      runDir: tmpDir,
      featureId: 'X-1',
      task: { feature_id: 'X-1' },
      run: {},
    })

    expect(result.missing).toBe(false)
    expect(result.validators.find((v) => v.name === 'every_feature_has_scenarios').ok).toBe(false)
  })
})
