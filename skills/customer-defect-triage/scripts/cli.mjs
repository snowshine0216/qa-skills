#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCommandRegistry, dispatchCommand } from './lib/command-registry.mjs'
import { writeGateResult } from './lib/gate-writer.mjs'
import { runLiveReconciliation } from './lib/reconcile.mjs'
import { writeSourceRecord } from './lib/source-store.mjs'
import { rebuildSourceArtifacts } from './lib/source-rebuild.mjs'
import { reviewSourceApprovals, verifySourceApprovals } from './lib/approval-review.mjs'
import { verifySourcePolicyContract } from './lib/source-policy-contract.mjs'

const defaultHome = () => process.env.QA_SKILLS_HOME ?? resolve(homedir(), '.qa-skills')

const currentHeadCommit = () => {
  const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))
  const result = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8', timeout: 10_000 })
  if (result.error) throw new Error(`git rev-parse HEAD failed: ${result.error.message}`)
  if (result.signal) throw new Error(`git rev-parse HEAD stopped by signal ${result.signal}`)
  if (result.status !== 0) throw new Error(`git rev-parse HEAD failed: ${result.stderr.trim() || `exit ${result.status}`}`)
  const commit = result.stdout.trim()
  if (!/^[0-9a-f]{40}$/i.test(commit)) throw new Error('git rev-parse HEAD returned an invalid commit')
  return commit
}

const readTextIfPresent = async (path) => {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

const readJsonIfPresent = async (path) => {
  const content = await readTextIfPresent(path)
  return content == null ? null : JSON.parse(content)
}

const runtimeFor = (deps) => ({
  home: deps.home ?? defaultHome,
  readJson: deps.readJson ?? readJsonIfPresent,
  readText: deps.readText ?? readTextIfPresent,
  writeSourceRecord: deps.writeSourceRecord ?? writeSourceRecord,
  rebuildSource: deps.rebuildSource ?? rebuildSourceArtifacts,
  reconcile: deps.reconcile ?? ((options) => runLiveReconciliation(options, {
    currentCommit: deps.currentCommit ?? currentHeadCommit,
  })),
  reviewSourceApprovals: deps.reviewSourceApprovals ?? reviewSourceApprovals,
  verifySourceApprovals: deps.verifySourceApprovals ?? ((options) => verifySourceApprovals(options, { currentCommit: deps.currentCommit ?? currentHeadCommit })),
  verifySourcePolicyContract: deps.verifySourcePolicyContract ?? ((options) => verifySourcePolicyContract(options, { currentCommit: deps.currentCommit ?? currentHeadCommit })),
  currentCommit: deps.currentCommit ?? currentHeadCommit,
  writeGate: deps.writeGate ?? writeGateResult,
})

export const runCli = (args, deps = {}) =>
  dispatchCommand(args, createCommandRegistry(runtimeFor(deps), deps.commandHandlers))

const writeResult = ({ exitCode, stdout, stderr }) => {
  if (stdout) process.stdout.write(stdout)
  if (stderr) process.stderr.write(stderr)
  process.exitCode = exitCode
}

const executedPath = process.argv[1] ? resolve(process.argv[1]) : ''
const currentPath = fileURLToPath(import.meta.url)
if (executedPath === currentPath) {
  runCli(process.argv.slice(2)).then(writeResult).catch((error) => {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 3
  })
}
