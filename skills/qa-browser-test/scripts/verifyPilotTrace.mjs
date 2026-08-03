#!/usr/bin/env node
import { fileURLToPath } from 'node:url'
import { TRACE_PIPELINE } from './lib/run-context/stagePipeline.mjs'
import { usageTelemetryViolations } from './lib/run-reporting/pilotUsageGate.mjs'
const asArray = (value) => (Array.isArray(value) ? value : [])
const nonEmpty = (value) => typeof value === 'string' && value.trim() !== ''
const unique = (values) => [...new Set(values)]
const expectedStages = TRACE_PIPELINE.map(({ stage }) => stage)
const gateOnlyOutputStages = new Set(['review', 'user_plan_approval'])
const record = (condition, message) => (condition ? [] : [message])
const invocationParam = (phase, key) => asArray(phase?.invocation?.params).find((row) => row?.key === key)?.value
function phaseViolations(phase) {
  if (!phase?.ran) {
    const stage = phase?.stage ?? 'unknown'
    return [
      `${stage}: finalized pilot phase was not run`,
      ...record(nonEmpty(phase?.not_run_reason), `${stage}: not-run phase has no explicit reason`),
    ]
  }
  const stage = phase.stage ?? 'unknown'
  const calls = asArray(phase.llm_calls)
  const inputs = asArray(phase.artifacts?.in)
  const outputs = asArray(phase.artifacts?.out)
  const explicitlySkipped = invocationParam(phase, 'stage_status') === 'skipped'
  const callViolations = calls.flatMap((call, index) => [
    ...record(nonEmpty(call.prompt_path), `${stage}: LLM call ${index + 1} has no prompt path`),
    ...record(nonEmpty(call.output_path), `${stage}: LLM call ${index + 1} has no output path`),
    ...record(call.lifecycle === 'completed', `${stage}: LLM call ${index + 1} lifecycle is ${call.lifecycle ?? 'missing'}`),
  ])
  return [
    ...record(phase.invocation?.measurable === true, `${stage}: invocation parameters are not measurable`),
    ...record(stage === 'init' || inputs.length > 0, `${stage}: no declared inputs were traced`),
    ...record(
      outputs.some((row) => row.present === true)
        || explicitlySkipped
        || (gateOnlyOutputStages.has(stage) && Number(phase.totals?.gates_pass ?? 0) > 0),
      `${stage}: no declared output artifact is present`,
    ),
    ...record(calls.length === 0 || asArray(phase.prompts).length > 0, `${stage}: LLM calls have no prompt records`),
    ...record(calls.length === 0 || asArray(phase.agent_outputs).length > 0, `${stage}: LLM calls have no agent output records`),
    ...callViolations,
  ]
}
function reservedPhaseViolations(phases) {
  const actual = asArray(phases).map((phase) => phase?.stage).filter(nonEmpty)
  const missing = expectedStages.filter((stage) => !actual.includes(stage))
  const unexpected = unique(actual.filter((stage) => !expectedStages.includes(stage)))
  const duplicates = unique(actual.filter((stage, index) => actual.indexOf(stage) !== index))
  return [
    ...missing.map((stage) => `dashboard omitted reserved phase: ${stage}`),
    ...unexpected.map((stage) => `dashboard exposed unexpected phase: ${stage}`),
    ...duplicates.map((stage) => `dashboard duplicated reserved phase: ${stage}`),
    ...record(sameSequence(actual, expectedStages), 'dashboard phase order does not match TRACE_PIPELINE'),
  ]
}
const sameSequence = (left, right) => JSON.stringify(left) === JSON.stringify(right)
function scopeViolations(scope, manifest) {
  const priorities = unique(asArray(scope?.selected_priorities))
  const units = asArray(manifest?.execution_units)
  const priorityById = new Map(units.map((unit) => [unit.unit_id, unit.priority]))
  const selected = unique(asArray(scope?.selected_ids))
  const expectedP0 = unique(units.filter((unit) => unit.priority === 'P0').map((unit) => unit.unit_id))
  const missingP0 = expectedP0.filter((id) => !selected.includes(id))
  const foreign = selected.filter((id) => priorityById.get(id) !== 'P0')
  return [
    ...record(scope?.expression === 'priority:P0', `scope expression is ${scope?.expression ?? 'missing'}, expected priority:P0`),
    ...record(priorities.length === 1 && priorities[0] === 'P0', `scope priorities must contain only P0 (found ${priorities.join(', ') || 'none'})`),
    ...record(missingP0.length === 0, `scope omitted P0 units: ${missingP0.join(', ')}`),
    ...record(foreign.length === 0, `scope selected non-P0 or unknown units: ${foreign.join(', ')}`),
  ]
}
function dispatchedPriorityViolations(detail, manifest) {
  const priorityById = new Map(asArray(manifest?.execution_units).map((unit) => [unit.unit_id, unit.priority]))
  const execution = asArray(detail?.phases).find((phase) => phase.stage === 'execution')
  return asArray(execution?.llm_calls).flatMap((call) => {
    const match = String(call.output_path ?? '').match(/\/scenarios\/(.+?)\/result\.json$/)
    if (!match) return ['execution: dispatched call output path does not identify a scenario unit']
    const priority = priorityById.get(match[1])
    return priority === 'P0' ? [] : [`${priority ?? 'unknown'} unit ${match[1]} was dispatched in the P0 pilot`]
  })
}
const eventUnitId = (event) => event.scenario_id ?? event.unit_id ?? event.id

function executionEventViolations(events, scope, manifest) {
  const priorityById = new Map(asArray(manifest?.execution_units).map((unit) => [unit.unit_id, unit.priority]))
  const selected = new Set(asArray(scope?.selected_ids))
  return asArray(events)
    .filter((event) => event?.stage === 'execution' && (
      event.kind === 'scenario_start'
      || (event.kind === 'spawn' && event.subagent === 'qa-scenario-executor')
    ))
    .flatMap((event) => {
      const id = eventUnitId(event)
      const priority = priorityById.get(id)
      return priority === 'P0' && selected.has(id)
        ? []
        : [`${priority ?? 'unknown'} unit ${id ?? 'missing'} has execution lifecycle event ${event.kind} in the P0 pilot`]
    })
}

function journalViolations(unitJournal, scope, manifest) {
  const priorityById = new Map(asArray(manifest?.execution_units).map((unit) => [unit.unit_id, unit.priority]))
  const selected = new Set(asArray(scope?.selected_ids))
  return asArray(unitJournal?.events).flatMap((event) => {
    const priority = priorityById.get(event?.unit_id)
    return priority === 'P0' && selected.has(event?.unit_id)
      ? []
      : [`${priority ?? 'unknown'} unit ${event?.unit_id ?? 'missing'} has an execution journal outcome in the P0 pilot`]
  })
}

export function verifyPilotTrace({ detail, scope, manifest, events, unitJournal, runUsage } = {}) {
  const run = detail?.run ?? {}
  const health = detail?.trace_health ?? {}
  const completeness = detail?.completeness ?? {}
  return [
    ...record(run.status === 'finalized', `run is not finalized (status=${run.status ?? 'missing'})`),
    ...record(run.operator_request?.measurable === true && nonEmpty(run.operator_request?.text), 'operator request is not measurable'),
    ...record(nonEmpty(run.version), 'run provenance has no VERSION'),
    ...record(nonEmpty(run.git_sha), 'run provenance has no git sha'),
    ...record(Number(health.unparsable_lines ?? 0) === 0, `trace has ${health.unparsable_lines} unparsable lines`),
    ...record(asArray(health.write_failures).length === 0, 'trace write failures are present'),
    ...record(completeness.verdict === 'pass', `completeness gate is ${completeness.verdict ?? 'not evaluated'}`),
    ...record(asArray(completeness.violations).length === 0, 'completeness gate has violations'),
    ...scopeViolations(scope, manifest),
    ...reservedPhaseViolations(detail?.phases),
    ...dispatchedPriorityViolations(detail, manifest),
    ...executionEventViolations(events, scope, manifest),
    ...journalViolations(unitJournal, scope, manifest),
    ...usageTelemetryViolations(detail, runUsage),
    ...asArray(detail?.phases).flatMap(phaseViolations),
  ]
}

function parseArgs(argv) {
  const pairs = argv.reduce((state, value, index) => (
    value.startsWith('--') ? { ...state, [value.slice(2)]: argv[index + 1] } : state
  ), {})
  if (!pairs.feature || !pairs.scenario || !pairs['dashboard-url']) {
    throw new Error('Usage: verifyPilotTrace.mjs --feature <KEY> --scenario priority:P0 --dashboard-url <url> [--run-id <id>]')
  }
  return { feature: pairs.feature, scenario: pairs.scenario, dashboardUrl: pairs['dashboard-url'], runId: pairs['run-id'] ?? null }
}

async function fetchJson(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}: ${url}`)
  return await response.json()
}

async function artifactJson(base, feature, runId, path) {
  const url = new URL('/api/artifact', base)
  url.search = new URLSearchParams({ skill: 'qa-browser-test', feature, run: runId, path }).toString()
  return await fetchJson(url)
}

async function artifactText(base, feature, runId, path) {
  const url = new URL('/api/artifact', base)
  url.search = new URLSearchParams({ skill: 'qa-browser-test', feature, run: runId, path }).toString()
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}: ${url}`)
  return await response.text()
}

const parseJsonLines = (text) => String(text).split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line))

async function resolveRunId(base, feature, requested) {
  if (requested) return requested
  const body = await fetchJson(new URL(`/api/feature/qa-browser-test/${encodeURIComponent(feature)}`, base))
  const latest = body.timeline?.runs?.[0]?.run_id
  if (!latest) throw new Error(`No qa-browser-test run found for ${feature}`)
  return latest
}

async function main(argv) {
  const opts = parseArgs(argv)
  if (opts.scenario !== 'priority:P0') throw new Error('Pilot verifier currently requires --scenario priority:P0')
  const base = new URL(opts.dashboardUrl)
  const runId = await resolveRunId(base, opts.feature, opts.runId)
  const body = await fetchJson(new URL(`/api/run/qa-browser-test/${encodeURIComponent(opts.feature)}/${encodeURIComponent(runId)}`, base))
  const [scope, manifest, eventsText, unitJournal, runUsage] = await Promise.all([
    artifactJson(base, opts.feature, runId, 'execution_scope.json'),
    artifactJson(base, opts.feature, runId, 'coverage_execution_manifest.json'),
    artifactText(base, opts.feature, runId, 'events.jsonl'),
    artifactJson(base, opts.feature, runId, 'coverage_v3_unit_journal.json'),
    artifactJson(base, opts.feature, runId, 'run_usage.json'),
  ])
  const violations = verifyPilotTrace({
    detail: body.detail, scope, manifest, events: parseJsonLines(eventsText), unitJournal, runUsage,
  })
  process.stdout.write(`${JSON.stringify({ feature: opts.feature, run_id: runId, scenario: opts.scenario, verdict: violations.length === 0 ? 'pass' : 'fail', violations }, null, 2)}\n`)
  if (violations.length > 0) process.exitCode = 1
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) try {
  await main(process.argv.slice(2))
} catch (error) {
  process.stderr.write(`${error.message}\n`)
  process.exitCode = 2
}
