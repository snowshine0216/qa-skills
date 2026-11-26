#!/usr/bin/env node
// CLI: node lib/task-metrics/cli/effort.mjs --run-dir <dir> --skill <name> --activity <slug> --minutes <n>
//      [--round <id>] [--note <text>]
// Records the minutes the owner reports at a stop (SPEC-contract-ext C2) as one line in
// <run-dir>/metrics/human-effort.jsonl. Prints {"written": "<path>"}; exit 2 with one JSON line on
// stderr for bad input. Callers treat it as best effort: a failure never blocks a skill.
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { buildEffortEntry } from '../effort.mjs'
import { appendEffort } from '../effortIo.mjs'

const OPTIONS = Object.freeze({
  'run-dir': { type: 'string' }, skill: { type: 'string' }, activity: { type: 'string' },
  minutes: { type: 'string' }, round: { type: 'string' }, note: { type: 'string' },
})

const refuse = (error) => ({ code: 2, stdout: '', stderr: JSON.stringify({ error }) })

const parse = (argv) => {
  try {
    return { values: parseArgs({ args: argv, options: OPTIONS, strict: true }).values }
  } catch (err) {
    return { error: `invalid arguments: ${err.message}` }
  }
}

const minutesOf = (text) => (typeof text === 'string' && /^\d+(\.\d+)?$/.test(text.trim()) ? Number(text) : Number.NaN)

export const main = (argv, { now = () => new Date(), cwd = process.cwd() } = {}) => {
  const { values, error } = parse(argv)
  if (error) return refuse(error)
  if (!values['run-dir']) return refuse('--run-dir is required')
  const { entry, errors } = buildEffortEntry({
    at: now().toISOString(), skill: values.skill, activity: values.activity, minutes: minutesOf(values.minutes),
    round: values.round ?? null, note: values.note ?? null,
  })
  if (errors.length) return refuse(errors.join('; '))
  try {
    return { code: 0, stdout: JSON.stringify({ written: appendEffort(resolve(cwd, values['run-dir']), entry) }), stderr: '' }
  } catch (err) {
    return refuse(err.message)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = main(process.argv.slice(2))
  if (result.stdout) process.stdout.write(`${result.stdout}\n`)
  if (result.stderr) process.stderr.write(`${result.stderr}\n`)
  process.exitCode = result.code
}
