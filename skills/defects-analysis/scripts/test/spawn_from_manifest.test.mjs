import { it, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { buildSpawnTask, runFromManifest } from '../spawn_from_manifest.mjs'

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

it('materializes output files in TEST_SPAWN_OUTPUT_MODE=materialize', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-spawn-materialize-'))
  await mkdir(join(runDir, 'context'), { recursive: true })
  const manifestPath = join(runDir, 'phase4_spawn_manifest.json')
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
    expect(output).toMatch(/Generated PR Impact/)
  } finally {
    process.env.TEST_SPAWN_OUTPUT_MODE = originalMode
    await rm(runDir, { recursive: true, force: true })
  }
})

it('materializes JSON output when output_format is json in materialize mode', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-spawn-materialize-json-'))
  await mkdir(join(runDir, 'context'), { recursive: true })
  const manifestPath = join(runDir, 'phase4_spawn_manifest.json')
  await writeFile(manifestPath, JSON.stringify({
    requests: [
      {
        openclaw: {
          args: {
            task: 'Analyze feature',
            label: 'feat-1',
            output_file: 'context/feat-1_summary.json',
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
    const output = JSON.parse(await readFile(join(runDir, 'context', 'feat-1_summary.json'), 'utf8'))
    expect(output.run_key).toBe('TEST-RUN')
  } finally {
    process.env.TEST_SPAWN_OUTPUT_MODE = originalMode
    await rm(runDir, { recursive: true, force: true })
  }
})

it('returns empty results immediately for empty manifest', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-spawn-empty-'))
  const manifestPath = join(runDir, 'manifest.json')
  await writeFile(manifestPath, JSON.stringify({ requests: [] }))

  const originalBridge = process.env.SPAWN_BRIDGE
  process.env.SPAWN_BRIDGE = 'stub'
  try {
    const result = await runFromManifest(manifestPath)
    expect(result.failed).toBe(false)
    expect(result.results).toHaveLength(0)
    const spawnResults = JSON.parse(await readFile(join(runDir, 'spawn_results.json'), 'utf8'))
    expect(spawnResults.results).toHaveLength(0)
  } finally {
    process.env.SPAWN_BRIDGE = originalBridge
    await rm(runDir, { recursive: true, force: true })
  }
})

it('uses SPAWN_BRIDGE=stub and records completed result', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-spawn-stub-'))
  const manifestPath = join(runDir, 'manifest.json')
  await writeFile(manifestPath, JSON.stringify({
    requests: [
      {
        openclaw: {
          args: {
            task: 'Analyze something',
            label: 'task-1',
          },
        },
      },
    ],
  }))

  const originalBridge = process.env.SPAWN_BRIDGE
  process.env.SPAWN_BRIDGE = 'stub'
  try {
    const result = await runFromManifest(manifestPath)
    expect(result.failed).toBe(false)
    const spawnResults = JSON.parse(await readFile(join(runDir, 'spawn_results.json'), 'utf8'))
    expect(spawnResults.results[0].status).toBe('completed')
    expect(spawnResults.results[0].kind).toBe('bridge')
  } finally {
    process.env.SPAWN_BRIDGE = originalBridge
    await rm(runDir, { recursive: true, force: true })
  }
})

it('records failed entry when callBridge returns empty string', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-spawn-empty-response-'))
  const manifestPath = join(runDir, 'manifest.json')
  // Use a custom bridge that returns empty output
  const bridgePath = join(runDir, 'empty-bridge.sh')
  await writeFile(bridgePath, '#!/usr/bin/env bash\necho ""\n')
  const { chmodSync } = await import('node:fs')
  chmodSync(bridgePath, 0o755)

  await writeFile(manifestPath, JSON.stringify({
    requests: [
      {
        openclaw: {
          args: {
            task: 'Analyze something',
            label: 'task-empty',
            output_file: 'out.md',
          },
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
