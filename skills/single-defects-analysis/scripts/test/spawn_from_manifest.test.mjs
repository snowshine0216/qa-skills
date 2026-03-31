import { it, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { buildSpawnTask, runFromManifest, parseCliArgs } from '../spawn_from_manifest.mjs'

// ── buildSpawnTask ────────────────────────────────────────────────────────────

it('buildSpawnTask appends JSON format hint when output_format is json', () => {
  const result = buildSpawnTask({ task: 'Analyze PR 12', output_format: 'json' })
  expect(result).toMatch(/Analyze PR 12/)
  expect(result).toMatch(/Output JSON only/)
  expect(result).not.toMatch(/Output markdown only/)
})

it('buildSpawnTask appends markdown format hint by default', () => {
  const result = buildSpawnTask({ task: 'Analyze PR 12' })
  expect(result).toMatch(/Output markdown only/)
})

it('buildSpawnTask appends markdown format hint when output_format is markdown', () => {
  const result = buildSpawnTask({ task: 'Analyze PR 12', output_format: 'markdown' })
  expect(result).toMatch(/Output markdown only/)
})

// ── materialize mode ──────────────────────────────────────────────────────────

it('materializes output files in TEST_SPAWN_OUTPUT_MODE=materialize', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'sda-spawn-materialize-'))
  await mkdir(join(runDir, 'context', 'prs'), { recursive: true })
  const manifestPath = join(runDir, 'phase2_spawn_manifest.json')
  await writeFile(manifestPath, JSON.stringify({
    requests: [
      {
        openclaw: {
          args: {
            task: 'Analyze PR 12',
            label: 'pr-1',
            output_file: 'context/prs/pr-1_impact.md',
            output_format: 'markdown',
          },
        },
      },
    ],
  }))

  const originalMode = process.env.TEST_SPAWN_OUTPUT_MODE
  process.env.TEST_SPAWN_OUTPUT_MODE = 'materialize'
  try {
    const result = await runFromManifest(manifestPath)
    expect(result.failed).toBe(false)
    const spawnResults = JSON.parse(await readFile(join(runDir, 'spawn_results.json'), 'utf8'))
    expect(spawnResults.results[0].status).toBe('completed')
    const output = await readFile(join(runDir, 'context', 'prs', 'pr-1_impact.md'), 'utf8')
    expect(output).toBe('# Stub\n')
  } finally {
    process.env.TEST_SPAWN_OUTPUT_MODE = originalMode
    await rm(runDir, { recursive: true, force: true })
  }
})

it('materializes JSON output files in TEST_SPAWN_OUTPUT_MODE=materialize', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'sda-spawn-materialize-json-'))
  await mkdir(join(runDir, 'context', 'prs'), { recursive: true })
  const manifestPath = join(runDir, 'phase2_spawn_manifest.json')
  await writeFile(manifestPath, JSON.stringify({
    requests: [
      {
        openclaw: {
          args: {
            task: 'Analyze PR 12',
            label: 'pr-1',
            output_file: 'context/prs/pr-1_impact.json',
            output_format: 'json',
          },
        },
      },
    ],
  }))

  const originalMode = process.env.TEST_SPAWN_OUTPUT_MODE
  process.env.TEST_SPAWN_OUTPUT_MODE = 'materialize'
  try {
    const result = await runFromManifest(manifestPath)
    expect(result.failed).toBe(false)
    const output = JSON.parse(await readFile(join(runDir, 'context', 'prs', 'pr-1_impact.json'), 'utf8'))
    expect(output).toEqual({})
  } finally {
    process.env.TEST_SPAWN_OUTPUT_MODE = originalMode
    await rm(runDir, { recursive: true, force: true })
  }
})

it('returns empty results immediately for empty manifest', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'sda-spawn-empty-'))
  const manifestPath = join(runDir, 'manifest.json')
  await writeFile(manifestPath, JSON.stringify({ requests: [] }))

  try {
    const result = await runFromManifest(manifestPath)
    expect(result.failed).toBe(false)
    expect(result.results).toHaveLength(0)
    const spawnResults = JSON.parse(await readFile(join(runDir, 'spawn_results.json'), 'utf8'))
    expect(spawnResults.results).toHaveLength(0)
  } finally {
    await rm(runDir, { recursive: true, force: true })
  }
})

// ── parseCliArgs ──────────────────────────────────────────────────────────────

it('parseCliArgs parses manifest path and optional --cwd', () => {
  const parsed = parseCliArgs(['manifest.json', '--cwd', '/tmp/run-dir'])
  expect(parsed).toEqual({ manifestPath: 'manifest.json', cwd: '/tmp/run-dir' })
})

it('parseCliArgs returns error when --cwd value is missing', () => {
  const parsed = parseCliArgs(['manifest.json', '--cwd'])
  expect(parsed).toEqual({
    error: 'Error: --cwd flag requires a directory argument',
    exitCode: 1,
  })
})

// ── empty bridge response ─────────────────────────────────────────────────────

it('records failed entry when callBridge returns empty string', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'sda-spawn-empty-response-'))
  const bridgePath = join(runDir, 'empty-bridge.sh')
  await writeFile(bridgePath, '#!/usr/bin/env bash\necho ""\n')
  const { chmodSync } = await import('node:fs')
  chmodSync(bridgePath, 0o755)

  const manifestPath = join(runDir, 'manifest.json')
  await writeFile(manifestPath, JSON.stringify({
    requests: [
      {
        openclaw: {
          args: { task: 'Analyze PR', label: 'pr-1', output_file: 'out.md' },
        },
      },
    ],
  }))

  const originalBridge = process.env.SPAWN_BRIDGE
  process.env.SPAWN_BRIDGE = bridgePath
  try {
    const result = await runFromManifest(manifestPath)
    expect(result.failed).toBe(true)
    const spawnResults = JSON.parse(await readFile(join(runDir, 'spawn_results.json'), 'utf8'))
    expect(spawnResults.results[0].status).toBe('failed')
    expect(spawnResults.results[0].error).toMatch(/empty response/)
  } finally {
    process.env.SPAWN_BRIDGE = originalBridge
    await rm(runDir, { recursive: true, force: true })
  }
})
