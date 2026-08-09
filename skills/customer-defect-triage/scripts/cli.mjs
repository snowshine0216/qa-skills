#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { requireGate, stageFromArgs, writeGateOptions } from './lib/gate-command.mjs'
import { writeGateResult } from './lib/gate-writer.mjs'
import { runLiveReconciliation } from './lib/reconcile.mjs'
import { normalizeSourceRecord } from './lib/source-record.mjs'
import { writeSourceRecord } from './lib/source-store.mjs'

const USAGE = `Usage: customer-defect-triage <command> [options]

Commands:
  ingest --fixture <path> --output-dir <dir>  Normalize and sanitize a Jira fixture
  reconcile --keys <CSV> --output-dir <dir>  Compare persisted metadata with live Jira
  write-gate --stage <N> --automated <CSV> --eyeball <CSV> --decision green --approved-by <name>
  require-gate --stage <positive-integer>  Validate a completed stage gate
  help                                     Show this help
`

const optionValue = (args, name) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : null
}

const defaultHome = () =>
  process.env.QA_SKILLS_HOME ?? resolve(homedir(), '.qa-skills')

const currentHeadCommit = () => {
  const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))
  const result = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: repoRoot,
    encoding: 'utf8',
    timeout: 10_000,
  })
  if (result.error) throw new Error(`git rev-parse HEAD failed: ${result.error.message}`)
  if (result.signal) throw new Error(`git rev-parse HEAD stopped by signal ${result.signal}`)
  if (result.status !== 0) {
    throw new Error(`git rev-parse HEAD failed: ${result.stderr.trim() || `exit ${result.status}`}`)
  }
  const commit = result.stdout.trim()
  if (!/^[0-9a-f]{40}$/i.test(commit)) {
    throw new Error('git rev-parse HEAD returned an invalid commit')
  }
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

const ingestFixture = async (args, deps) => {
  const fixturePath = optionValue(args, '--fixture')
  const outputDir = optionValue(args, '--output-dir')
  if (!fixturePath || !outputDir) {
    throw Object.assign(new Error('ingest requires --fixture <path> --output-dir <dir>'), {
      type: 'USAGE_ERROR',
    })
  }
  const source = await deps.readJson(fixturePath)
  if (!source) throw new Error(`Fixture not found: ${fixturePath}`)
  const records = source.issues.map((item) =>
    normalizeSourceRecord({ ...item, fieldIds: source.fieldIds }))
  const results = await Promise.all(records.map((record) =>
    deps.writeSourceRecord(outputDir, record)))
  return { count: results.length }
}

const reconcileOptions = (args) => {
  const keys = (optionValue(args, '--keys') ?? '').split(',').filter(Boolean)
  const outputDir = optionValue(args, '--output-dir')
  const invalidKey = keys.find((key) => !/^[A-Z][A-Z0-9]+-\d+$/.test(key))
  if (keys.length === 0 || !outputDir || invalidKey) {
    throw Object.assign(
      new Error('reconcile requires --keys <JIRA-1,JIRA-2> --output-dir <dir>'),
      { type: 'USAGE_ERROR' }
    )
  }
  return { keys, outputDir }
}

const commandFailure = (error) => ({
  exitCode: error.type === 'USAGE_ERROR' ? 1 : 3,
  stdout: '',
  stderr: `${error.message}\n`,
})

const handleIngest = async (args, runtime) => {
  try {
    const result = await ingestFixture(args, runtime)
    const suffix = result.count === 1 ? '' : 's'
    return {
      exitCode: 0,
      stdout: `Ingested ${result.count} customer defect${suffix}\n`,
      stderr: '',
    }
  } catch (error) {
    return commandFailure(error)
  }
}

const handleReconcile = async (args, runtime) => {
  try {
    const report = await runtime.reconcile(reconcileOptions(args))
    return {
      exitCode: report.mismatchCount === 0 ? 0 : 3,
      stdout: `mismatchCount: ${report.mismatchCount}\nReview: ${report.reportPath}\n`,
      stderr: '',
    }
  } catch (error) {
    return commandFailure(error)
  }
}

const handleGate = async (args, runtime) => {
  const stage = stageFromArgs(args)
  if (!stage) {
    return {
      exitCode: 1,
      stdout: '',
      stderr: `require-gate requires --stage <positive-integer>\n${USAGE}`,
    }
  }
  try {
    await requireGate(stage, runtime)
    return { exitCode: 0, stdout: `Stage ${stage} gate: green\n`, stderr: '' }
  } catch (error) {
    return commandFailure(error)
  }
}

const handleWriteGate = async (args, runtime) => {
  try {
    const result = await runtime.writeGate(writeGateOptions(args, runtime.home()))
    return { exitCode: 0, stdout: `Stage ${stageFromArgs(args)} gate written: ${result.path}\n`, stderr: '' }
  } catch (error) {
    return commandFailure(error)
  }
}

export async function runCli(args, deps = {}) {
  const runtime = {
    home: deps.home ?? defaultHome,
    readJson: deps.readJson ?? readJsonIfPresent,
    readText: deps.readText ?? readTextIfPresent,
    writeSourceRecord: deps.writeSourceRecord ?? writeSourceRecord,
    reconcile: deps.reconcile ?? runLiveReconciliation,
    currentCommit: deps.currentCommit ?? currentHeadCommit,
    writeGate: deps.writeGate ?? writeGateResult,
  }
  const [command] = args
  if (!command || command === '--help' || command === '-h' || command === 'help') {
    return { exitCode: 0, stdout: USAGE, stderr: '' }
  }
  if (command === 'ingest') return handleIngest(args.slice(1), runtime)
  if (command === 'reconcile') return handleReconcile(args.slice(1), runtime)
  if (command === 'write-gate') return handleWriteGate(args.slice(1), runtime)
  if (command !== 'require-gate') {
    return { exitCode: 1, stdout: '', stderr: `Unknown command '${command}'\n${USAGE}` }
  }
  return handleGate(args.slice(1), runtime)
}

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
