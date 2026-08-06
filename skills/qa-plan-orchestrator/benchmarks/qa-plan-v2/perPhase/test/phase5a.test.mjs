import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluate } from '../phase5a.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIXTURE_RUN_DIR = resolve(__dirname, '..', '..', 'fixtures', 'BCIN-7289')

describe('perPhase/phase5a — review/refactor', () => {
  it('passes against the BCIN-7289 fixture', async () => {
    const result = await evaluate({
      runDir: FIXTURE_RUN_DIR,
      featureId: 'BCIN-7289',
      task: { feature_id: 'BCIN-7289' },
      run: {},
    })
    expect(result.missing).toBe(false)
    expect(result.validators.find((v) => v.name === 'verdict_present').ok).toBe(true)
    expect(result.validators.find((v) => v.name === 'has_coverage_preservation_audit').ok).toBe(true)
    expect(result.quantitative.verdict).toBe('accept')
    expect(result.quantitative.review_notes_citation_count).toBeGreaterThanOrEqual(5)
    expect(result.artifact_paths).toContain('context/review_delta_BCIN-7289.md')
    expect(result.artifact_paths).toContain('context/review_notes_BCIN-7289.md')
  })

  it('reports missing when neither artifact is present', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'phase5a-empty-'))
    mkdirSync(join(tmp, 'context'), { recursive: true })
    const result = await evaluate({ runDir: tmp, featureId: 'X-1', task: {}, run: {} })
    expect(result.missing).toBe(true)
    expect(result.validators.find((v) => v.name === 'review_delta_present').ok).toBe(false)
  })

  it('flags an unrecognised verdict', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'phase5a-bad-'))
    mkdirSync(join(tmp, 'context'), { recursive: true })
    writeFileSync(
      join(tmp, 'context', 'review_delta_X-2.md'),
      '# Review Delta\n\n## Verdict After Refactor\n\nMaybe ship later, who knows\n',
      'utf8',
    )
    writeFileSync(
      join(tmp, 'context', 'review_notes_X-2.md'),
      '# Review Notes\n\n## Coverage Preservation Audit\n\n`section1` `section2` `section3` `section4` `section5`\n',
      'utf8',
    )
    const result = await evaluate({ runDir: tmp, featureId: 'X-2', task: {}, run: {} })
    expect(result.validators.find((v) => v.name === 'verdict_present').ok).toBe(false)
  })

  it('prefers the latest round-specific review artifacts over legacy stable paths', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'phase5a-round-'))
    mkdirSync(join(tmp, 'context'), { recursive: true })
    writeFileSync(join(tmp, 'context', 'review_notes_X-3.md'), '# stale legacy\n', 'utf8')
    writeFileSync(join(tmp, 'context', 'review_delta_X-3.md'), '## Verdict\nreject\n', 'utf8')
    writeFileSync(
      join(tmp, 'context', 'review_notes_X-3_phase5a_r2.md'),
      '# Round 2\n\n## Coverage Preservation Audit\n\n`a` `b` `c` `d` `e`\n',
      'utf8',
    )
    writeFileSync(
      join(tmp, 'context', 'review_delta_X-3_phase5a_r2.md'),
      '# Delta\n\n## Verdict After Refactor\n\naccept\n',
      'utf8',
    )
    const result = await evaluate({ runDir: tmp, featureId: 'X-3', task: {}, run: {} })
    expect(result.missing).toBe(false)
    expect(result.quantitative.verdict).toBe('accept')
    expect(result.artifact_paths.some((p) => p.includes('phase5a_r2'))).toBe(true)
  })
})
