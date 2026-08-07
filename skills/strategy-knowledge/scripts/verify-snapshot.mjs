#!/usr/bin/env node
import { readFile, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { atomicWriteJson } from './lib/confluence-sync/writeCoordinator.mjs'

const digest = value => createHash('sha256').update(value).digest('hex')

export async function verifyPreviousSnapshot(
  repoRoot,
  evaluationRoot = join(repoRoot, 'output/verification/confluence-corpus/s6'),
) {
  const previousPath = join(evaluationRoot, 'all-1/result.json')
  const currentPath = join(evaluationRoot, 'all-2/result.json')
  const sourcePath = join(repoRoot, 'knowledge/sources/cqt-feature-qa/snapshots/9afa3c0dbf96f1da4f0894c76cebe711749d69a1d21482de0cd628470b66cf8f.json')
  const before = await stat(previousPath)
  const [previous, current, source] = await Promise.all([readFile(previousPath, 'utf8'), readFile(currentPath, 'utf8'), readFile(sourcePath, 'utf8')])
  const reloaded = await readFile(previousPath, 'utf8')
  const after = await stat(previousPath)
  const parsed = JSON.parse(previous)
  const sourceSnapshot = JSON.parse(source)
  const unchanged = digest(previous) === digest(reloaded) && before.mtimeMs === after.mtimeMs
  return {
    valid: unchanged && parsed.passed === true
      && parsed.network_attempts.length === 0
      && digest(previous) === digest(current),
    snapshot: 'previous', previous_path: previousPath, current_path: currentPath,
    previous_sha256: digest(previous), current_sha256: digest(current), source_snapshot: sourceSnapshot.snapshot_id,
    immutable: before.mtimeMs === after.mtimeMs, unchanged, evaluation_passed: parsed.passed,
    network_attempts: parsed.network_attempts.length,
  }
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url)
if (isMain) {
  const args = process.argv.slice(2)
  if (args.includes('--help')) {
    console.log('Usage: verify-snapshot.mjs --snapshot previous [--evidence <json>]')
  } else {
    if (args[args.indexOf('--snapshot') + 1] !== 'previous') throw new Error('--snapshot previous is required')
    const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
    const result = await verifyPreviousSnapshot(repoRoot)
    const evidence = args.includes('--evidence') ? resolve(args[args.indexOf('--evidence') + 1]) : null
    if (evidence) await atomicWriteJson(evidence, result)
    console.log(JSON.stringify(result, null, 2))
    if (!result.valid) process.exitCode = 3
  }
}
