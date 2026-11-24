#!/usr/bin/env node
// CLI: node lib/run-trace/cli/stage.mjs --run-dir <dir> --stage <name> --open|--close|--fail|--skip
//      [--minutes <n>]   (with --close only: the owner's review minutes, stored as "owner-minutes:<n>")
// Appends one buildStageRecord line to <run-dir>/trace.jsonl through appendTraceSync, the shape
// usage/traceSteps.mjs pairs into step windows. The stage is a lower-case slug; a skill passes its own
// step list as deps.stages (skills/qa-test-plan/scripts/stage.mjs), since lib never imports a skill. A
// trace.jsonl that is a symlink is refused. Best effort,
// like lib/run-receipt/stamp.mjs: every failure is one JSON line on stderr with exit 2, never a
// stack trace, and the caller ignores it. No token counts go in the trace.
import { parseArgs } from 'node:util'
import { existsSync, lstatSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { buildStageRecord } from '../events.mjs'
import { TRACE_FILENAME, appendTraceSync } from '../writer.mjs'

const STAGE_SLUG = /^[a-z][a-z0-9-]{0,39}$/

const LIFECYCLES = Object.freeze(['open', 'close', 'fail', 'skip'])
const OPTIONS = Object.freeze({
  'run-dir': { type: 'string' },
  stage: { type: 'string' },
  minutes: { type: 'string' },
  ...Object.fromEntries(LIFECYCLES.map((name) => [name, { type: 'boolean' }])),
})

const failure = (error) => ({ code: 2, stdout: '', stderr: JSON.stringify({ error }) })

const parse = (argv) => {
  try {
    return { values: parseArgs({ args: argv, options: OPTIONS, strict: true }).values }
  } catch (err) {
    return { error: `invalid arguments: ${err.message}` }
  }
}

const isDirectory = (path) => existsSync(path) && statSync(path).isDirectory()
const isSymlink = (path) => {
  try {
    return lstatSync(path).isSymbolicLink()
  } catch {
    return false
  }
}

const stageError = (stage, stages) => {
  if (stages) return stages.includes(stage) ? null : `stage must be one of ${stages.join('|')}`
  return typeof stage === 'string' && STAGE_SLUG.test(stage) ? null : 'stage must be a lower-case slug (a-z, 0-9, -)'
}

const minutesReason = (minutes, lifecycle) => {
  if (minutes === undefined) return { reason: null }
  if (lifecycle !== 'close') return { error: '--minutes goes with --close only' }
  const value = Number(minutes)
  if (minutes.trim() === '' || !Number.isFinite(value) || value < 0) return { error: 'minutes must be a number >= 0' }
  return { reason: `owner-minutes:${value}` }
}

const validate = (values, cwd, stages) => {
  const badStage = stageError(values.stage, stages)
  if (badStage) return { error: badStage }
  const chosen = LIFECYCLES.filter((name) => values[name])
  if (chosen.length !== 1) return { error: `give exactly one of ${LIFECYCLES.map((n) => `--${n}`).join('|')}` }
  const { reason, error } = minutesReason(values.minutes, chosen[0])
  if (error) return { error }
  const runDir = typeof values['run-dir'] === 'string' ? resolve(cwd, values['run-dir']) : null
  if (!runDir || !isDirectory(runDir)) return { error: 'run-dir must be an existing directory' }
  if (isSymlink(join(runDir, TRACE_FILENAME))) return { error: `${TRACE_FILENAME} is a symlink; refusing to write through it` }
  return { request: { runDir, stage: values.stage, lifecycle: chosen[0], reason } }
}

export const main = (argv, deps = {}) => {
  const now = deps.now ?? new Date().toISOString()
  const parsed = parse(argv)
  if (parsed.error) return failure(parsed.error)
  const checked = validate(parsed.values, deps.cwd ?? process.cwd(), deps.stages ?? null)
  if (checked.error) return failure(checked.error)
  const { runDir, stage, lifecycle, reason } = checked.request
  // noFollow closes the gap between the lstat check above and the write (a symlink planted in between).
  const append = deps.appendTraceSync ?? appendTraceSync
  const { written } = append(runDir, buildStageRecord({ stage, lifecycle, reason, timestamp: now }), { noFollow: true })
  return written ? { code: 0, stdout: join(runDir, TRACE_FILENAME), stderr: '' } : failure('could not write the trace')
}

const isEntry = () => Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href

if (isEntry()) {
  const result = main(process.argv.slice(2))
  if (result.stdout) process.stdout.write(`${result.stdout}\n`)
  if (result.stderr) process.stderr.write(`${result.stderr}\n`)
  process.exitCode = result.code
}
