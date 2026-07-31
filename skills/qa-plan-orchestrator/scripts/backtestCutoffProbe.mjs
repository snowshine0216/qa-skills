#!/usr/bin/env node
// Resolve a feature's Jira tree against a replay date and print the verdict —
// the acceptance evidence for the backtest look-ahead fix, run against the LIVE
// tree rather than a fixture.
//
// A fixture cannot prove this. The leak was discovered because BCIN-8194's real
// tree grew two Defects and a docs Story AFTER the phase-1 capture that
// reported none, so the live tree is the only thing that can demonstrate the
// exclusion working on the case that produced the bug.
//
//   node skills/qa-plan-orchestrator/scripts/backtestCutoffProbe.mjs BCIN-8194 --as-of 2026-07-19
//   node .../backtestCutoffProbe.mjs BCIN-8194 --exclude-defects
//   node .../backtestCutoffProbe.mjs BCIN-8194 --as-of 2026-07-19 --expect-excluded BCIN-9138,BCIN-9165,DOC-832
//
// Exit 0 when the classification succeeded (and, with --expect-excluded, when
// the excluded set matches exactly). Exit 1 on a failed or mismatched run — so
// this is usable as a gate, not only as a report.
import { getJiraConfig } from '../../../lib/env.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { resolveBacktestExclusions } from './lib/evidence/backtestCutoffIO.mjs'
import { renderExclusionTable } from './lib/evidence/backtestCutoff.mjs'

const USAGE = `Usage: node backtestCutoffProbe.mjs <ISSUE_KEY> [--as-of <ISO date>] [--exclude-defects] [--expect-excluded <k1,k2>]`

// Pure: argv -> options. Split from the effectful main so the parse is testable
// without a network call.
export function parseProbeArgs(argv) {
  const [featureId, ...rest] = argv
  const options = { featureId, asOf: null, excludeDefects: false, expectExcluded: null }
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--as-of') { options.asOf = rest[i + 1] ?? ''; i += 1; continue }
    if (rest[i] === '--exclude-defects') { options.excludeDefects = true; continue }
    if (rest[i] === '--expect-excluded') {
      options.expectExcluded = String(rest[i + 1] ?? '').split(',').map((k) => k.trim().toUpperCase()).filter(Boolean)
      i += 1
      continue
    }
    throw new Error(`unknown argument "${rest[i]}"\n${USAGE}`)
  }
  if (!options.featureId) throw new Error(USAGE)
  if (!options.asOf && !options.excludeDefects) throw new Error(`nothing to check: pass --as-of and/or --exclude-defects\n${USAGE}`)
  return options
}

/** Pure: the exit-code verdict, given a result and an optional expectation. */
export function probeVerdict(result, expectExcluded) {
  if (result.status === 'failed') {
    return { code: 1, line: `FAIL — tree could not be resolved: ${result.failures.map((f) => f.reason).join('; ')}` }
  }
  if (!expectExcluded) {
    return { code: 0, line: `OK — status ${result.status}, ${result.excludedKeys.length} key(s) excluded` }
  }
  const got = [...result.excludedKeys].sort()
  const want = [...expectExcluded].sort()
  if (got.join(',') !== want.join(',')) {
    return { code: 1, line: `FAIL — expected excluded [${want.join(', ')}] but got [${got.join(', ')}]` }
  }
  const leaked = expectExcluded.filter((key) => result.includedKeys.includes(key))
  if (leaked.length > 0) return { code: 1, line: `FAIL — excluded keys still in the key set: ${leaked.join(', ')}` }
  return { code: 0, line: `PASS — excluded exactly [${want.join(', ')}]; ${result.includedKeys.length} key(s) retained` }
}

async function main(argv) {
  const options = parseProbeArgs(argv)
  const result = await resolveBacktestExclusions({
    featureId: options.featureId,
    task: { backtest: { as_of: options.asOf, exclude_defects: options.excludeDefects } },
    config: getJiraConfig(),
  })
  console.log(`# Backtest cutoff probe: ${options.featureId}`)
  console.log(`as-of: ${options.asOf ?? '(none)'}   exclude-defects: ${options.excludeDefects ? 'yes' : 'no'}   status: ${result.status}\n`)
  console.log(renderExclusionTable(result))
  console.log(`\nincluded: ${result.includedKeys.join(', ') || '(none)'}`)
  console.log(`excluded: ${result.excludedKeys.join(', ') || '(none)'}`)
  if (result.unresolved.length > 0) console.log(`UNRESOLVED (retained, not verified): ${result.unresolved.join(', ')}`)
  const verdict = probeVerdict(result, options.expectExcluded)
  console.log(`\n${verdict.line}`)
  return verdict.code
}

if (isMainModule(import.meta.url)) {
  main(process.argv.slice(2))
    .then((code) => { process.exitCode = code })
    .catch((error) => { console.error(`${error.message}`); process.exitCode = 2 })
}
