import { describe, it, expect } from 'vitest'
import { parseUsageBlock, parseUsageSidecar, collectUsageReports } from '../usageParser.mjs'
import { parseAgentUsageBlock, collectUsageReportsWithFallback } from '../usageParser.mjs'
import { estimateTokensFromText } from '../tokenEstimator.mjs'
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

describe('parseAgentUsageBlock', () => {
  it('extracts total_tokens from Agent <usage> block', () => {
    const content = [
      'Agent output here',
      '',
      '<usage>total_tokens: 24370 tool_uses: 5 duration_ms: 45200</usage>',
    ].join('\n')
    expect(parseAgentUsageBlock(content)).toEqual({
      input: 0,
      output: 24370,
      cache_read: 0,
      cache_creation: 0,
      tool_uses: 5,
      duration_ms: 45200,
    })
  })

  it('returns null when no <usage> block present', () => {
    expect(parseAgentUsageBlock('Agent output with no usage block')).toBeNull()
  })

  it('returns null when total_tokens is missing', () => {
    const content = '<usage>tool_uses: 3 duration_ms: 1200</usage>'
    expect(parseAgentUsageBlock(content)).toBeNull()
  })

  it('handles missing tool_uses and duration_ms gracefully', () => {
    const content = '<usage>total_tokens: 1500</usage>'
    expect(parseAgentUsageBlock(content)).toEqual({
      input: 0,
      output: 1500,
      cache_read: 0,
      cache_creation: 0,
      tool_uses: 0,
      duration_ms: 0,
    })
  })

  it('handles malformed XML gracefully', () => {
    const content = '<usage>total_tokens: 1500 unclosed'
    expect(parseAgentUsageBlock(content)).toBeNull()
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

describe('collectUsageReportsWithFallback', () => {
  it('prefers ## Usage block when present (source=block)', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-fallback-'))
    try {
      await writeFile(join(runDir, 'phase4a.md'),
        '# Draft\n\ncontent here\n\n## Usage\n\n- input_tokens: 100\n- output_tokens: 200\n',
        'utf8')
      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: { phase4a: 'phase4a.md' },
        estimator: estimateTokensFromText,
      })
      expect(reports).toEqual([{
        stage: 'phase4a',
        attempt: 1,
        tokens: { input: 100, output: 200, cache_read: 0, cache_creation: 0 },
        source: 'block',
      }])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('falls back to estimator when file exists but has no ## Usage block', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-fallback-'))
    try {
      // 40-char file → ~10 output tokens by estimator
      await writeFile(join(runDir, 'phase4a.md'), 'x'.repeat(40), 'utf8')
      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: { phase4a: 'phase4a.md' },
        estimator: estimateTokensFromText,
      })
      expect(reports).toEqual([{
        stage: 'phase4a',
        attempt: 1,
        tokens: { input: 0, output: 10, cache_read: 0, cache_creation: 0 },
        source: 'estimated',
      }])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('omits the stage entirely when the file is missing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-fallback-'))
    try {
      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: { phase4a: 'missing.md' },
        estimator: estimateTokensFromText,
      })
      expect(reports).toEqual([])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('parses .json sidecars (source=usage.json) without calling estimator', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-fallback-'))
    try {
      await writeFile(join(runDir, 'usage_phase4a.json'),
        JSON.stringify({ input_tokens: 5, output_tokens: 7 }), 'utf8')
      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: { phase4a: 'usage_phase4a.json' },
        estimator: estimateTokensFromText,
      })
      expect(reports[0].tokens).toEqual({ input: 5, output: 7, cache_read: 0, cache_creation: 0 })
      expect(reports[0].source).toBe('usage.json')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('supports per-stage attempt override for multi-round phases', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-fallback-'))
    try {
      await writeFile(join(runDir, 'phase4a_r2.md'),
        '## Usage\n\n- input_tokens: 3\n- output_tokens: 4\n', 'utf8')
      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: { phase4a: { path: 'phase4a_r2.md', attempt: 2 } },
        estimator: estimateTokensFromText,
      })
      expect(reports[0].attempt).toBe(2)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('prefers Agent <usage> block over estimator when ## Usage block is missing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-fallback-'))
    try {
      const agentOutput = [
        'Agent response content here',
        '',
        '<usage>total_tokens: 12500 tool_uses: 8 duration_ms: 30000</usage>',
      ].join('\n')
      await writeFile(join(runDir, 'dep_classifier_result.md'), agentOutput, 'utf8')
      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: { dep_classification: 'dep_classifier_result.md' },
        estimator: estimateTokensFromText,
      })
      expect(reports).toEqual([{
        stage: 'dep_classification',
        attempt: 1,
        tokens: { input: 0, output: 12500, cache_read: 0, cache_creation: 0, tool_uses: 8, duration_ms: 30000 },
        source: 'agent_usage',
      }])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})
