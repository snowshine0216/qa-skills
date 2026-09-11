import { describe, it, expect, vi } from 'vitest'
import { parseUsageBlock, parseUsageSidecar, collectUsageReports } from '../usageParser.mjs'
import { parseAgentUsageBlock, collectUsageReportsWithFallback } from '../usageParser.mjs'
import { estimateTokensFromText } from '../tokenEstimator.mjs'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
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

  it('returns null when ## Usage contains no valid token lines', () => {
    expect(parseUsageBlock('## Usage\n\nnot a token line\n')).toBeNull()
  })

  it('returns null when heading is ## Usage Notes (word-boundary guard)', () => {
    expect(parseUsageBlock('# Report\n\n## Usage Notes\n\n- input_tokens: 99\n')).toBeNull()
  })

  it('treats negative token lines as invalid usage data', () => {
    const md = '## Usage\n\n- input_tokens: -5\n- output_tokens: -2\n'
    expect(parseUsageBlock(md)).toBeNull()
  })

  it('parses a total-only ## Usage section with total_tokens: and no dash list', () => {
    const md = '## Usage\n\ntotal_tokens: 24370\n'
    expect(parseUsageBlock(md)).toEqual({ total_tokens: 24370 })
  })

  it('does not treat <usage> inner total_tokens as a total-only markdown section', () => {
    const md = [
      'Output...',
      '',
      '## Usage',
      '<usage>',
      'total_tokens: 100',
      'tool_uses: 5',
      'duration_ms: 1000',
      '</usage>',
      '',
    ].join('\n')
    expect(parseUsageBlock(md)).toBeNull()
  })

  it('still parses a markdown total_tokens line that is not inside <usage> tags', () => {
    const md = [
      '## Usage',
      '',
      'total_tokens: 24370',
      '',
      '<usage>',
      'total_tokens: 100',
      'tool_uses: 5',
      'duration_ms: 1000',
      '</usage>',
    ].join('\n')
    expect(parseUsageBlock(md)).toEqual({ total_tokens: 24370 })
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

  it('returns null when recognized token keys are not numeric values', () => {
    expect(parseUsageSidecar('{"input_tokens":"7"}')).toBeNull()
  })

  it('preserves total_tokens when present in the sidecar', () => {
    const raw = '{"input_tokens": 10, "output_tokens": 20, "cache_read_tokens": 0, "cache_creation_tokens": 0, "total_tokens": 99}'
    expect(parseUsageSidecar(raw)).toEqual({
      input: 10, output: 20, cache_read: 0, cache_creation: 0, total_tokens: 99,
    })
  })

  it('returns null when recognized token keys are negative numbers', () => {
    expect(parseUsageSidecar('{"input_tokens":-7,"output_tokens":-3}')).toBeNull()
  })

  it('copies duration_ms and timing_source from the sidecar when present', () => {
    const raw = JSON.stringify({
      input_tokens: 6170,
      output_tokens: 2082,
      cache_read_tokens: 0,
      cache_creation_tokens: 0,
      duration_ms: 1304165,
      timing_source: 'orchestrator_envelope',
      tokens_source: 'estimated_chars_div_4',
    })
    expect(parseUsageSidecar(raw)).toMatchObject({
      input: 6170,
      output: 2082,
      cache_read: 0,
      cache_creation: 0,
      duration_ms: 1304165,
      timing_source: 'orchestrator_envelope',
    })
  })
})

describe('parseAgentUsageBlock', () => {
  it('returns total_tokens/tool_uses/duration_ms — not fake input/output', () => {
    const content = [
      'Agent output here',
      '',
      '<usage>total_tokens: 24370 tool_uses: 5 duration_ms: 45200</usage>',
    ].join('\n')
    expect(parseAgentUsageBlock(content)).toEqual({
      total_tokens: 24370,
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

  it('defaults optional fields to 0 when absent', () => {
    const content = '<usage>total_tokens: 1500</usage>'
    expect(parseAgentUsageBlock(content)).toEqual({
      total_tokens: 1500,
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

  it('carries sidecar duration_ms and timing_source onto the collected report', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'usage-timing-'))
    try {
      await writeFile(join(dir, 'usage.json'), JSON.stringify({
        input_tokens: 6170,
        output_tokens: 2082,
        cache_read_tokens: 0,
        cache_creation_tokens: 0,
        duration_ms: 1304165,
        timing_source: 'orchestrator_envelope',
        tokens_source: 'estimated_chars_div_4',
      }), 'utf8')
      const reports = await collectUsageReports(dir, {
        stageFiles: { 'execution::scenario-01': 'usage.json' },
      })
      expect(reports).toHaveLength(1)
      expect(reports[0].duration_ms).toBe(1304165)
      expect(reports[0].timing_source).toBe('orchestrator_envelope')
      expect(reports[0].source).toBe('estimated_chars_div_4')
      expect(reports[0].tokens).toEqual({
        input: 6170, output: 2082, cache_read: 0, cache_creation: 0,
      })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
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

  it('preserves exact/estimated provenance from structured usage sidecars', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-fallback-'))
    try {
      await writeFile(join(runDir, 'exact.usage.json'), JSON.stringify({
        schema_version: 1, source: 'exact', input_tokens: 5, output_tokens: 7,
      }), 'utf8')
      await writeFile(join(runDir, 'estimated.usage.json'), JSON.stringify({
        schema_version: 1, source: 'estimated', input_tokens: 11, output_tokens: 13,
      }), 'utf8')
      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: { exact: 'exact.usage.json', estimated: 'estimated.usage.json' },
        estimator: estimateTokensFromText,
      })
      expect(reports.map(({ source }) => source)).toEqual(['exact', 'estimated'])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('preserves tokens_source estimated_chars_div_4 as the report source', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-fallback-'))
    try {
      await writeFile(join(runDir, 'usage_phase4a.json'), JSON.stringify({
        input_tokens: 6170,
        output_tokens: 2082,
        duration_ms: 1304165,
        timing_source: 'orchestrator_envelope',
        tokens_source: 'estimated_chars_div_4',
      }), 'utf8')
      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: { phase4a: 'usage_phase4a.json' },
        estimator: estimateTokensFromText,
      })
      expect(reports[0].source).toBe('estimated_chars_div_4')
      expect(reports[0].duration_ms).toBe(1304165)
      expect(reports[0].timing_source).toBe('orchestrator_envelope')
      expect(reports[0].tokens).toEqual({
        input: 6170, output: 2082, cache_read: 0, cache_creation: 0,
      })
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
        tokens: { total_tokens: 12500, tool_uses: 8, duration_ms: 30000 },
        source: 'agent_usage',
      }])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('keeps Agent <usage> tool_uses and duration_ms when the block sits under ## Usage', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-fallback-'))
    try {
      const agentOutput = [
        'Agent response content here',
        '',
        '## Usage',
        '<usage>',
        'total_tokens: 12500',
        'tool_uses: 8',
        'duration_ms: 30000',
        '</usage>',
      ].join('\n')
      await writeFile(join(runDir, 'dep_classifier_result.md'), agentOutput, 'utf8')
      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: { dep_classification: 'dep_classifier_result.md' },
        estimator: estimateTokensFromText,
      })
      expect(reports).toEqual([{
        stage: 'dep_classification',
        attempt: 1,
        tokens: { total_tokens: 12500, tool_uses: 8, duration_ms: 30000 },
        source: 'agent_usage',
      }])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})

describe('collectUsageReportsWithFallback — strict candidate mode', () => {
  it('prefers run_usage.json over run_usage.md when both exist', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-strict-'))
    try {
      await writeFile(join(runDir, 'run_usage.json'), JSON.stringify({
        input_tokens: 7,
        output_tokens: 3,
        cache_read_tokens: 1,
        cache_creation_tokens: 0,
      }), 'utf8')
      await writeFile(join(runDir, 'run_usage.md'),
        '## Usage\n\n- input_tokens: 99\n- output_tokens: 1\n',
        'utf8')

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: {
          __run__: { candidates: ['run_usage.json', 'run_usage.md'], attempt: 1 },
        },
        allowAgentUsageBlocks: false,
      })

      expect(reports).toHaveLength(1)
      expect(reports).toEqual([{
        stage: '__run__',
        attempt: 1,
        tokens: { input: 7, output: 3, cache_read: 1, cache_creation: 0 },
        source: 'usage.json',
      }])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('stops on a malformed preferred candidate and emits one warning', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-strict-'))
    try {
      const warnings = []

      await writeFile(join(runDir, 'run_usage.json'), '{"input_tokens":', 'utf8')
      await writeFile(join(runDir, 'run_usage.md'),
        '## Usage\n\n- input_tokens: 9\n- output_tokens: 4\n',
        'utf8')

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: {
          __run__: { candidates: ['run_usage.json', 'run_usage.md'], attempt: 1 },
        },
        allowAgentUsageBlocks: false,
        onWarning: (message) => warnings.push(message),
      })

      expect(reports).toEqual([])
      expect(warnings).toEqual([
        '[cost-tracker] malformed usage artifact: run_usage.json',
      ])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('does not estimate or fall through when a strict preferred candidate is malformed', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-strict-'))
    try {
      const warnings = []

      await writeFile(join(runDir, 'run_usage.json'), '{"input_tokens":', 'utf8')
      await writeFile(join(runDir, 'run_usage.md'),
        '## Usage\n\n- input_tokens: 9\n- output_tokens: 4\n',
        'utf8')

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: {
          __run__: { candidates: ['run_usage.json', 'run_usage.md'], attempt: 1 },
        },
        allowAgentUsageBlocks: false,
        estimator: estimateTokensFromText,
        onWarning: (message) => warnings.push(message),
      })

      expect(reports).toEqual([])
      expect(warnings).toEqual([
        '[cost-tracker] malformed usage artifact: run_usage.json',
      ])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('does not estimate malformed strict markdown candidates', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-strict-'))
    try {
      const warnings = []
      const estimator = vi.fn(() => ({
        input: 0,
        output: 10,
        cache_read: 0,
        cache_creation: 0,
      }))

      await writeFile(join(runDir, 'run_usage.md'), 'plain text without usage metadata', 'utf8')

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: {
          __run__: { candidates: ['run_usage.md'], attempt: 1 },
        },
        allowAgentUsageBlocks: false,
        estimator,
        onWarning: (message) => warnings.push(message),
      })

      expect(reports).toEqual([])
      expect(warnings).toEqual([
        '[cost-tracker] malformed usage artifact: run_usage.md',
      ])
      expect(estimator).not.toHaveBeenCalled()
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('falls through to the next strict candidate when the preferred file is missing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-strict-'))
    try {
      const warnings = []

      await writeFile(join(runDir, 'run_usage.md'),
        '## Usage\n\n- input_tokens: 5\n- output_tokens: 2\n',
        'utf8')

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: {
          __run__: { candidates: ['run_usage.json', 'run_usage.md'], attempt: 1 },
        },
        allowAgentUsageBlocks: false,
        onWarning: (message) => warnings.push(message),
      })

      expect(reports).toEqual([{
        stage: '__run__',
        attempt: 1,
        tokens: { input: 5, output: 2, cache_read: 0, cache_creation: 0 },
        source: 'block',
      }])
      expect(warnings).toEqual([])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('ignores <usage> blocks when strict mode disables agent usage parsing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-strict-'))
    try {
      const warnings = []
      await writeFile(join(runDir, 'run_usage.md'),
        '<usage>total_tokens: 1500 tool_uses: 2 duration_ms: 1000</usage>',
        'utf8')

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: {
          __run__: { candidates: ['run_usage.md'], attempt: 1 },
        },
        allowAgentUsageBlocks: false,
        onWarning: (message) => warnings.push(message),
      })

      expect(reports).toEqual([])
      expect(warnings).toEqual([
        '[cost-tracker] malformed usage artifact: run_usage.md',
      ])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})

describe('collectUsageReportsWithFallback ordered candidate objects', () => {
  it('uses summary usage before draft estimate', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'usage-candidates-'))
    try {
      await mkdir(join(runDir, 'drafts'), { recursive: true })
      await writeFile(join(runDir, 'phase4b_output_r2.md'), '## Usage\n\n- input_tokens: 10\n- output_tokens: 20\n')
      await writeFile(join(runDir, 'drafts', 'qa_plan_phase4b_r2.md'), 'x'.repeat(1000))

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: {
          'phase4b::attempt::2': {
            stage: 'phase4b',
            attempt: 2,
            candidates: [
              { path: 'phase4b_output_r2.md', estimate: false },
              { path: 'drafts/qa_plan_phase4b_r2.md', estimate: true },
            ],
          },
        },
        estimator: () => ({ input: 0, output: 250, cache_read: 0, cache_creation: 0 }),
      })

      expect(reports).toEqual([{
        stage: 'phase4b',
        attempt: 2,
        tokens: { input: 10, output: 20, cache_read: 0, cache_creation: 0 },
        source: 'block',
      }])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('falls back to draft estimate when summary is missing or has no usage', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'usage-candidates-'))
    try {
      await mkdir(join(runDir, 'drafts'), { recursive: true })
      await writeFile(join(runDir, 'phase6_output_r3.md'), 'completed without usage block')
      await writeFile(join(runDir, 'drafts', 'qa_plan_phase6_r3.md'), 'x'.repeat(400))

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: {
          'phase6::attempt::3': {
            stage: 'phase6',
            attempt: 3,
            candidates: [
              { path: 'phase6_output_r3.md', estimate: false },
              { path: 'drafts/qa_plan_phase6_r3.md', estimate: true },
            ],
          },
        },
        estimator: () => ({ input: 0, output: 100, cache_read: 0, cache_creation: 0 }),
      })

      expect(reports[0]).toMatchObject({
        stage: 'phase6',
        attempt: 3,
        source: 'estimated',
        tokens: { input: 0, output: 100, cache_read: 0, cache_creation: 0 },
      })
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('falls back to draft estimate when summary usage block reports all zeros', async () => {
    // Regression: BCIN-7624 phase5b and phase6 reported tokens_source=block with
    // all-zero counts because the LLM produced an empty/skeletal usage block.
    // When the orchestrator detects a zero-only usage block, it must fall through
    // to the next candidate (estimator) rather than silently recording zeros.
    const runDir = await mkdtemp(join(tmpdir(), 'usage-zero-fallback-'))
    try {
      await mkdir(join(runDir, 'drafts'), { recursive: true })
      await writeFile(
        join(runDir, 'phase6_output_r1.md'),
        '## Usage\n\n- input_tokens: 0\n- output_tokens: 0\n- cache_read_tokens: 0\n- cache_creation_tokens: 0\n',
      )
      await writeFile(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), 'x'.repeat(400))

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: {
          'phase6::attempt::1': {
            stage: 'phase6',
            attempt: 1,
            candidates: [
              { path: 'phase6_output_r1.md', estimate: false },
              { path: 'drafts/qa_plan_phase6_r1.md', estimate: true },
            ],
          },
        },
        estimator: estimateTokensFromText,
      })

      expect(reports[0]).toMatchObject({
        stage: 'phase6',
        attempt: 1,
        source: 'estimated_fallback',
      })
      expect(reports[0].tokens.output).toBeGreaterThan(0)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('falls back to estimator on the same file when usage block reports all zeros and no other candidate exists', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'usage-zero-fallback-single-'))
    try {
      const body = 'A'.repeat(800)
      const md = `${body}\n\n## Usage\n\n- input_tokens: 0\n- output_tokens: 0\n`
      await writeFile(join(runDir, 'phase4a_output_r1.md'), md)

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: { phase4a: 'phase4a_output_r1.md' },
        estimator: estimateTokensFromText,
      })

      expect(reports[0].source).toBe('estimated_fallback')
      expect(reports[0].tokens.output).toBeGreaterThan(0)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('estimates input tokens from a prompt sidecar when output is also estimated', async () => {
    // Orchestrator-side prompt capture: when spawnAgents writes <outputFile>.prompt.txt,
    // the cost-tracker should use it to estimate input tokens during fallback.
    const runDir = await mkdtemp(join(tmpdir(), 'usage-prompt-sidecar-'))
    try {
      await writeFile(join(runDir, 'phase6_output_r1.md'), 'Result body content here\n\n## Usage\n\n- input_tokens: 0\n- output_tokens: 0\n')
      await writeFile(join(runDir, 'phase6_output_r1.md.prompt.txt'), 'X'.repeat(4000))

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: {
          phase6: {
            stage: 'phase6',
            attempt: 1,
            candidates: [{ path: 'phase6_output_r1.md', estimate: true }],
          },
        },
        estimator: estimateTokensFromText,
      })

      expect(reports[0].source).toBe('estimated_fallback')
      // 4000 chars / 4 ≈ 1000 input tokens
      expect(reports[0].tokens.input).toBeGreaterThanOrEqual(900)
      expect(reports[0].tokens.input).toBeLessThanOrEqual(1100)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('finds prompt sidecar at an EARLIER candidate when later candidate is the estimator target', async () => {
    // BCIN-7624 real flow: candidate 1 (phase6_output_rN.md) has a zero-only
    // ## Usage block and a `<file>.prompt.txt` sidecar from spawnAgents.
    // Candidate 2 (drafts/qa_plan_phase6_rN.md) is the estimator target.
    // The sidecar lives next to candidate 1, not next to the draft — but the
    // augmenter must still find it so input_tokens > 0.
    const runDir = await mkdtemp(join(tmpdir(), 'usage-prompt-sidecar-propagate-'))
    try {
      await mkdir(join(runDir, 'drafts'), { recursive: true })
      await writeFile(
        join(runDir, 'phase6_output_r1.md'),
        '## Usage\n\n- input_tokens: 0\n- output_tokens: 0\n',
      )
      await writeFile(join(runDir, 'phase6_output_r1.md.prompt.txt'), 'P'.repeat(2000))
      await writeFile(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), 'D'.repeat(500))

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: {
          'phase6::attempt::1': {
            stage: 'phase6',
            attempt: 1,
            candidates: [
              { path: 'phase6_output_r1.md', estimate: false },
              { path: 'drafts/qa_plan_phase6_r1.md', estimate: true },
            ],
          },
        },
        estimator: estimateTokensFromText,
      })

      expect(reports[0].source).toBe('estimated_fallback')
      // 2000 chars / 4 ≈ 500 input tokens — coming from candidate 1's sidecar
      expect(reports[0].tokens.input).toBeGreaterThanOrEqual(400)
      expect(reports[0].tokens.input).toBeLessThanOrEqual(600)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})
