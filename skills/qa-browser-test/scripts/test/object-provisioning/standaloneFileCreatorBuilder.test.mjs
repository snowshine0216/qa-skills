import { describe, it, expect } from 'vitest'
import { buildStandaloneFileCreatorPrompt, buildStandaloneFileCreatorRequest } from '../../lib/object-provisioning/standaloneFileCreatorBuilder.mjs'

const CSV_FILE_ENTRY = {
  name: 'test_prompt_3col.csv',
  target_path: 'test-data/test_prompt_3col.csv',
  format: 'csv',
  creation_spec: {
    columns: ['year', 'month', 'day'],
    rows: [['2024', '01', '01'], ['2024', '01', '02']],
  },
  when_to_use: 'Scenarios 12 and 14 import this to test 3-column prompt values.',
  scenarios: ['scenario-12', 'scenario-14'],
  created: false,
}

const TEXT_FILE_ENTRY = {
  name: 'test_5values.txt',
  target_path: 'test-data/test_5values.txt',
  format: 'text',
  creation_spec: { content: 'value1\nvalue2\nvalue3\nvalue4\nvalue5' },
  when_to_use: 'Scenario 03 reads this file for attribute values.',
  scenarios: ['scenario-03'],
  created: false,
}

describe('buildStandaloneFileCreatorPrompt', () => {
  it('includes the file name', () => {
    const prompt = buildStandaloneFileCreatorPrompt(CSV_FILE_ENTRY, '/run/dir', {
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(prompt).toContain('test_prompt_3col.csv')
  })

  it('includes the absolute target path', () => {
    const prompt = buildStandaloneFileCreatorPrompt(CSV_FILE_ENTRY, '/run/dir', {
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(prompt).toContain('/run/dir/test-data/test_prompt_3col.csv')
  })

  it('includes the creation spec as JSON', () => {
    const prompt = buildStandaloneFileCreatorPrompt(CSV_FILE_ENTRY, '/run/dir', {
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(prompt).toContain('"columns"')
    expect(prompt).toContain('year')
    expect(prompt).toContain('month')
    expect(prompt).toContain('day')
  })

  it('includes the when_to_use description', () => {
    const prompt = buildStandaloneFileCreatorPrompt(CSV_FILE_ENTRY, '/run/dir', {
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(prompt).toContain('3-column prompt values')
  })

  it('includes CSV format instruction', () => {
    const prompt = buildStandaloneFileCreatorPrompt(CSV_FILE_ENTRY, '/run/dir', {
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(prompt).toContain('CSV')
    expect(prompt).toContain('header row')
    expect(prompt).toContain('data rows')
  })

  it('says the directory already exists, do not run mkdir', () => {
    const prompt = buildStandaloneFileCreatorPrompt(CSV_FILE_ENTRY, '/run/dir', {
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(prompt).toContain('already exists')
    expect(prompt).not.toContain('mkdir')
  })

  it('includes the format field', () => {
    const prompt = buildStandaloneFileCreatorPrompt(CSV_FILE_ENTRY, '/run/dir', {
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(prompt).toContain('csv')
  })

  it('handles text format correctly', () => {
    const prompt = buildStandaloneFileCreatorPrompt(TEXT_FILE_ENTRY, '/run/dir', {
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(prompt).toContain('test_5values.txt')
    expect(prompt).toContain('/run/dir/test-data/test_5values.txt')
  })

  it('handles missing creation_spec gracefully', () => {
    const entry = { ...CSV_FILE_ENTRY, creation_spec: undefined }
    const prompt = buildStandaloneFileCreatorPrompt(entry, '/run/dir', {
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(prompt).toContain('test_prompt_3col.csv')
    // Should still produce a valid prompt (empty spec)
    expect(prompt).toContain('{}')
  })

  it('prepends the preamble to the prompt', () => {
    const prompt = buildStandaloneFileCreatorPrompt(CSV_FILE_ENTRY, '/run/dir', {
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(prompt).toContain('Read `skills/strategy-test/SKILL.md`')
    expect(prompt).toContain('STRATEGY_TEST_RUN_DIR = /runs/strategy/abc')
    expect(prompt).not.toContain('USAGE_REPORTING_INSTRUCTION')
  })

  it('throws when strategyTestRunDir is missing', () => {
    expect(() =>
      buildStandaloneFileCreatorPrompt(CSV_FILE_ENTRY, '/run/dir', {}),
    ).toThrow(/strategyTestRunDir/)
  })
})

describe('buildStandaloneFileCreatorRequest', () => {
  it('normalizes and stamps the standalone-file attempt identity before spawn', () => {
    const req = buildStandaloneFileCreatorRequest(CSV_FILE_ENTRY, '/run/dir', 0, {
      strategyTestRunDir: '/runs/strategy/abc', generation: 2,
    })
    expect(req.dispatch_identity).toMatchObject({
      kind: 'standalone_file', unit_id: CSV_FILE_ENTRY.name, generation: 2,
    })
  })
  it('returns a dispatch request object', () => {
    const req = buildStandaloneFileCreatorRequest(CSV_FILE_ENTRY, '/run/dir', 0, {
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(req).toHaveProperty('dispatch')
    expect(req.dispatch.agentName).toBe('qa-standalone-file-creator')
  })

  it('includes a descriptive label with index and name', () => {
    const req = buildStandaloneFileCreatorRequest(CSV_FILE_ENTRY, '/run/dir', 0, {
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(req.dispatch.args.label).toContain('create-file-1')
    expect(req.dispatch.args.label).toContain('test_prompt_3col.csv')
  })

  it('uses 1-based index in label', () => {
    const req = buildStandaloneFileCreatorRequest(TEXT_FILE_ENTRY, '/run/dir', 2, {
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(req.dispatch.args.label).toContain('create-file-3')
  })

  it('sets output_file to the absolute target path', () => {
    const req = buildStandaloneFileCreatorRequest(CSV_FILE_ENTRY, '/run/dir', 0, {
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(req.dispatch.args.output_file).toBe('/run/dir/test-data/test_prompt_3col.csv')
  })

  it('sets output_format to text', () => {
    const req = buildStandaloneFileCreatorRequest(CSV_FILE_ENTRY, '/run/dir', 0, {
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(req.dispatch.args.output_format).toBe('text')
  })

  it('includes a non-empty task prompt', () => {
    const req = buildStandaloneFileCreatorRequest(CSV_FILE_ENTRY, '/run/dir', 0, {
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(typeof req.dispatch.args.task).toBe('string')
    expect(req.dispatch.args.task.length).toBeGreaterThan(50)
  })

  it('throws when strategyTestRunDir is missing', () => {
    expect(() => buildStandaloneFileCreatorRequest(CSV_FILE_ENTRY, '/run/dir', 0, {}))
      .toThrow(/strategyTestRunDir/)
  })
})

describe('buildStandaloneFileCreatorRequest (per-unit rework)', () => {
  it('writes the file content to test-data/<target_path>', () => {
    const req = buildStandaloneFileCreatorRequest(
      { name: 'data.csv', target_path: 'test-data/data.csv', format: 'csv', creation_spec: {} },
      '/runs/R', 0, { strategyTestRunDir: '/st' },
    )
    expect(req.dispatch.args.output_file).toBe('/runs/R/test-data/data.csv')
  })
  it('emits env with QA_BROWSER_USAGE_PATH = test-data/<name>.usage.json', () => {
    const req = buildStandaloneFileCreatorRequest(
      { name: 'data.csv', target_path: 'test-data/data.csv', format: 'csv', creation_spec: {} },
      '/runs/R', 0, { strategyTestRunDir: '/st' },
    )
    expect(req.dispatch.env.QA_BROWSER_USAGE_PATH).toBe('/runs/R/test-data/data.csv.usage.json')
    expect(req.dispatch.env.QA_BROWSER_UNIT_ID).toBe('data.csv')
  })
  it('prompt does NOT instruct subagent to write a JSON usage sidecar (orchestrator does it)', () => {
    const prompt = buildStandaloneFileCreatorPrompt(
      { name: 'data.csv', target_path: 'test-data/data.csv', format: 'csv', creation_spec: {} },
      '/runs/R', { strategyTestRunDir: '/st' },
    )
    expect(prompt).not.toMatch(/Usage Sidecar/)
    expect(prompt).not.toMatch(/\$QA_BROWSER_USAGE_PATH/)
  })
})
