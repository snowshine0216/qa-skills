#!/usr/bin/env node
/**
 * aggregate.mjs — Build benchmark.json for the per-phase dashboard.
 *
 * Reads:
 *   - The eval report JSON (from `npm run eval` stdout, written to a file
 *     with --output, or piped via stdin) — the source of truth for case-
 *     level pass/fail and per-phase artifact paths.
 *   - For each case, the run dir's eval/<phase>.json files.
 *
 * Writes:
 *   - benchmark.json compatible with the skill-creator's eval-viewer schema,
 *     extended with a `per_phase` block that the dashboard consumes.
 *
 * Usage:
 *   node aggregate.mjs --report <eval-report.json> --out runs/<ts>/benchmark.json
 *   node aggregate.mjs < eval-report.json > benchmark.json
 *
 * The report can be the JSON object from `npm run eval` stdout — it has the
 * shape `{ ok, dry_run, cases: [{feature_id, run_dir, phases: {...}}], generated_at }`.
 */
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { getMaxRounds } from './lib/retryConfig.mjs'
import { EVALUATED_PHASES } from './perPhase/index.mjs'

async function readJsonFile(path) {
  const raw = await readFile(path, 'utf8')
  return JSON.parse(raw)
}

async function readJsonStdin() {
  return await new Promise((resolve, reject) => {
    let data = ''
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', (chunk) => { data += chunk })
    process.stdin.on('end', () => {
      try { resolve(JSON.parse(data)) } catch (err) { reject(err) }
    })
    process.stdin.on('error', reject)
  })
}

async function loadPhaseEvalsForCase(runDir) {
  const evals = {}
  await Promise.all(
    EVALUATED_PHASES.map(async (phaseId) => {
      try {
        const path = join(runDir, 'eval', `${phaseId}.json`)
        const content = await readFile(path, 'utf8')
        evals[phaseId] = JSON.parse(content)
      } catch {
        evals[phaseId] = null
      }
    })
  )
  return evals
}

function passRateOf(evaluation) {
  if (!evaluation || !Array.isArray(evaluation.validators) || evaluation.validators.length === 0) return null
  const passed = evaluation.validators.filter((v) => v.ok).length
  return +(passed / evaluation.validators.length).toFixed(3)
}

export function buildPerPhaseMatrix(cases) {
  const matrix = {}
  const artifactLinks = {}

  for (const c of cases) {
    matrix[c.feature_id] = {}
    artifactLinks[c.feature_id] = {}
    for (const phaseId of EVALUATED_PHASES) {
      const evaluation = c.phaseEvals?.[phaseId]
      if (!evaluation) {
        matrix[c.feature_id][phaseId] = { pass_rate: null, duration_ms: null, validators: [], llm_grade: null, missing: true }
        artifactLinks[c.feature_id][phaseId] = []
        continue
      }
      matrix[c.feature_id][phaseId] = {
        pass_rate: passRateOf(evaluation),
        duration_ms: evaluation.duration_ms ?? null,
        tokens: evaluation.tokens ?? null,
        validators: evaluation.validators || [],
        quantitative: evaluation.quantitative || {},
        llm_grade: evaluation.llm_grade || null,
        missing: Boolean(evaluation.missing),
        // Retry metadata merged into eval/<phase>.json by run-eval.mjs after
        // the round loop completes. Non-retry phases (phase3, phase7) pass
        // through as undefined — dashboard's `typeof round1_ok === 'boolean'`
        // check filters them out and falls back to the pass-rate gradient.
        round1_ok: evaluation.round1_ok,
        final_round: evaluation.final_round,
        rescue: evaluation.rescue,
        exhausted: evaluation.exhausted,
        // run_dir is passed through as-is (typically an absolute path from
        // run-eval.mjs, or relative when callers construct it that way).
        // Dashboard hrefs will resolve if dashboard.html is written alongside
        // the run tree; otherwise the caller is responsible for making
        // run_dir reachable from the dashboard's HTML location.
        run_dir: c.run_dir,
      }
      artifactLinks[c.feature_id][phaseId] = evaluation.artifact_paths || []
    }
  }

  return {
    phases: EVALUATED_PHASES,
    cases: cases.map((c) => c.feature_id),
    matrix,
    artifact_links: artifactLinks,
  }
}

function buildSkillCreatorRuns(cases) {
  // Map per-phase results into the standard benchmark.json `runs` array so
  // the existing eval-viewer "Outputs" tab works without modification.
  const runs = []
  for (const c of cases) {
    const validators = []
    for (const phaseId of EVALUATED_PHASES) {
      const e = c.phaseEvals?.[phaseId]
      if (e?.validators) {
        for (const v of e.validators) {
          validators.push({ text: `[${phaseId}] ${v.name}`, passed: v.ok, evidence: (v.failures || []).join('; ') })
        }
      }
    }
    const passed = validators.filter((v) => v.passed).length
    const total = validators.length
    runs.push({
      eval_id: c.feature_id,
      eval_name: c.feature_id,
      configuration: 'with_skill',
      run_number: 1,
      result: {
        pass_rate: total > 0 ? +(passed / total).toFixed(3) : 0,
        passed, failed: total - passed, total,
        time_seconds: sumPhaseDurationsSeconds(c.phaseEvals),
        tokens: sumPhaseTokens(c.phaseEvals),
        tool_calls: 0,
        errors: c.error ? 1 : 0,
      },
      expectations: validators,
      notes: c.error ? [c.error] : [],
    })
  }
  return runs
}

function sumPhaseDurationsSeconds(phaseEvals) {
  if (!phaseEvals) return 0
  let totalMs = 0
  for (const phaseId of EVALUATED_PHASES) {
    const e = phaseEvals[phaseId]
    if (e?.duration_ms) totalMs += e.duration_ms
  }
  return +(totalMs / 1000).toFixed(2)
}

// Aggregate token totals from per-phase token side-cars. Returns null when no
// phase has token data (current state — bridges don't emit tokens yet), or the
// integer sum when at least one phase has a populated side-car. Never returns 0
// for an absent side-car so callers can distinguish "zero tokens" from "unknown".
function sumPhaseTokens(phaseEvals) {
  if (!phaseEvals) return null
  let total = null
  for (const phaseId of EVALUATED_PHASES) {
    const tokens = phaseEvals[phaseId]?.tokens?.total
    if (tokens != null) total = (total ?? 0) + tokens
  }
  return total
}

function summarize(runs) {
  if (runs.length === 0) {
    return {
      with_skill: { pass_rate: { mean: 0, stddev: 0 }, time_seconds: { mean: 0, stddev: 0 }, tokens: { mean: 0, stddev: 0 } },
    }
  }
  const passRates = runs.map((r) => r.result.pass_rate)
  const times = runs.map((r) => r.result.time_seconds)
  const tokens = runs.map((r) => r.result.tokens)
  return {
    with_skill: {
      pass_rate: stat(passRates),
      time_seconds: stat(times),
      tokens: stat(tokens),
    },
  }
}

function stat(values) {
  const mean = values.reduce((a, b) => a + b, 0) / Math.max(values.length, 1)
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / Math.max(values.length, 1)
  const stddev = Math.sqrt(variance)
  return {
    mean: +mean.toFixed(3),
    stddev: +stddev.toFixed(3),
    min: values.length ? Math.min(...values) : 0,
    max: values.length ? Math.max(...values) : 0,
  }
}

// Pure: compute round1_pass_rate / retry_rescue_count / exhausted_count from
// the per-case map { <featureId>: { <phaseId>: {round1_ok, rescue, exhausted} } }.
// Only cells carrying retry metadata are counted; non-retry phases (phase3,
// phase7) are ignored so their absence doesn't dilute the denominator.
export function computeRoundHeadlines(perCase) {
  let round1Ok = 0
  let cellsWithRetry = 0
  let rescue = 0
  let exhausted = 0
  for (const phases of Object.values(perCase || {})) {
    for (const cell of Object.values(phases || {})) {
      if (cell && typeof cell.round1_ok === 'boolean') {
        cellsWithRetry += 1
        if (cell.round1_ok) round1Ok += 1
        if (cell.rescue) rescue += 1
        if (cell.exhausted) exhausted += 1
      }
    }
  }
  return {
    round1_pass_rate: cellsWithRetry > 0 ? round1Ok / cellsWithRetry : null,
    retry_rescue_count: rescue,
    exhausted_count: exhausted,
  }
}

export async function buildBenchmark(report) {
  const cases = await Promise.all(
    (report.cases || []).map(async (c) => ({
      ...c,
      phaseEvals: c.run_dir ? await loadPhaseEvalsForCase(c.run_dir) : null,
    }))
  )

  const runs = buildSkillCreatorRuns(cases)
  const per_phase = buildPerPhaseMatrix(cases)

  // Reshape cases → { featureId: { phaseId: phaseEvalJson } } for round headlines.
  const perCasePhaseFiles = Object.fromEntries(
    cases.map((c) => [c.feature_id, c.phaseEvals || {}])
  )
  const roundHeadlines = computeRoundHeadlines(perCasePhaseFiles)

  return {
    metadata: {
      skill_name: 'qa-plan-orchestrator',
      timestamp: report.generated_at || new Date().toISOString(),
      evals_run: cases.map((c) => c.feature_id),
      runs_per_configuration: 1,
      dry_run: Boolean(report.dry_run),
      // Resolved from MAX_PHASE_ROUNDS (same env var run-eval.mjs uses when
      // driving the retry loop). The dashboard reads this for tooltip
      // rendering ("round N/M") so the heatmap reflects the ceiling the
      // run actually used rather than dashboard.mjs's fallback default.
      //
      // Process-lifetime assumption: aggregate.mjs is invoked as its own
      // Node subprocess (either via `node aggregate.mjs` or via npm scripts
      // that spawn it fresh). The memoized cache in retryConfig.mjs is
      // therefore scoped to a single aggregation run. If a future caller
      // imports buildBenchmark into a long-lived process that also drives
      // run-eval under a different MAX_PHASE_ROUNDS, call
      // __resetMaxRoundsCache() between invocations.
      max_rounds: getMaxRounds(),
    },
    runs,
    run_summary: summarize(runs),
    per_phase,
    round_headlines: roundHeadlines,
    notes: [],
  }
}

async function main() {
  const args = process.argv.slice(2)
  const reportPath = args.includes('--report') ? args[args.indexOf('--report') + 1] : null
  const outPath = args.includes('--out') ? args[args.indexOf('--out') + 1] : null

  const report = reportPath ? await readJsonFile(reportPath) : await readJsonStdin()
  const benchmark = await buildBenchmark(report)

  const out = JSON.stringify(benchmark, null, 2) + '\n'
  if (outPath) {
    await mkdir(dirname(resolve(outPath)), { recursive: true })
    await writeFile(outPath, out, 'utf8')
    process.stderr.write(`[aggregate] benchmark written to ${outPath}\n`)
  } else {
    process.stdout.write(out)
  }
}

if (process.argv[1] && resolve(process.argv[1]).endsWith('aggregate.mjs')) {
  main().catch((err) => { process.stderr.write(`[aggregate] error: ${err.message}\n`); process.exit(1) })
}
