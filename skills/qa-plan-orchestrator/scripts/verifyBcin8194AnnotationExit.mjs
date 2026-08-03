#!/usr/bin/env node
import { resolve } from 'node:path'
import { verifyBcin8194Snapshot } from './verification/bcin8194ExitChecks.mjs'
import { assertRunDirectory, loadBcin8194Snapshot } from './verification/bcin8194ExitSnapshot.mjs'

const args = process.argv.slice(2)
const runArg = args.find((arg) => !arg.startsWith('--'))
const checkIndex = args.indexOf('--check')
const only = checkIndex >= 0 ? args[checkIndex + 1] : null

if (!runArg || (only && only !== 'ux-citations')) {
  console.error('Usage: node verifyBcin8194AnnotationExit.mjs <fresh-run-dir> [--check ux-citations]')
  process.exit(1)
}

try {
  const runDir = resolve(runArg)
  await assertRunDirectory(runDir)
  const result = verifyBcin8194Snapshot(await loadBcin8194Snapshot(runDir), { only })
  result.checks.forEach((row) => console.log(`${row.ok ? 'PASS' : 'FAIL'} ${row.id}: ${row.detail}`))
  console.log(`BCIN-8194 annotation exit: ${result.checks.length - result.failures.length} passed, ${result.failures.length} failed`)
  if (result.failures.length > 0) process.exitCode = 1
} catch (error) {
  console.error(`BCIN-8194 annotation exit verifier failed: ${error.message}`)
  process.exitCode = 1
}
