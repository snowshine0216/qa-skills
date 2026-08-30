import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runSingleAgent } from '../../lib/spawnAgents.mjs'
import { ensureUsageSidecar } from '../../lib/spawn/usageSidecars.mjs'

describe('ensureUsageSidecar', () => {
  it('writes an estimated sidecar next to the output file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'qpo-usage-sidecar-'))
    try {
      const outputFile = join(dir, 'phase7_output.md')
      const output = `${'# classifier narrative\n'.repeat(40)}enough tokens to measure\n`
      const document = await ensureUsageSidecar({ outputFile, output })
      expect(document?.schema_version).toBe(1)
      expect(document?.source).toBe('estimated')
      expect(document?.output_tokens).toBeGreaterThan(0)
      const written = JSON.parse(await readFile(`${outputFile}.usage.json`, 'utf8'))
      expect(written.output_tokens).toBe(document.output_tokens)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('spawn completion writes usage sidecars for every phase', () => {
  let tmpDir
  const origBridge = process.env.SPAWN_BRIDGE

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'qpo-usage-complete-'))
    process.env.SPAWN_BRIDGE = 'orchestrator'
  })

  afterEach(async () => {
    if (origBridge === undefined) delete process.env.SPAWN_BRIDGE
    else process.env.SPAWN_BRIDGE = origBridge
    await rm(tmpDir, { recursive: true, force: true })
  })

  it('writes a sidecar when a non-phase4a output is already on disk', async () => {
    const outputFile = join(tmpDir, 'objects_classifier_output.md')
    await writeFile(outputFile, `${'# objects classifier\n'.repeat(40)}token-bearing output\n`, 'utf8')

    const result = await runSingleAgent(
      'objects-classifier',
      'Classify objects to create.',
      outputFile,
      { phaseId: 'phase7', agentName: 'qa-coverage-mapper' },
    )

    expect(result.status).toBe('completed')
    const sidecar = JSON.parse(await readFile(`${outputFile}.usage.json`, 'utf8'))
    expect(sidecar.schema_version).toBe(1)
    expect(sidecar.output_tokens).toBeGreaterThan(0)
  })
})
