#!/usr/bin/env node

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { runConfluenceSync } from '../../lib/confluence-sync/syncCommand.mjs'

const option = name => {
  const index = process.argv.indexOf(name)
  return index === -1 ? undefined : process.argv[index + 1]
}

const release = option('--release') ?? '26.08'
const evidencePath = resolve(option('--evidence') ?? 'output/verification/confluence-corpus/s1/release-resume.json')
const fixtureDir = resolve('skills/strategy-knowledge/scripts/test/fixtures/confluence-tree')
const configPath = join(fixtureDir, 'source-config.json')
const baselineDir = mkdtempSync(join(tmpdir(), 'sync-uninterrupted-'))
const interruptedDir = mkdtempSync(join(tmpdir(), 'sync-resume-'))
const runId = 'interrupted-fixture'
const runDir = join(interruptedDir, '.runs', runId)

try {
  const baseline = await runConfluenceSync({ configPath, fixtureDir, outputDir: baselineDir, release })
  let interruption
  try {
    await runConfluenceSync({
      configPath,
      fixtureDir,
      outputDir: interruptedDir,
      release,
      runId,
      runDir,
      writeManifest: async () => { throw new Error('simulated interruption before manifest commit') },
    })
  } catch (error) {
    interruption = error.message
  }
  const resumed = await runConfluenceSync({
    configPath, fixtureDir, outputDir: interruptedDir, release, runId, runDir, mode: 'resume',
  })
  const report = {
    release,
    interruption,
    uninterrupted_snapshot_id: baseline.manifest.snapshot_id,
    resumed_snapshot_id: resumed.manifest.snapshot_id,
    digest_parity: baseline.manifest.snapshot_id === resumed.manifest.snapshot_id,
    resumed_writes: resumed.report.counts.writes,
    resumed_downloads: resumed.report.counts.downloads,
    worker_limits: resumed.report.workers,
    final_queue: resumed.report.queue,
  }
  await mkdir(dirname(evidencePath), { recursive: true })
  await writeFile(evidencePath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  console.log(JSON.stringify(report, null, 2))
  process.exit(report.digest_parity && report.resumed_writes === 0 && report.resumed_downloads === 0 ? 0 : 1)
} finally {
  rmSync(baselineDir, { recursive: true, force: true })
  rmSync(interruptedDir, { recursive: true, force: true })
}
