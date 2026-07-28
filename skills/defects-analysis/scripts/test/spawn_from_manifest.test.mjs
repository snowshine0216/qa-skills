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
    expect(output).toBe('# Stub\n')
  } finally {
    process.env.TEST_SPAWN_OUTPUT_MODE = originalMode
    await rm(runDir, { recursive: true, force: true })
  }
})

it('custom stubContentFor produces QA report content for _REPORT_FINAL.md paths', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-spawn-custom-stub-'))
  const manifestPath = join(runDir, 'manifest.json')
  await writeFile(manifestPath, JSON.stringify({
    requests: [
      {
        openclaw: {
          args: {
            task: 'Analyze',
            label: 'report',
            output_file: 'context/BCIN-1_REPORT_FINAL.md',
            output_format: 'markdown',
          },
        },
      },
    ],
  }))

  const originalMode = process.env.TEST_SPAWN_OUTPUT_MODE
  process.env.TEST_SPAWN_OUTPUT_MODE = 'materialize'
  try {
    await runFromManifest(manifestPath)
    const output = await readFile(join(runDir, 'context', 'BCIN-1_REPORT_FINAL.md'), 'utf8')
    expect(output).toMatch(/QA Risk & Defect Analysis Report/)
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
    expect(output).toEqual({})
  } finally {
    process.env.TEST_SPAWN_OUTPUT_MODE = originalMode
    await rm(runDir, { recursive: true, force: true })
  }
})

it('returns empty results immediately for empty manifest', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-spawn-empty-'))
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

it('records completed result in TEST_SPAWN_OUTPUT_MODE=materialize', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-spawn-materialize-result-'))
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

  const originalMode = process.env.TEST_SPAWN_OUTPUT_MODE
  process.env.TEST_SPAWN_OUTPUT_MODE = 'materialize'
  try {
    const result = await runFromManifest(manifestPath)
    expect(result.failed).toBe(false)
    const spawnResults = JSON.parse(await readFile(join(runDir, 'spawn_results.json'), 'utf8'))
    expect(spawnResults.results[0].status).toBe('completed')
  } finally {
    process.env.TEST_SPAWN_OUTPUT_MODE = originalMode
    await rm(runDir, { recursive: true, force: true })
  }
})

it('refuses an undispatched manifest instead of recording silent failures', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-spawn-undispatched-'))
  const manifestPath = join(runDir, 'manifest.json')

  await writeFile(manifestPath, JSON.stringify({
    requests: [
      {
        openclaw: {
          args: {
            task: 'Analyze something',
            label: 'task-undispatched',
            output_file: 'out.md',
          },
        },
      },
    ],
  }))

  try {
    // Dispatch belongs to the calling agent (CLAUDE.md "Spawn Bridge"); a
    // manifest nobody ran must say so rather than produce a results file whose
    // rows read like the analysis was attempted and failed on its merits.
    await expect(runFromManifest(manifestPath)).rejects.toThrow(/SPAWN_MANIFEST_NOT_DISPATCHED/)
  } finally {
    await rm(runDir, { recursive: true, force: true })
  }
})
