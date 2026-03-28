import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { processManifest, callAnthropicAPI, callOpenAICompat } from '../lib/spawn-stub.mjs'

describe('processManifest (stub mode)', () => {
  let tmpDir

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'spawn-stub-'))
    delete process.env.SPAWN_BRIDGE
  })

  afterEach(() => rmSync(tmpDir, { recursive: true }))

  it('writes stub _impact.md for each manifest request', async () => {
    const manifest = {
      requests: [
        { openclaw: { args: { label: 'pr-1', output_file: join(tmpDir, 'pr1_impact.md') } } },
        { openclaw: { args: { label: 'pr-2', output_file: join(tmpDir, 'pr2_impact.md') } } },
      ],
    }
    const result = await processManifest(manifest)
    expect(existsSync(join(tmpDir, 'pr1_impact.md'))).toBe(true)
    expect(existsSync(join(tmpDir, 'pr2_impact.md'))).toBe(true)
    expect(result.processed).toBe(2)
  })

  it('stub file contains required impact section header', async () => {
    const manifest = {
      requests: [
        { openclaw: { args: { label: 'pr-1', output_file: join(tmpDir, 'pr1_impact.md') } } },
      ],
    }
    await processManifest(manifest)
    const content = readFileSync(join(tmpDir, 'pr1_impact.md'), 'utf8')
    expect(content).toContain('# PR Impact')
  })

  it('returns processed: 0 for empty requests array', async () => {
    const result = await processManifest({ requests: [] })
    expect(result.processed).toBe(0)
  })

  it('skips requests with no output_file', async () => {
    const manifest = {
      requests: [
        { openclaw: { args: { label: 'pr-1' } } }, // no output_file
      ],
    }
    const result = await processManifest(manifest)
    expect(result.processed).toBe(0)
  })

  it('creates parent directory for output_file if missing', async () => {
    const nestedOutput = join(tmpDir, 'context', 'prs', 'pr1_impact.md')
    const manifest = {
      requests: [{ openclaw: { args: { label: 'pr-1', output_file: nestedOutput } } }],
    }
    await processManifest(manifest)
    expect(existsSync(nestedOutput)).toBe(true)
  })
})

describe('processManifest (copilot mode)', () => {
  let tmpDir

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'spawn-stub-copilot-'))
    process.env.SPAWN_BRIDGE = 'copilot'
    process.env.GITHUB_TOKEN = 'ghp_test_token'
  })

  afterEach(() => {
    rmSync(tmpDir, { recursive: true })
    delete process.env.SPAWN_BRIDGE
    delete process.env.GITHUB_TOKEN
    delete process.env.COPILOT_MODEL
    vi.restoreAllMocks()
  })

  it('calls GitHub Models API and writes response to output_file', async () => {
    const outputFile = join(tmpDir, 'pr1_impact.md')
    const mockResponse = '# PR Impact\n\n- auth module\n- user service\n\nRisk: medium'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: mockResponse } }] }),
    }))

    const manifest = {
      requests: [{ openclaw: { args: { label: 'pr-1', task: 'analyze this PR', output_file: outputFile } } }],
    }
    const result = await processManifest(manifest)

    expect(result.processed).toBe(1)
    expect(readFileSync(outputFile, 'utf8')).toBe(mockResponse)
    expect(fetch).toHaveBeenCalledWith(
      'https://models.inference.ai.azure.com/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer ghp_test_token' }),
      }),
    )
  })

  it('uses COPILOT_MODEL env var when set', async () => {
    process.env.COPILOT_MODEL = 'gpt-4o-mini'
    const outputFile = join(tmpDir, 'pr1_impact.md')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'response' } }] }),
    }))

    await processManifest({
      requests: [{ openclaw: { args: { label: 'pr-1', task: 'task', output_file: outputFile } } }],
    })

    const body = JSON.parse(fetch.mock.calls[0][1].body)
    expect(body.model).toBe('gpt-4o-mini')
  })

  it('reports failed: 1 when GITHUB_TOKEN is missing', async () => {
    delete process.env.GITHUB_TOKEN
    const manifest = {
      requests: [{ openclaw: { args: { label: 'pr-1', task: 'task', output_file: join(tmpDir, 'out.md') } } }],
    }
    const result = await processManifest(manifest)
    expect(result.failed).toBe(1)
    expect(result.processed).toBe(0)
  })

  it('reports failed: 1 when GitHub Models API returns non-ok response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => 'Unauthorized',
    }))

    const manifest = {
      requests: [{ openclaw: { args: { label: 'pr-1', task: 'task', output_file: join(tmpDir, 'out.md') } } }],
    }
    const result = await processManifest(manifest)
    expect(result.failed).toBe(1)
    expect(result.processed).toBe(0)
  })
})

describe('processManifest (api mode — Anthropic)', () => {
  let tmpDir

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'spawn-stub-api-'))
    process.env.SPAWN_BRIDGE = 'api'
    process.env.LLM_API_KEY = 'sk-ant-test'
    // LLM_BASE_URL defaults to https://api.anthropic.com
  })

  afterEach(() => {
    rmSync(tmpDir, { recursive: true })
    delete process.env.SPAWN_BRIDGE
    delete process.env.LLM_API_KEY
    delete process.env.LLM_BASE_URL
    delete process.env.LLM_MODEL
    vi.restoreAllMocks()
  })

  it('calls Anthropic Messages API and writes response', async () => {
    const outputFile = join(tmpDir, 'pr1_impact.md')
    const mockResponse = '- payments service\n- checkout flow\n\nRisk: high'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: [{ text: mockResponse }] }),
    }))

    const result = await processManifest({
      requests: [{ openclaw: { args: { label: 'pr-1', task: 'analyze', output_file: outputFile } } }],
    })

    expect(result.processed).toBe(1)
    expect(readFileSync(outputFile, 'utf8')).toBe(mockResponse)
    expect(fetch).toHaveBeenCalledWith(
      'https://api.anthropic.com/v1/messages',
      expect.objectContaining({
        headers: expect.objectContaining({ 'x-api-key': 'sk-ant-test' }),
      }),
    )
  })

  it('calls OpenAI-compat endpoint when LLM_BASE_URL is non-Anthropic', async () => {
    process.env.LLM_BASE_URL = 'https://custom-llm.example.com'
    process.env.LLM_API_KEY = 'custom-key'
    const outputFile = join(tmpDir, 'out.md')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'response' } }] }),
    }))

    await processManifest({
      requests: [{ openclaw: { args: { label: 'pr-1', task: 'task', output_file: outputFile } } }],
    })

    expect(fetch).toHaveBeenCalledWith(
      'https://custom-llm.example.com/chat/completions',
      expect.anything(),
    )
  })

  it('reports failed: 1 when no API key is set', async () => {
    delete process.env.LLM_API_KEY
    delete process.env.ANTHROPIC_API_KEY
    const manifest = {
      requests: [{ openclaw: { args: { label: 'pr-1', task: 'task', output_file: join(tmpDir, 'out.md') } } }],
    }
    const result = await processManifest(manifest)
    expect(result.failed).toBe(1)
    expect(result.processed).toBe(0)
  })
})

describe('callAnthropicAPI', () => {
  afterEach(() => vi.restoreAllMocks())

  it('returns text content from Anthropic response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: [{ text: 'analysis result' }] }),
    }))
    const result = await callAnthropicAPI('task', 'sk-ant-key', 'claude-sonnet-4-6')
    expect(result).toBe('analysis result')
  })

  it('throws on non-ok Anthropic response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      text: async () => 'Rate limited',
    }))
    await expect(callAnthropicAPI('task', 'key', 'model')).rejects.toThrow('Anthropic API error 429')
  })

  it('throws on unexpected response shape (empty content array)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: [] }),
    }))
    await expect(callAnthropicAPI('task', 'key', 'model')).rejects.toThrow('unexpected response shape')
  })
})

describe('callOpenAICompat', () => {
  afterEach(() => vi.restoreAllMocks())

  it('returns message content from OpenAI-compat response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'openai result' } }] }),
    }))
    const result = await callOpenAICompat('task', 'https://api.example.com', 'token', 'gpt-4o')
    expect(result).toBe('openai result')
  })

  it('throws on non-ok response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      text: async () => 'Forbidden',
    }))
    await expect(callOpenAICompat('task', 'https://x.com', 'key', 'model')).rejects.toThrow('API error 403')
  })

  it('throws on unexpected response shape (missing choices)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [] }),
    }))
    await expect(callOpenAICompat('task', 'https://x.com', 'key', 'model')).rejects.toThrow('unexpected response shape')
  })
})
