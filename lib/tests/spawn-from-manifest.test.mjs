import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { buildSpawnTask, parseCliArgs, runFromManifest } from '../spawn-from-manifest.mjs'
import { callBridge } from '../spawn-bridge.mjs'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

describe('buildSpawnTask', () => {
  it('appends JSON hint when output_format is json', () => {
    const result = buildSpawnTask({ task: 'do something', output_format: 'json' })
    expect(result).toContain('do something')
    expect(result).toContain('Output JSON only')
  })

  it('appends markdown hint otherwise', () => {
    const result = buildSpawnTask({ task: 'do something' })
    expect(result).toContain('do something')
    expect(result).toContain('Output markdown only')
    expect(result).not.toContain('Output JSON only')
  })
})

describe('parseCliArgs', () => {
  it('returns error when no manifest provided', () => {
    const result = parseCliArgs([])
    expect(result.error).toBeTruthy()
    expect(result.exitCode).toBe(1)
  })

  it('parses manifest path and --cwd value', () => {
    const result = parseCliArgs(['manifest.json', '--cwd', '/some/dir'])
    expect(result.manifestPath).toBe('manifest.json')
    expect(result.cwd).toBe('/some/dir')
  })

  it('returns error when --cwd is last arg with no value', () => {
    const result = parseCliArgs(['manifest.json', '--cwd'])
    expect(result.error).toBeTruthy()
    expect(result.exitCode).toBe(1)
  })

  it('returns only manifestPath when no --cwd flag', () => {
    const result = parseCliArgs(['manifest.json'])
    expect(result.manifestPath).toBe('manifest.json')
    expect(result.cwd).toBeUndefined()
  })
})

describe('runFromManifest — TEST_SPAWN_OUTPUT_MODE=materialize', () => {
  const originalEnv = process.env

  beforeEach(() => {
    process.env = { ...originalEnv, TEST_SPAWN_OUTPUT_MODE: 'materialize' }
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('materializes outputs using default stub (json → {}, markdown → # Stub)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'sfm-test-'))
    const jsonOutput = join(runDir, 'out.json')
    const mdOutput = join(runDir, 'out.md')
    const manifest = {
      requests: [
        { openclaw: { args: { label: 'json-task', task: 'do it', output_format: 'json', output_file: jsonOutput } } },
        { openclaw: { args: { label: 'md-task', task: 'do it', output_file: mdOutput } } },
      ],
    }
    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify(manifest))

    await runFromManifest(manifestPath)

    expect(JSON.parse(readFileSync(jsonOutput, 'utf8'))).toEqual({})
    expect(readFileSync(mdOutput, 'utf8')).toBe('# Stub\n')
  })

  it('materializes outputs using injected custom stubContentFor', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'sfm-test-'))
    const outputFile = join(runDir, 'custom.json')
    const manifest = {
      requests: [
        { openclaw: { args: { label: 'task', task: 'do it', output_format: 'json', output_file: outputFile } } },
      ],
    }
    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify(manifest))

    const customStub = async (_filePath) => '{"custom":true}'
    await runFromManifest(manifestPath, {}, { stubContentFor: customStub })

    expect(JSON.parse(readFileSync(outputFile, 'utf8'))).toEqual({ custom: true })
  })
})

describe('runFromManifest — real bridge mode', () => {
  const originalEnv = process.env

  beforeEach(() => {
    process.env = { ...originalEnv }
    delete process.env.TEST_SPAWN_OUTPUT_MODE
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('writes spawn_results.json with empty results when requests array is empty', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'sfm-test-'))
    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify({ requests: [] }))

    const result = await runFromManifest(manifestPath)

    expect(result.results).toEqual([])
    expect(result.failed).toBe(false)
    const written = JSON.parse(readFileSync(join(runDir, 'spawn_results.json'), 'utf8'))
    expect(written).toEqual({ results: [] })
  })

  it('throws descriptive error when manifest JSON is malformed', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'sfm-test-'))
    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, 'not valid json {{{')

    await expect(runFromManifest(manifestPath)).rejects.toThrow(/manifest|JSON|parse/i)
  })

  it('warns when agentName is set but SPAWN_BRIDGE !== orchestrator', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'sfm-test-'))
    const manifestPath = join(runDir, 'manifest.json')
    const manifest = {
      requests: [
        { openclaw: { agentName: 'my-agent', args: { label: 'task', task: 'do it' } } },
      ],
    }
    writeFileSync(manifestPath, JSON.stringify(manifest))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    process.env.SPAWN_BRIDGE = 'stub'

    await runFromManifest(manifestPath)

    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('agentName'))
    warnSpy.mockRestore()
  })

  it('writes output_file and returns status completed when callBridge returns text', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'sfm-test-'))
    const outputFile = join(runDir, 'result.md')
    const manifest = {
      requests: [
        { openclaw: { args: { label: 'task', task: 'do it', output_file: outputFile } } },
      ],
    }
    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify(manifest))

    process.env.SPAWN_BRIDGE = 'stub'
    const result = await runFromManifest(manifestPath)

    expect(result.results[0].status).toBe('completed')
    expect(readFileSync(outputFile, 'utf8')).toBeTruthy()
  })

  it('returns status failed when callBridge returns empty response', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'sfm-empty-'))
    const emptyBridgePath = join(runDir, 'empty-bridge.sh')
    writeFileSync(emptyBridgePath, '#!/usr/bin/env bash\necho ""\n', { mode: 0o755 })
    process.env.SPAWN_BRIDGE = emptyBridgePath

    const manifest = {
      requests: [
        { openclaw: { args: { label: 'empty-task', task: 'do it' } } },
      ],
    }
    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify(manifest))

    const result = await runFromManifest(manifestPath)
    expect(result.results[0].status).toBe('failed')
    expect(result.failed).toBe(true)
  })

  it('does not write output_file when none is specified, status still completed', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'sfm-test-'))
    const manifest = {
      requests: [
        { openclaw: { args: { label: 'no-output', task: 'do it' } } },
      ],
    }
    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify(manifest))

    process.env.SPAWN_BRIDGE = 'stub'
    const result = await runFromManifest(manifestPath)

    expect(result.results[0].status).toBe('completed')
  })
})

describe('callBridge — removed bridges throw explicitly', () => {
  it('throws for bridge=api', async () => {
    await expect(callBridge('prompt', { bridge: 'api' })).rejects.toThrow(/api.*removed|removed.*api/i)
  })

  it('throws for bridge=copilot', async () => {
    await expect(callBridge('prompt', { bridge: 'copilot' })).rejects.toThrow(/copilot.*removed|removed.*copilot/i)
  })
})
