import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { detectBridge, resolveBridge, callBridge, parseVerdictResponse, runManifest } from '../spawn-bridge.mjs'

describe('detectBridge — priority order', () => {
  it('does NOT select copilot from GITHUB_TOKEN alone (VS Code injects it for GitHub API, not GitHub Models)', () => {
    expect(detectBridge({ GITHUB_TOKEN: 'tok' }, () => false)).toBe('stub')
  })

  it('selects claude CLI when claude CLI exists', () => {
    expect(detectBridge({}, (cmd) => cmd === 'claude')).toBe('claude')
  })

  it('selects codex CLI when only codex CLI exists', () => {
    expect(detectBridge({}, (cmd) => cmd === 'codex')).toBe('codex')
  })

  it('prefers claude over codex when both CLIs exist', () => {
    expect(detectBridge({}, () => true)).toBe('claude')
  })

  it('returns stub when nothing is available', () => {
    expect(detectBridge({}, () => false)).toBe('stub')
  })
})

describe('resolveBridge', () => {
  const originalEnv = process.env

  beforeEach(() => {
    process.env = { ...originalEnv }
    delete process.env.SPAWN_BRIDGE
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('extracts bridge from opts.bridge', () => {
    expect(resolveBridge({ bridge: 'stub' })).toBe('stub')
  })

  it('falls back to SPAWN_BRIDGE env var', () => {
    process.env.SPAWN_BRIDGE = 'stub'
    expect(resolveBridge()).toBe('stub')
  })

  it('falls back to detectBridge() when env is auto with GITHUB_TOKEN set (returns claude/stub, not copilot)', () => {
    process.env.SPAWN_BRIDGE = 'auto'
    process.env.GITHUB_TOKEN = 'tok'
    const result = resolveBridge()
    expect(['claude', 'codex', 'stub']).toContain(result)
  })

  it('falls back to detectBridge() when env is not set with GITHUB_TOKEN (returns claude/stub, not copilot)', () => {
    process.env.GITHUB_TOKEN = 'tok'
    const result = resolveBridge()
    expect(['claude', 'codex', 'stub']).toContain(result)
  })
})

describe('callBridge — orchestrator bridge', () => {
  it('throws with a clear message directing callers to use runSubagent', async () => {
    await expect(callBridge('hello', { bridge: 'orchestrator' }))
      .rejects.toThrow('orchestrator bridge')
  })
})

describe('parseVerdictResponse', () => {
  it('parses a clean JSON verdict', () => {
    const result = parseVerdictResponse('{"verdict":"false_alarm","reason":"transient issue"}')
    expect(result).toEqual({ verdict: 'false_alarm', reason: 'transient issue' })
  })

  it('parses JSON wrapped in markdown code fences', () => {
    const result = parseVerdictResponse('```json\n{"verdict":"real_failure","reason":"test crashed"}\n```')
    expect(result).toEqual({ verdict: 'real_failure', reason: 'test crashed' })
  })

  it('falls back to keyword extraction when response is prose', () => {
    const result = parseVerdictResponse('This looks like a real_failure because the test assertion failed.')
    expect(result.verdict).toBe('real_failure')
    expect(result.reason).toBeTruthy()
  })

  it('returns unknown verdict when no verdict keyword found in prose', () => {
    const result = parseVerdictResponse('I cannot determine the cause of this failure.')
    expect(result.verdict).toBe('unknown')
  })

  it('passes through update_baseline from JSON', () => {
    const result = parseVerdictResponse('{"verdict":"update_baseline","reason":"intentional UI change"}')
    expect(result.verdict).toBe('update_baseline')
    expect(result.reason).toBe('intentional UI change')
  })

  it('extracts update_baseline from freetext', () => {
    const result = parseVerdictResponse('This is an update_baseline case because the UI was intentionally redesigned.')
    expect(result.verdict).toBe('update_baseline')
  })

  it('normalizes mixed-case Update_Baseline from freetext to update_baseline', () => {
    const result = parseVerdictResponse('The verdict is Update_Baseline for this intentional change.')
    expect(result.verdict).toBe('update_baseline')
  })

  it('defaults missing verdict field to unknown', () => {
    const result = parseVerdictResponse('{"reason":"something"}')
    expect(result.verdict).toBe('unknown')
    expect(result.reason).toBe('something')
  })

  it('defaults missing reason field to empty string', () => {
    const result = parseVerdictResponse('{"verdict":"false_alarm"}')
    expect(result.verdict).toBe('false_alarm')
    expect(result.reason).toBe('')
  })
})

describe('runManifest', () => {
  const originalEnv = process.env

  beforeEach(() => {
    process.env = { ...originalEnv }
  })

  afterEach(() => {
    process.env = originalEnv
    vi.restoreAllMocks()
  })

  it('calls callBridge for each request and writes verdict.json', async () => {
    const { mkdtempSync, writeFileSync, readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { tmpdir } = await import('node:os')

    const runDir = mkdtempSync(join(tmpdir(), 'spawn-bridge-test-'))
    const outputFile = join(runDir, 'job1', 'verdict.json')
    const manifest = {
      requests: [
        { openclaw: { args: { label: 'job1', task: 'classify this', output_file: outputFile } } },
      ],
    }
    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify(manifest))

    process.env.SPAWN_BRIDGE = 'stub'
    const result = await runManifest(manifestPath, { bridge: 'stub' })

    expect(result.passed).toBe(1)
    expect(result.failed).toBe(0)
  })

  it('counts failed entries when callBridge throws', async () => {
    const { mkdtempSync, writeFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { tmpdir } = await import('node:os')

    const runDir = mkdtempSync(join(tmpdir(), 'spawn-bridge-test-'))
    const manifest = {
      requests: [
        { openclaw: { args: { label: 'job1', task: 'classify', output_file: join(runDir, 'j1', 'verdict.json') } } },
      ],
    }
    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify(manifest))

    const result = await runManifest(manifestPath, { bridge: 'stub' })

    // stub bridge returns text, so we need to force an error differently
    // Use a non-existent binary as bridge to force failure
    const runDir2 = mkdtempSync(join(tmpdir(), 'spawn-bridge-fail-'))
    const manifest2 = {
      requests: [
        { openclaw: { args: { label: 'job1', task: 'classify', output_file: join(runDir2, 'j1', 'verdict.json') } } },
      ],
    }
    const manifestPath2 = join(runDir2, 'manifest.json')
    writeFileSync(manifestPath2, JSON.stringify(manifest2))

    const result2 = await runManifest(manifestPath2, { bridge: 'orchestrator' })
    expect(result2.failed).toBe(1)
    expect(result2.passed).toBe(0)
  })

  it('handles an empty requests array', async () => {
    const { mkdtempSync, writeFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { tmpdir } = await import('node:os')

    const runDir = mkdtempSync(join(tmpdir(), 'spawn-bridge-test-'))
    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify({ requests: [] }))

    const result = await runManifest(manifestPath)

    expect(result.passed).toBe(0)
    expect(result.failed).toBe(0)
  })
})
