import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { buildSpawnTask, parseCliArgs, runFromManifest } from '../spawn-from-manifest.mjs'
import { existsSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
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

  it('materializes outputs when the only envelope is dispatch', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'sfm-test-'))
    const outputFile = join(runDir, 'dispatch-out.md')
    const manifest = {
      requests: [
        { dispatch: { args: { label: 'dispatch-task', task: 'do it', output_file: outputFile } } },
      ],
    }
    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify(manifest))

    await runFromManifest(manifestPath)

    expect(readFileSync(outputFile, 'utf8')).toBe('# Stub\n')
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

  // Dispatch belongs to the calling agent (CLAUDE.md "Spawn Bridge"). This
  // module can satisfy exactly two manifests on its own: an empty one, and one
  // under the materialize test seam. Anything else must announce that nobody
  // ran it, rather than recording a row of silent failures that reads like the
  // work was attempted and came back wrong.
  it('refuses a non-empty manifest, naming the path so the caller can dispatch it', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'sfm-refuse-'))
    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify({
      requests: [{ openclaw: { args: { label: 'task', task: 'do it' } } }],
    }))

    await expect(runFromManifest(manifestPath)).rejects.toThrow(/SPAWN_MANIFEST_NOT_DISPATCHED/)
    await expect(runFromManifest(manifestPath)).rejects.toThrow(manifestPath)
  })

  it('reports how many requests went undispatched', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'sfm-refuse-count-'))
    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify({
      requests: [
        { openclaw: { args: { label: 'a', task: 'do a' } } },
        { openclaw: { args: { label: 'b', task: 'do b' } } },
      ],
    }))

    await expect(runFromManifest(manifestPath)).rejects.toThrow(/2 request\(s\)/)
  })

  it('does not write spawn_results.json for a manifest it refused', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'sfm-refuse-noresults-'))
    const manifestPath = join(runDir, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify({
      requests: [{ openclaw: { args: { label: 'task', task: 'do it' } } }],
    }))

    await expect(runFromManifest(manifestPath)).rejects.toThrow()
    expect(existsSync(join(runDir, 'spawn_results.json'))).toBe(false)
  })
})
