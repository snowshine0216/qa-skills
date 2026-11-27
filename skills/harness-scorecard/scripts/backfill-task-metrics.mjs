#!/usr/bin/env node
// CLI: node skills/harness-scorecard/scripts/backfill-task-metrics.mjs [--skill <s>]… [--write] [--ledger <path>] [--t0 <status.json>] [--json]
// Writes qa-task-metrics/v1 records for the historic runs of the five newly adopted skills from the scorecard ledger
// (design-backfill.md T35), each built with its skill's own builder. A dry run is the default and writes nothing
// anywhere; --write writes only when reconciliation passes and no record is invalid or unrecordable. The main root is
// resolveMainRepoRoot (QA_SKILLS_MAIN_ROOT overrides) and is refused when it is a managed checkout; the ledger is
// <main-root>/output/harness-scorecard/ledger.sqlite, read-only (--ledger points elsewhere, dry run only).
// Exit 0 ok, 1 aborted (reconciliation, an invalid, unrecordable or unwritable record — a live record, a target
// outside output/ — or a write that failed midway, reported with the paths written before it), 2 bad arguments, a
// refused root or an unreadable input ({"error"} on stderr). The report is markdown on stdout, or JSON with --json.
import { parseArgs } from 'node:util'
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { resolveMainRepoRoot } from '../../../lib/run-trace/paths.mjs'
import { isManagedCheckout } from '../../../lib/run-trace/managedCheckout.mjs'
import { projectsDirOf } from '../../../lib/run-trace/usage/sessionFiles.mjs'
import { dataPaths } from '../../../lib/scorecard-ledger/paths.mjs'
import { runBackfill } from './lib/backfill/pipeline.mjs'
import { renderMarkdown } from './lib/backfill/report.mjs'
import { BACKFILL_SKILLS } from './lib/backfill/runs.mjs'

const USAGE = 'usage: node skills/harness-scorecard/scripts/backfill-task-metrics.mjs [--skill <s>]… [--write] [--ledger <path>] [--t0 <status.json>] [--json]'
const OPTIONS = Object.freeze({
  skill: { type: 'string', multiple: true }, write: { type: 'boolean' }, ledger: { type: 'string' }, t0: { type: 'string' }, json: { type: 'boolean' },
})

const refuse = (error) => ({ code: 2, stdout: '', stderr: `${JSON.stringify({ error })}\n` })

const optionsOf = (values) => {
  const skills = values.skill ?? [...BACKFILL_SKILLS]
  const unknown = skills.filter((s) => !BACKFILL_SKILLS.includes(s))
  if (unknown.length) return { error: `unknown skill ${unknown.join(', ')}; one of ${BACKFILL_SKILLS.join(', ')}` }
  if (values.write && values.ledger) return { error: '--ledger is allowed with a dry run only' }
  return { skills: BACKFILL_SKILLS.filter((s) => skills.includes(s)), write: values.write === true, ledger: values.ledger ?? null, t0: values.t0 ?? null, json: values.json === true }
}

/** argv → { skills, write, ledger, t0, json } | { error }. Pure. */
export const parse = (argv) => {
  try {
    const { values, positionals } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true })
    return positionals.length ? { error: USAGE } : optionsOf(values)
  } catch (err) {
    return { error: `${err.message}; ${USAGE}` }
  }
}

const mainRootOf = (env) => {
  try {
    const root = resolveMainRepoRoot({ env })
    return isManagedCheckout(root) ? { error: `main root ${root} is a managed checkout; set QA_SKILLS_MAIN_ROOT to the primary checkout` } : { root }
  } catch (err) {
    return { error: err.message }
  }
}

const render = (result, json) => ({ code: result.aborted ? 1 : 0, stdout: json ? `${JSON.stringify(result, null, 2)}\n` : renderMarkdown(result), stderr: '' })

export const main = async (argv, { env = process.env } = {}) => {
  const args = parse(argv)
  if (args.error) return refuse(args.error)
  const { root, error } = mainRootOf(env)
  if (error) return refuse(error)
  try {
    const result = await runBackfill({
      mainRoot: root, ledgerPath: args.ledger ?? dataPaths(root).store, t0Path: args.t0, skills: args.skills, write: args.write, projectsDir: projectsDirOf(env),
    })
    return render(result, args.json)
  } catch (err) {
    return refuse(err instanceof Error ? err.message : String(err))
  }
}

if (isMainModule(import.meta.url)) {
  const result = await main(process.argv.slice(2))
  if (result.stdout) process.stdout.write(result.stdout)
  if (result.stderr) process.stderr.write(result.stderr)
  process.exitCode = result.code
}
