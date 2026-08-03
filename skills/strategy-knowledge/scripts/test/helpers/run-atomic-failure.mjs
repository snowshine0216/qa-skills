#!/usr/bin/env node

import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { runConfluenceSync } from '../../lib/confluence-sync/syncCommand.mjs'

const option = name => {
  const index = process.argv.indexOf(name)
  return index === -1 ? undefined : process.argv[index + 1]
}

const evidencePath = resolve(option('--evidence') ?? 'output/verification/confluence-corpus/s1/atomic-failure.md')
const fixtureDir = resolve('skills/strategy-knowledge/scripts/test/fixtures/confluence-tree')
const configPath = join(fixtureDir, 'source-config.json')
const outputDir = mkdtempSync(join(tmpdir(), 'sync-atomic-failure-'))

try {
  const baseline = await runConfluenceSync({ configPath, fixtureDir, outputDir, release: '26.08' })
  const manifestPath = join(outputDir, 'manifest.json')
  const before = readFileSync(manifestPath, 'utf8')
  let failure
  try {
    await runConfluenceSync({
      configPath,
      fixtureDir,
      outputDir,
      release: '26.08',
      writeManifest: async () => { throw new Error('injected manifest commit failure') },
    })
  } catch (error) {
    failure = error.message
  }
  const after = readFileSync(manifestPath, 'utf8')
  const preserved = before === after
  const markdown = [
    '# Atomic manifest failure verification',
    '',
    `- Injected failure: \`${failure}\``,
    `- Previous snapshot: \`${baseline.manifest.snapshot_id}\``,
    `- Previous manifest remained byte-identical: **${preserved ? 'yes' : 'no'}**`,
    '',
  ].join('\n')
  await mkdir(dirname(evidencePath), { recursive: true })
  await writeFile(evidencePath, markdown, 'utf8')
  console.log(markdown)
  process.exit(failure && preserved ? 0 : 1)
} finally {
  rmSync(outputDir, { recursive: true, force: true })
}
