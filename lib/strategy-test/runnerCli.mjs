// lib/strategy-test/runnerCli.mjs
import { readFile } from 'node:fs/promises'
import {
  beginRun, captureFinding, recordUsage, finalizeRun, exitCodeFor,
} from './sessionRunner.mjs'
import { syncFindings } from './findingsSync.mjs'
import { rebindQaRun } from './runBinding.mjs'
import { REQUIRED_FINDING_FIELDS } from './findingSchema.mjs'

const FINDING_JSON_EXAMPLE = `{
  "type": "workflow",
  "surface": "library",
  "finding": "Pause is absent in consumption mode.",
  "snippet": "Open the More menu; Pause is not present.",
  "why": "Prevents repeated searches for an unavailable action.",
  "evidence": "scenario screenshot and observation",
  "proposed_destination": "domain-skills/library/pause.md"
}`

function malformedFindingJsonError() {
  const error = new Error(
    `payload is not valid JSON\nRequired fields: ${REQUIRED_FINDING_FIELDS.join(', ')}\nExample:\n${FINDING_JSON_EXAMPLE}`,
  )
  error.code = 'MALFORMED_JSON'
  return error
}

function usage() {
  return [
    'Usage:',
    '  strategy-test-run begin <run-id> [--runs-root <path>] [--repo-root <path>] [--json]',
    '  strategy-test-run capture-finding <run-dir> (--from-file <path> | --stdin) [--json]',
    '  strategy-test-run record-usage <run-dir> --usage-key <key> (--from-file <path> | --stdin) [--json]',
    '  strategy-test-run finalize <run-dir> [--repo-root <path>] [--json]',
    '  strategy-test-run sync-findings <run-dir> [--repo-root <path>] [--json]',
    '  strategy-test-run rebind <qa-run-dir> --run-dir <path> [--repo-root <path>] [--json]',
  ].join('\n')
}

function flagValue(args, name) {
  const i = args.indexOf(name)
  if (i === -1) return undefined
  const v = args[i + 1]
  if (!v || v.startsWith('--')) return undefined
  return v
}

function hasFlag(args, name) {
  return args.includes(name)
}

async function readInput(args) {
  const fromFile = flagValue(args, '--from-file')
  if (fromFile) {
    try { return await readFile(fromFile, 'utf8') }
    catch { const e = new Error(`cannot read ${fromFile}`); e.code = 'INPUT_FILE_UNREADABLE'; throw e }
  }
  if (hasFlag(args, '--stdin')) {
    return new Promise((resolve, reject) => {
      const chunks = []
      process.stdin.on('data', (c) => chunks.push(c))
      process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
      process.stdin.on('error', reject)
    })
  }
  const e = new Error('--from-file or --stdin is required')
  e.code = 'INPUT_FILE_UNREADABLE'
  throw e
}

function emit({ json, stdout, stderr }, payload, { viaStderr = false } = {}) {
  if (json) { stdout.write(`${JSON.stringify(payload)}\n`); return }
  const target = viaStderr ? stderr : stdout
  const text = payload.message == null
    ? JSON.stringify(payload)
    : `${payload.error_code ? `[${payload.error_code}] ` : ''}${payload.message}`
  target.write(`${text}\n`)
}

export async function runStrategyTestRunCli(argv, { stdout = process.stdout, stderr = process.stderr } = {}) {
  const [sub, ...rest] = argv
  const json = hasFlag(rest, '--json')

  if (!sub) { stderr.write(`${usage()}\n`); return 1 }

  try {
    if (sub === 'begin') {
      const runId = rest.find((a) => !a.startsWith('--'))
      if (!runId) { stderr.write(`${usage()}\n`); return 1 }
      const runsRoot = flagValue(rest, '--runs-root')
      const repoRoot = flagValue(rest, '--repo-root') ?? process.cwd()
      const result = await beginRun({ runId, runsRoot, repoRoot })
      emit({ json, stdout, stderr }, {
        ok: true,
        run_id: result.runId,
        run_dir: result.runDir,
        usage_requested: true,
        usage_instruction_path: result.usageInstructionPath,
        usage_instruction: result.usageInstruction,
      })
      return 0
    }

    // Phase 1c (BCIN-8194): repair a qa-browser-test run whose strategy-test binding points
    // at a directory that no longer exists — e.g. the git worktree it was created in was
    // deleted. Re-points run.json at a LIVE run dir; refuses anything that is not one, so a
    // rebind can never trade one dead path for another.
    if (sub === 'rebind') {
      const qaRunDir = rest.find((a) => !a.startsWith('--'))
      if (!qaRunDir) { stderr.write(`${usage()}\n`); return 1 }
      const target = flagValue(rest, '--run-dir')
      if (!target) { const e = new Error('--run-dir is required'); e.code = 'MISSING_RUN_DIR'; throw e }
      const repoRoot = flagValue(rest, '--repo-root') ?? process.cwd()
      const result = await rebindQaRun({ qaRunDir, runDir: target, repoRoot })
      emit({ json, stdout, stderr }, { ok: true, ...result })
      return 0
    }

    if (sub === 'capture-finding') {
      const runDir = rest.find((a) => !a.startsWith('--'))
      if (!runDir) { stderr.write(`${usage()}\n`); return 1 }
      const raw = await readInput(rest)
      let payload
      try { payload = JSON.parse(raw) } catch { throw malformedFindingJsonError() }
      const result = await captureFinding({ runDir, payload })
      emit({ json, stdout, stderr }, result)
      return 0
    }

    if (sub === 'record-usage') {
      const runDir = rest.find((a) => !a.startsWith('--'))
      if (!runDir) { stderr.write(`${usage()}\n`); return 1 }
      const usageKey = flagValue(rest, '--usage-key')
      if (!usageKey) { const e = new Error('--usage-key is required'); e.code = 'MISSING_USAGE_KEY'; throw e }
      const rawText = await readInput(rest)
      const result = await recordUsage({ runDir, usageKey, rawText })
      emit({ json, stdout, stderr }, result)
      return 0
    }

    if (sub === 'finalize') {
      const runDir = rest.find((a) => !a.startsWith('--'))
      if (!runDir) { stderr.write(`${usage()}\n`); return 1 }
      const repoRoot = flagValue(rest, '--repo-root') ?? process.cwd()
      const result = await finalizeRun({ runDir, repoRoot })
      emit({ json, stdout, stderr }, {
        ok: true,
        run_id: result.runId,
        run_dir: result.runDir,
        cost_report_json: result.cost_report_json,
        cost_report_md: result.cost_report_md,
        promoted_findings: result.promoted_findings,
        staged_files: result.staged_files,
      })
      return 0
    }

    if (sub === 'sync-findings') {
      const runDir = rest.find((a) => !a.startsWith('--'))
      if (!runDir) { stderr.write(`${usage()}\n`); return 1 }
      const repoRoot = flagValue(rest, '--repo-root') ?? process.cwd()
      const result = await syncFindings({ runDir, repoRoot })
      if (json) {
        emit({ json, stdout, stderr }, result)
      } else {
        const summary = `promoted ${result.promoted_count} / candidate ${result.candidate_count} / skipped ${result.skipped_count}`
        const lines = [summary]
        if (result.force_promoted?.length > 0) {
          lines.push(`force promoted: ${result.force_promoted.map((item) => item.class).join(', ')}`)
        }
        if (result.warning) lines.push(`warning: ${result.warning}`)
        stdout.write(`${lines.join('\n')}\n`)
      }
      return 0
    }

    stderr.write(`${usage()}\n`)
    return 1
  } catch (error) {
    const code = error.code
    const payload = {
      ok: false,
      error_code: code ?? 'UNKNOWN',
      message: error.message ?? '',
    }
    if (error.field) payload.field = error.field
    if (error.blocked_files) payload.blocked_files = error.blocked_files
    if (error.cost_report_json) payload.cost_report_json = error.cost_report_json
    if (error.cost_report_md) payload.cost_report_md = error.cost_report_md
    if (typeof error.promoted_findings === 'number') payload.promoted_findings = error.promoted_findings
    if (error.staged_files) payload.staged_files = error.staged_files
    emit({ json, stdout, stderr }, payload, { viaStderr: !json })
    return exitCodeFor(code) || 1
  }
}
