import { describe, it, expect } from 'vitest'
import { parseUsageBlock, parseUsageSidecar, collectUsageReports } from '../usageParser.mjs'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

describe('parseUsageBlock', () => {
  it('extracts tokens from a trailing ## Usage block', () => {
    const md = [
      '# Report',
      '',
      'body text',
      '',
      '## Usage',
      '',
      '- input_tokens: 2300',
      '- output_tokens: 800',
      '- cache_read_tokens: 100',
      '- cache_creation_tokens: 0',
      '',
    ].join('\n')
    expect(parseUsageBlock(md)).toEqual({
      input: 2300, output: 800, cache_read: 100, cache_creation: 0,
    })
  })

  it('returns null when ## Usage block is absent', () => {
    expect(parseUsageBlock('# Report\n\nno usage block')).toBeNull()
  })

  it('missing keys default to 0', () => {
    const md = '## Usage\n\n- input_tokens: 5\n'
    expect(parseUsageBlock(md)).toEqual({
      input: 5, output: 0, cache_read: 0, cache_creation: 0,
    })
  })

  it('returns null when heading is ## Usage Notes (word-boundary guard)', () => {
    expect(parseUsageBlock('# Report\n\n## Usage Notes\n\n- input_tokens: 99\n')).toBeNull()
  })
})

describe('parseUsageSidecar', () => {
  it('reads JSON object with the four keys', () => {
    const raw = '{"input_tokens": 10, "output_tokens": 20, "cache_read_tokens": 0, "cache_creation_tokens": 0}'
    expect(parseUsageSidecar(raw)).toEqual({
      input: 10, output: 20, cache_read: 0, cache_creation: 0,
    })
  })

  it('returns null on malformed JSON', () => {
    expect(parseUsageSidecar('{not json')).toBeNull()
  })

  it('returns null for JSON arrays', () => {
    expect(parseUsageSidecar('[1,2,3]')).toBeNull()
  })
})

describe('collectUsageReports', () => {
  it('walks a runDir and returns one report per stage with source hint', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'usage-collect-'))
    // Markdown with ## Usage block (dep stage).
    await writeFile(join(dir, 'dep_classifier_result.md'),
      '# dep\n\n## Usage\n\n- input_tokens: 100\n- output_tokens: 50\n', 'utf8')
    // Sidecar JSON (test_plan stage).
    await writeFile(join(dir, 'usage_test_plan.json'),
      '{"input_tokens": 200, "output_tokens": 80, "cache_read_tokens": 40, "cache_creation_tokens": 0}',
      'utf8')

    const reports = await collectUsageReports(dir, {
      stageFiles: {
        dep: 'dep_classifier_result.md',
        test_plan: 'usage_test_plan.json',
      },
    })
    reports.sort((a, b) => a.stage.localeCompare(b.stage))
    expect(reports).toHaveLength(2)
    expect(reports[0]).toMatchObject({ stage: 'dep', source: 'block' })
    expect(reports[0].tokens.input).toBe(100)
    expect(reports[1]).toMatchObject({ stage: 'test_plan', source: 'usage.json' })
    expect(reports[1].tokens.cache_read).toBe(40)
    await rm(dir, { recursive: true, force: true })
  })
})
