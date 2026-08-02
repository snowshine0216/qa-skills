#!/usr/bin/env node
import { fileURLToPath } from 'node:url'

const asArray = (value) => (Array.isArray(value) ? value : [])
const nonEmpty = (value) => typeof value === 'string' && value.trim() !== ''
const record = (condition, message) => (condition ? [] : [message])
const attempts = (body) => asArray(body?.detail?.phases).flatMap((phase) => asArray(phase?.attempts))
const artifacts = (body) => attempts(body).flatMap((attempt) => asArray(attempt?.artifacts))
const calls = (body) => attempts(body).flatMap((attempt) => asArray(attempt?.llm_calls))
const annotations = (body) => Object.values(body?.annotations?.by_target ?? {}).flatMap(asArray)
const V2_ONLY = ['objects_to_create.json', 'test_progress.md', 'test_progress/manifest.json']

function contractViolations(label, body) {
  const contract = body?.detail?.execution_contract
  return [
    ...record(contract?.version === 3, `${label}: execution contract is not explicitly v3`),
    ...record(contract?.status === 'valid', `${label}: execution contract status is not valid`),
    ...record(asArray(contract?.contradictions).length === 0, `${label}: execution contract has contradictions`),
  ]
}

function historicalViolations(body) {
  const rows = annotations(body)
  const outputPaths = artifacts(body).filter((row) => row.direction === 'out' && row.present).map((row) => row.path)
  const has = (suffix) => outputPaths.some((path) => String(path).endsWith(suffix))
  const inactiveMissing = artifacts(body).filter((row) => !row.present && V2_ONLY.some((suffix) => String(row.path).endsWith(suffix)))
  return [
    ...record(body?.annotations?.totals?.total === 6 && rows.length === 6, 'historical: expected six current annotations'),
    ...record(rows.every((row) => nonEmpty(row.storage_path) && Number.isInteger(row.storage_line) && row.storage_line > 0), 'historical: annotation physical path/line is incomplete'),
    ...record(inactiveMissing.length === 0, 'historical: inactive v2 artifact appears missing'),
    ...record(has('/objects_to_create/manifest.json'), 'historical: canonical object manifest is not stage-attributed'),
    ...record(has('/objects_to_create/metadata.json'), 'historical: canonical object metadata is not stage-attributed'),
    ...record(outputPaths.some((path) => String(path).includes('/objects_to_create/shards/')), 'historical: canonical object shards are not stage-attributed'),
    ...record(calls(body).every((call) => (nonEmpty(call.model) || nonEmpty(call.model_reason)) && nonEmpty(call.prompt_path) && nonEmpty(call.manifest_path) && nonEmpty(call.output_path)), 'historical: agent model/prompt/manifest/output evidence is incomplete'),
    ...record(attempts(body).every((attempt) => nonEmpty(attempt.opened_at) && nonEmpty(attempt.ended_at)), 'historical: stage attempt timing is incomplete'),
  ]
}

function freshViolations(body, expectedOrigin) {
  const runtime = body?.detail?.runtime_evidence ?? {}
  const connectivity = runtime.browser_connectivity ?? {}
  const inventory = runtime.inventory_reuse ?? {}
  const lanes = runtime.lane_accounts ?? {}
  const users = asArray(lanes.assignments).map((row) => String(row.username ?? '').trim().toLowerCase()).filter(Boolean)
  const proxyTruth = connectivity.mode === 'direct'
    ? !connectivity.used_proxy
    : connectivity.mode === 'proxy' && nonEmpty(connectivity.configured_proxy) && nonEmpty(connectivity.used_proxy)
  return [
    ...record(body?.detail?.run?.status === 'finalized', 'fresh: run is not finalized'),
    ...record(proxyTruth, 'fresh: direct/proxy decision is not truthful or complete'),
    ...record(!expectedOrigin || connectivity.reached_origin === expectedOrigin, 'fresh: browser preflight did not reach the expected origin'),
    ...record(inventory.status === 'valid' && nonEmpty(inventory.store_path) && /^[a-f0-9]{64}$/.test(inventory.metadata_sha256 ?? ''), 'fresh: inventory store path/digest is incomplete'),
    ...record(lanes.mode === 'parallel' && lanes.effective_lane_count >= 2, 'fresh: execution is not effectively parallel'),
    ...record(users.length >= 2 && new Set(users).size === users.length, 'fresh: parallel lanes do not use distinct inventory accounts'),
  ]
}

export function verifyErrorAnalysisEvidence({ historical, fresh, expectedOrigin = null } = {}) {
  return [
    ...contractViolations('historical', historical),
    ...contractViolations('fresh', fresh),
    ...historicalViolations(historical),
    ...freshViolations(fresh, expectedOrigin),
  ]
}

const parseArgs = (argv) => argv.reduce((opts, value, index) => (
  value.startsWith('--') ? { ...opts, [value.slice(2)]: argv[index + 1]?.startsWith('--') ? true : argv[index + 1] } : opts
), {})

async function fetchJson(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}: ${url}`)
  return response.json()
}

async function main(argv) {
  const opts = parseArgs(argv)
  if (!opts.feature || !opts['latest-finalized']) throw new Error('Usage: verifyErrorAnalysisRun.mjs --feature <KEY> --latest-finalized [--dashboard-url <url>] [--historical-run <id>] [--expected-origin <origin>]')
  const base = new URL(opts['dashboard-url'] || process.env.QA_DASHBOARD_URL || 'http://127.0.0.1:4317')
  const historicalRun = opts['historical-run'] || '20260801T081000Z-f3033c81'
  const timeline = await fetchJson(new URL(`/api/feature/qa-browser-test/${encodeURIComponent(opts.feature)}`, base))
  const freshRun = asArray(timeline?.timeline?.runs).find((run) => run.status === 'finalized' && run.run_id !== historicalRun)?.run_id
  if (!freshRun) throw new Error(`No fresh finalized qa-browser-test run found for ${opts.feature}`)
  const runUrl = (id) => new URL(`/api/run/qa-browser-test/${encodeURIComponent(opts.feature)}/${encodeURIComponent(id)}`, base)
  const [historical, fresh] = await Promise.all([fetchJson(runUrl(historicalRun)), fetchJson(runUrl(freshRun))])
  const violations = verifyErrorAnalysisEvidence({ historical, fresh, expectedOrigin: opts['expected-origin'] || null })
  process.stdout.write(`${JSON.stringify({ feature: opts.feature, historical_run: historicalRun, fresh_run: freshRun, verdict: violations.length ? 'fail' : 'pass', violations }, null, 2)}\n`)
  if (violations.length) process.exitCode = 1
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { await main(process.argv.slice(2)) } catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 2 }
}
