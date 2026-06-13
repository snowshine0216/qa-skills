#!/usr/bin/env node
// T1 trace-replay CLI — runs the deterministic BCED-4819 detection-logic corpus and
// exits 0 (all positives fire + controls clean) or 1. Formalizes the manual probe at
// docs/2026-06-10-qa-browser-defect-detection/verification/bced4819-t1-replay.mjs.
//
// Run: node skills/qa-browser-test/benchmarks/t1.mjs
//
// This gates C1/C2/C3 detection LOGIC in CI (the same assertion the vitest
// test/t1Replay.test.mjs makes). It does NOT prove a live run produces the captures —
// that is T2, blocked on a pinned defective MSTR build (see
// docs/2026-06-11-qa-browser-phase2-oracle/SKIPPED.md).

import { runT1Corpus } from './t1Replay.mjs'
import { t1Corpus } from './fixtures/t1-corpus.mjs'

function main() {
  const report = runT1Corpus(t1Corpus)
  console.log('\n=== BCED-4819 T1 trace-replay (C1/C2/C3 detection logic) ===\n')
  for (const r of report.results) {
    const tag = r.ok ? 'PASS' : 'FAIL'
    const fired = r.fired ? 'fired' : 'clean'
    console.log(`${tag}  ${r.key.padEnd(24)} [${r.kind}] ${fired}${r.ok ? '' : `  — ${r.reason}`}`)
  }
  console.log(`\n${report.passed}/${report.total} cases pass`)
  console.log(`\n=== VERDICT: ${report.pass ? 'GO — detection logic catches all High defects; controls clean' : 'FAIL'} ===\n`)
  return report.pass ? 0 : 1
}

process.exit(main())
