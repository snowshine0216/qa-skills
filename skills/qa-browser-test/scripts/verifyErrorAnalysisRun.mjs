#!/usr/bin/env node
import { fileURLToPath } from 'node:url'
import { verifyErrorAnalysisEvidence } from './lib/verification/errorAnalysisEvidence.mjs'
import { collectErrorAnalysisEvidence } from './lib/verification/errorAnalysisEvidenceIo.mjs'

export { verifyErrorAnalysisEvidence } from './lib/verification/errorAnalysisEvidence.mjs'

const asArray = (value) => (Array.isArray(value) ? value : [])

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
  if (!opts.feature || !opts['latest-finalized'] || !opts['annotation-path'] || !opts['historical-baseline']) {
    throw new Error('Usage: verifyErrorAnalysisRun.mjs --feature <KEY> --latest-finalized --annotation-path <jsonl> --historical-baseline <json> [--dashboard-url <url>] [--historical-run <id>] [--expected-origin <origin>]')
  }
  const base = new URL(opts['dashboard-url'] || process.env.QA_DASHBOARD_URL || 'http://127.0.0.1:4317')
  const historicalRun = opts['historical-run'] || '20260801T081000Z-f3033c81'
  const timeline = await fetchJson(new URL(`/api/feature/qa-browser-test/${encodeURIComponent(opts.feature)}`, base))
  const freshRun = asArray(timeline?.timeline?.runs).find((run) => run.status === 'finalized' && run.run_id !== historicalRun)?.run_id
  if (!freshRun) throw new Error(`No fresh finalized qa-browser-test run found for ${opts.feature}`)
  const runUrl = (id) => new URL(`/api/run/qa-browser-test/${encodeURIComponent(opts.feature)}/${encodeURIComponent(id)}`, base)
  const [historical, fresh] = await Promise.all([fetchJson(runUrl(historicalRun)), fetchJson(runUrl(freshRun))])
  const evidence = await collectErrorAnalysisEvidence({
    base, feature: opts.feature, historicalRun, freshRun, historical, fresh,
    annotationPath: opts['annotation-path'], historicalBaseline: opts['historical-baseline'],
  })
  const violations = verifyErrorAnalysisEvidence({ historical, fresh, evidence, expectedOrigin: opts['expected-origin'] || null })
  process.stdout.write(`${JSON.stringify({ feature: opts.feature, historical_run: historicalRun, fresh_run: freshRun, verdict: violations.length ? 'fail' : 'pass', violations }, null, 2)}\n`)
  if (violations.length) process.exitCode = 1
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { await main(process.argv.slice(2)) } catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 2 }
}
