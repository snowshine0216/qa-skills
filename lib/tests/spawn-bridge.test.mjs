import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { detectBridge, resolveBridge, callBridge, callBridgeVision, callAnthropicAPIVision, callOpenAICompatVision, parseVerdictResponse, runManifest } from '../spawn-bridge.mjs'

describe('detectBridge — priority order', () => {
  it('does NOT select copilot from GITHUB_TOKEN alone (VS Code injects it for GitHub API, not GitHub Models)', () => {
    expect(detectBridge({ GITHUB_TOKEN: 'tok' }, () => false)).toBe('stub')
  })

  it('selects api when ANTHROPIC_API_KEY is set even if GITHUB_TOKEN is present', () => {
    expect(detectBridge({ GITHUB_TOKEN: 'tok', ANTHROPIC_API_KEY: 'key' }, () => false)).toBe('api')
  })

  it('selects claude CLI when GITHUB_TOKEN is set but no gh auth and no API key', () => {
    expect(detectBridge({ GITHUB_TOKEN: 'tok' }, () => true, () => null)).toBe('claude')
  })

  it('selects codex CLI when GITHUB_TOKEN is set but no gh auth and no API key and no claude', () => {
    expect(detectBridge({ GITHUB_TOKEN: 'tok' }, (cmd) => cmd === 'codex', () => null)).toBe('codex')
  })

  it('falls back to api when ANTHROPIC_API_KEY is set and no GITHUB_TOKEN', () => {
    expect(detectBridge({ ANTHROPIC_API_KEY: 'key' }, () => false)).toBe('api')
  })

  it('falls back to api when LLM_API_KEY is set and no GITHUB_TOKEN', () => {
    expect(detectBridge({ LLM_API_KEY: 'key' }, () => false)).toBe('api')
  })

  it('prefers api over claude CLI when API key is set', () => {
    expect(detectBridge({ ANTHROPIC_API_KEY: 'key' }, () => true)).toBe('api')
  })

  it('falls back to claude when no env vars and claude CLI exists', () => {
    expect(detectBridge({}, (cmd) => cmd === 'claude')).toBe('claude')
  })

  it('falls back to codex when no env vars and only codex CLI exists', () => {
    expect(detectBridge({}, (cmd) => cmd === 'codex')).toBe('codex')
  })

  it('prefers claude over codex when both CLIs exist but no gh token', () => {
    expect(detectBridge({}, () => true, () => null)).toBe('claude')
  })

  it('prefers copilot via gh auth token when gh CLI is available', () => {
    expect(detectBridge({}, (cmd) => cmd === 'gh', () => 'gho_token')).toBe('copilot')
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
    expect(resolveBridge({ bridge: 'copilot' })).toBe('copilot')
  })

  it('falls back to SPAWN_BRIDGE env var', () => {
    process.env.SPAWN_BRIDGE = 'api'
    expect(resolveBridge()).toBe('api')
  })

  it('falls back to detectBridge() when env is auto', () => {
    process.env.SPAWN_BRIDGE = 'auto'
    process.env.GITHUB_TOKEN = 'tok'
    expect(resolveBridge()).toBe('copilot')
  })

  it('falls back to detectBridge() when env is not set', () => {
    process.env.GITHUB_TOKEN = 'tok'
    expect(resolveBridge()).toBe('copilot')
  })
})

describe('callBridge — orchestrator bridge', () => {
  it('throws with a clear message directing callers to use runSubagent', async () => {
    await expect(callBridge('hello', { bridge: 'orchestrator' }))
      .rejects.toThrow('orchestrator bridge')
  })
})

describe('callBridge — opts.model override', () => {
  const originalEnv = process.env
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    process.env = { ...originalEnv }
    globalThis.fetch = vi.fn()
  })

  afterEach(() => {
    process.env = originalEnv
    globalThis.fetch = originalFetch
  })

  it('uses opts.model over LLM_MODEL for api bridge', async () => {
    process.env.LLM_API_KEY = 'test-key'
    process.env.LLM_MODEL = 'claude-haiku-4-5'

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: [{ text: 'result' }] }),
    })

    await callBridge('prompt', { bridge: 'api', model: 'claude-opus-4-6' })

    const body = JSON.parse(globalThis.fetch.mock.calls[0][1].body)
    expect(body.model).toBe('claude-opus-4-6')
  })

  it('uses opts.model over COPILOT_MODEL for copilot bridge', async () => {
    process.env.GITHUB_TOKEN = 'gh-tok'
    process.env.COPILOT_MODEL = 'gpt-4o'

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'result' } }] }),
    })

    await callBridge('prompt', { bridge: 'copilot', model: 'claude-sonnet-4-6' })

    const body = JSON.parse(globalThis.fetch.mock.calls[0][1].body)
    expect(body.model).toBe('claude-sonnet-4-6')
  })
})

describe('callBridgeVision', () => {
  const originalEnv = process.env
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    process.env = { ...originalEnv }
    globalThis.fetch = vi.fn()
  })

  afterEach(() => {
    process.env = originalEnv
    globalThis.fetch = originalFetch
  })

  it('throws "does not support vision" for stub bridge', async () => {
    const images = [{ data: Buffer.from('img'), mediaType: 'image/png' }]
    await expect(callBridgeVision('prompt', images, { bridge: 'stub' }))
      .rejects.toThrow('does not support vision')
  })

  it('throws "does not support vision" for claude bridge', async () => {
    const images = [{ data: Buffer.from('img'), mediaType: 'image/png' }]
    await expect(callBridgeVision('prompt', images, { bridge: 'claude' }))
      .rejects.toThrow('does not support vision')
  })

  it('throws "does not support vision" for codex bridge', async () => {
    const images = [{ data: Buffer.from('img'), mediaType: 'image/png' }]
    await expect(callBridgeVision('prompt', images, { bridge: 'codex' }))
      .rejects.toThrow('does not support vision')
  })

  it('constructs correct Anthropic vision message format for api bridge with anthropic URL', async () => {
    process.env.LLM_API_KEY = 'test-key'
    delete process.env.LLM_BASE_URL
    process.env.LLM_MODEL = 'claude-sonnet-4-6'

    const imgData = Buffer.from('fake-png')
    const images = [{ data: imgData, mediaType: 'image/png' }]

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: [{ text: 'vision result' }] }),
    })

    await callBridgeVision('describe this', images, { bridge: 'api' })

    const body = JSON.parse(globalThis.fetch.mock.calls[0][1].body)
    const content = body.messages[0].content
    expect(content[0]).toEqual({
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: imgData.toString('base64') },
    })
    expect(content[1]).toEqual({ type: 'text', text: 'describe this' })
  })

  it('constructs correct OpenAI vision message format for copilot bridge', async () => {
    process.env.GITHUB_TOKEN = 'gh-tok'
    process.env.COPILOT_MODEL = 'gpt-4o'

    const imgData = Buffer.from('fake-png')
    const images = [{ data: imgData, mediaType: 'image/png' }]

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'vision result' } }] }),
    })

    await callBridgeVision('describe this', images, { bridge: 'copilot' })

    const body = JSON.parse(globalThis.fetch.mock.calls[0][1].body)
    const content = body.messages[0].content
    expect(content[0]).toEqual({
      type: 'image_url',
      image_url: { url: `data:image/png;base64,${imgData.toString('base64')}` },
    })
    expect(content[1]).toEqual({ type: 'text', text: 'describe this' })
  })

  it('throws when images array is empty', async () => {
    await expect(callBridgeVision('prompt', [], { bridge: 'api' }))
      .rejects.toThrow('images')
  })
})

describe('callAnthropicAPIVision', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('sends correct request body with image content blocks', async () => {
    const imgData = Buffer.from('test-image')
    const content = [
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: imgData.toString('base64') } },
      { type: 'text', text: 'analyze' },
    ]

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: [{ text: 'analysis result' }] }),
    })

    await callAnthropicAPIVision(content, 'test-key', 'claude-sonnet-4-6')

    const [url, options] = globalThis.fetch.mock.calls[0]
    expect(url).toBe('https://api.anthropic.com/v1/messages')
    const body = JSON.parse(options.body)
    expect(body.messages[0].content).toEqual(content)
    expect(body.model).toBe('claude-sonnet-4-6')
    expect(options.headers['x-api-key']).toBe('test-key')
  })

  it('returns text from response', async () => {
    const content = [{ type: 'text', text: 'hello' }]

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: [{ text: 'world' }] }),
    })

    const result = await callAnthropicAPIVision(content, 'key', 'model')
    expect(result).toBe('world')
  })
})

describe('callOpenAICompatVision', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('sends correct request body with image_url content blocks', async () => {
    const imgData = Buffer.from('test-image')
    const content = [
      { type: 'image_url', image_url: { url: `data:image/png;base64,${imgData.toString('base64')}` } },
      { type: 'text', text: 'analyze' },
    ]

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'analysis result' } }] }),
    })

    await callOpenAICompatVision(content, 'https://models.inference.ai.azure.com', 'tok', 'gpt-4o')

    const [url, options] = globalThis.fetch.mock.calls[0]
    expect(url).toBe('https://models.inference.ai.azure.com/chat/completions')
    const body = JSON.parse(options.body)
    expect(body.messages[0].content).toEqual(content)
    expect(body.model).toBe('gpt-4o')
    expect(options.headers.Authorization).toBe('Bearer tok')
  })

  it('returns text from response', async () => {
    const content = [{ type: 'text', text: 'hello' }]

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'world' } }] }),
    })

    const result = await callOpenAICompatVision(content, 'https://example.com', 'key', 'model')
    expect(result).toBe('world')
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
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    process.env = { ...originalEnv }
    globalThis.fetch = vi.fn()
  })

  afterEach(() => {
    process.env = originalEnv
    globalThis.fetch = originalFetch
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

    process.env.LLM_API_KEY = 'test-key'
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: [{ text: '{"verdict":"false_alarm","reason":"infra issue"}' }] }),
    })

    const result = await runManifest(manifestPath)

    expect(result.passed).toBe(1)
    expect(result.failed).toBe(0)
    expect(JSON.parse(readFileSync(outputFile, 'utf8'))).toEqual({
      verdict: 'false_alarm',
      reason: 'infra issue',
    })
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

    globalThis.fetch = vi.fn().mockRejectedValue(new Error('network error'))

    const result = await runManifest(manifestPath, { bridge: 'stub' })

    expect(result.failed).toBe(1)
    expect(result.passed).toBe(0)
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
