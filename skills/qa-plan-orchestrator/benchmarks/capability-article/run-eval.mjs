#!/usr/bin/env node
// capability-article offline benchmark runner (plan 2026-07-16 v5, Item
// 6.2). Deterministic, no network: scores the REAL flagship article
// (knowledge/domain/capability-matrix-advanced-sort.md) via the REAL
// production capabilityArticle.mjs against an INDEPENDENTLY authored
// source-fact manifest (fixtures/source-facts.json, Design revision 8 --
// hand-reviewed against the 13 recorded legacy-source .txt excerpts, never
// derived from the article or the BCIN-8337 golden), plus five synthetic
// article/spine fixtures exercising the parser's and the provenance/fuse
// guards' edge cases. Writes reports/report.json + reports/report.md,
// prints a gate table, and exits non-zero on any failed gate.
//
// CRITICAL RUNNER INVARIANT (plan Item 6, "Shared runner invariant"): this
// suite must NEVER read or write the COMMITTED
// skills/qa-plan-orchestrator/references/parity-map/ shard dir. None of this
// suite's own logic touches FQPO_PARITY_MAP_DIR at all (resolveCapabilityMatrixPaths
// takes decision/parityMapEntry as in-memory objects, never a map dir), but
// the digest is still captured defensively in a try/finally, mirroring every
// other suite under this benchmarks/ tree.
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveParityMapDir } from '../../scripts/lib/capability/parityMapStore.mjs'
import { readCapabilityMatrixArticle } from '../../scripts/lib/capability/capabilityArticle.mjs'
import { resolveCapabilityMatrixPaths } from '../../scripts/lib/spine/spineResolverInputs.mjs'
import { validateCapabilityProvenance } from '../../scripts/lib/capability/capabilityProvenance.mjs'
import { isCapabilityMatrixEntry, formatPromoteSkipMessage } from '../../../strategy-knowledge/scripts/lib/capability-guard/capabilityMatrixGuard.mjs'
import { writeJsonAtomic, writeFileAtomic } from '../../../../lib/json-io.mjs'
import { digestShardDir, diffDigests } from './lib/digest.mjs'
import { diffBaseline } from './lib/baselinePin.mjs'
import { validateFactManifest, validateOneFact } from './lib/manifestIntegrity.mjs'
import { scoreFactRecall, scoreUnsupportedConfirmed, scoreMisplacedUnconfirmed } from './lib/factScoring.mjs'
import { measureArticleSelectionGates } from './lib/selectionGate.mjs'
import { measureArticleFixtureVerdicts } from './lib/fixtureArticleChecks.mjs'
import { measureFuseGuardRoles } from './lib/fuseGuardGate.mjs'
import { measureProvenanceSpoofGate } from './lib/provenanceSpoofGate.mjs'
import { renderReportMarkdown } from './lib/reportFormat.mjs'

const BENCHMARK_DIR = dirname(fileURLToPath(import.meta.url))
const FIXTURES_DIR = join(BENCHMARK_DIR, 'fixtures')
const SOURCES_DIR = join(FIXTURES_DIR, 'sources')
const ARTICLES_DIR = join(FIXTURES_DIR, 'articles')
const REPORTS_DIR = join(BENCHMARK_DIR, 'reports')
const REPO_ROOT = join(BENCHMARK_DIR, '..', '..', '..', '..')
const REAL_ARTICLE_PATH = join(REPO_ROOT, 'knowledge', 'domain', 'capability-matrix-advanced-sort.md')
const COMMITTED_PARITY_MAP_DIR = resolveParityMapDir({})
const BASELINE_PATH = join(BENCHMARK_DIR, 'baseline.json')

function printGateTable(gateResults) {
  const rows = Object.entries(gateResults).map(([name, gate]) => ({
    name, status: gate.ok ? 'PASS' : 'FAIL',
    value: typeof gate.value === 'number' ? gate.value.toFixed(4) : String(gate.value),
    threshold: String(gate.threshold), unit: gate.unit,
  }))
  const widths = {
    name: Math.max(...rows.map((r) => r.name.length), 'gate'.length),
    status: 4,
    value: Math.max(...rows.map((r) => r.value.length), 'value'.length),
    threshold: Math.max(...rows.map((r) => r.threshold.length), 'threshold'.length),
  }
  const pad = (s, w) => String(s).padEnd(w)
  console.log('')
  console.log(`${pad('gate', widths.name)}  ${pad('status', widths.status)}  ${pad('value', widths.value)}  ${pad('threshold', widths.threshold)}  unit`)
  for (const r of rows) console.log(`${pad(r.name, widths.name)}  ${pad(r.status, widths.status)}  ${pad(r.value, widths.value)}  ${pad(r.threshold, widths.threshold)}  ${r.unit}`)
  console.log('')
}

// Self-test (revision 8 / Item 6.2): proves the manifest integrity checker
// is not a rubber stamp by feeding fixtures/source-facts-negative-controls.json
// through the SAME validateOneFact used on the real manifest, and asserting
// every planted violation is actually caught.
async function runIntegrityCheckerSelfTest() {
  const doc = JSON.parse(await readFile(join(FIXTURES_DIR, 'source-facts-negative-controls.json'), 'utf8'))
  const misses = []
  for (const nc of doc.negative_controls) {
    const sourceText = nc.fact.expected_status === 'confirmed' && nc.fact.source_snapshot
      ? await readFile(join(SOURCES_DIR, nc.fact.source_snapshot), 'utf8').catch(() => null)
      : null
    const errors = validateOneFact(nc.fact, sourceText)
    if (!errors.some((e) => e.code === nc.expected_violation)) misses.push(`${nc.fact_id} (expected ${nc.expected_violation}, got [${errors.map((e) => e.code).join(', ')}])`)
  }
  return { ok: misses.length === 0, caught: doc.negative_controls.length - misses.length, total: doc.negative_controls.length, misses }
}

function gateRow(ok, value, threshold, unit, detail) {
  return { ok, value, threshold, unit, detail }
}

// Task 7: prints the baseline-pin section, mirroring printDigestCheck's
// style. This is a SEPARATE signal from the gate table above -- the gate
// table already shows unsupported_confirmed/misplaced_unconfirmed as FAIL
// every run (known, accepted authorship debt); this section is the one that
// says whether that FAIL is the SAME FAIL as last time, or a worse one, or
// whether a currently-passing gate silently joined it.
function printBaselinePin(baselinePin) {
  console.log(`baseline pin (${BASELINE_PATH}):`)
  console.log(`  ${baselinePin.ok ? 'PASS' : 'FAIL'} — ${baselinePin.regressions.length} regression(s), ${baselinePin.improvements.length} improvement(s)`)
  for (const r of baselinePin.regressions) {
    console.log(`    - REGRESSION ${r.gate} (${r.kind}): baseline=${JSON.stringify(r.baselineValue)} current=${JSON.stringify(r.currentValue)}${r.detail ? ` — ${r.detail}` : ''}`)
  }
  for (const i of baselinePin.improvements) {
    console.log(`    - improvement ${i.gate}: baseline=${JSON.stringify(i.baselineValue)} current=${JSON.stringify(i.currentValue)}`)
  }
  console.log('')
}

async function runSuite() {
  // 1. Manifest integrity pre-check -- BEFORE any scoring, fail loudly.
  const manifestDoc = JSON.parse(await readFile(join(FIXTURES_DIR, 'source-facts.json'), 'utf8'))
  const manifestIntegrity = await validateFactManifest(manifestDoc.facts, SOURCES_DIR)

  // 2. Self-test: the checker must catch every planted negative control.
  const selfTest = await runIntegrityCheckerSelfTest()

  if (!manifestIntegrity.ok || !selfTest.ok) {
    return { invalid: true, manifestIntegrity, selfTest }
  }

  // 3. Score the real article against the independent fact manifest.
  const article = await readCapabilityMatrixArticle(REAL_ARTICLE_PATH)
  const factRecall = scoreFactRecall(manifestDoc.facts, article.stanzas)
  const unsupportedConfirmed = scoreUnsupportedConfirmed(manifestDoc.facts, article.stanzas)
  const misplacedUnconfirmed = scoreMisplacedUnconfirmed(manifestDoc.facts, article.stanzas)

  // 4. Article-selection precision/recall (resolveCapabilityMatrixPaths).
  const selectionCasesDoc = JSON.parse(await readFile(join(FIXTURES_DIR, 'selection-cases.json'), 'utf8'))
  const selection = await measureArticleSelectionGates(selectionCasesDoc.cases, resolveCapabilityMatrixPaths)

  // 5. Article fixture verdicts (valid / overlap-violating / missing-source / fused).
  const fixtureVerdicts = await measureArticleFixtureVerdicts(ARTICLES_DIR, readCapabilityMatrixArticle)

  // 6. Fuse/promote/compile guard roles (target/source/archive) -- real guard.
  const fuseGuard = measureFuseGuardRoles(isCapabilityMatrixEntry, formatPromoteSkipMessage)

  // 7. Spoofed-token spine -- real resolveCapabilityMatrixPaths + validateCapabilityProvenance.
  const spineDoc = JSON.parse(await readFile(join(FIXTURES_DIR, 'spines', 'spoofed-token-spine.json'), 'utf8'))
  const provenanceSpoof = await measureProvenanceSpoofGate({
    validArticlePath: join(ARTICLES_DIR, 'valid.md'),
    spoofedSpineFixture: spineDoc,
    resolveCapabilityMatrixPaths,
    readCapabilityMatrixArticle,
    validateCapabilityProvenance,
  })

  const gateResults = {
    fact_recall: factRecall,
    unsupported_confirmed: unsupportedConfirmed,
    misplaced_unconfirmed: misplacedUnconfirmed,
    article_selection_precision: selection.precisionGate,
    article_selection_recall: selection.recallGate,
    article_fixture_verdicts: fixtureVerdicts.gate,
    fuse_guard_roles: fuseGuard.gate,
    provenance_spoof_rejected: provenanceSpoof.gate,
  }

  const passed = Object.values(gateResults).every((g) => g.ok)
  const factCounts = {
    total: manifestDoc.facts.length,
    confirmed: manifestDoc.facts.filter((f) => f.expected_status === 'confirmed').length,
    unconfirmed: manifestDoc.facts.filter((f) => f.expected_status === 'unconfirmed').length,
    dimensions: new Set(manifestDoc.facts.map((f) => f.dimension)).size,
  }

  return { invalid: false, manifestIntegrity, selfTest, article, gateResults, passed, factCounts, selectionPerCase: selection.perCase, fixturePerCase: fixtureVerdicts.perFixture }
}

async function withDigestInvariant(fn) {
  if (COMMITTED_PARITY_MAP_DIR === process.env.FQPO_PARITY_MAP_DIR) {
    throw new Error('REFUSING TO START: resolved parity-map dir equals the committed one -- set FQPO_PARITY_MAP_DIR to a temp dir or unset it.')
  }
  const before = await digestShardDir(COMMITTED_PARITY_MAP_DIR)
  let result
  let digestCheck
  try {
    result = await fn()
  } finally {
    const after = await digestShardDir(COMMITTED_PARITY_MAP_DIR)
    const changes = diffDigests(before, after)
    digestCheck = changes.length === 0
      ? { ok: true, value: 0, threshold: 0, unit: 'changed shards', detail: `${before.length} shard(s), byte-identical before/after` }
      : { ok: false, value: changes.length, threshold: 0, unit: 'changed shards', detail: `CHANGED: ${JSON.stringify(changes)}` }
    console.log(`committed parity-map shard dir (${COMMITTED_PARITY_MAP_DIR}):`)
    console.log(`  ${digestCheck.ok ? 'PASS' : 'FAIL'} — ${digestCheck.detail}`)
    console.log('')
  }
  return { result, digestCheck }
}

async function main() {
  const { result, digestCheck } = await withDigestInvariant(runSuite)

  if (result.invalid) {
    console.error('BENCHMARK INVALID -- pre-scoring checks failed:')
    if (!result.manifestIntegrity.ok) {
      console.error(`  manifest integrity: ${result.manifestIntegrity.errors.length} violation(s)`)
      for (const e of result.manifestIntegrity.errors) console.error('    - ' + JSON.stringify(e))
    }
    if (!result.selfTest.ok) {
      console.error(`  integrity-checker self-test: ${result.selfTest.misses.length} planted violation(s) NOT caught`)
      for (const m of result.selfTest.misses) console.error('    - ' + m)
    }
    process.exitCode = 1
    return
  }

  printGateTable(result.gateResults)
  console.log(`integrity-checker self-test: ${result.selfTest.caught}/${result.selfTest.total} planted violations caught`)
  console.log(`fact manifest: ${result.factCounts.total} facts (${result.factCounts.confirmed} confirmed, ${result.factCounts.unconfirmed} unconfirmed), ${result.factCounts.dimensions} dimensions`)
  console.log('')

  // Task 7: pin the gate table against the committed baseline.json BEFORE
  // computing overallPassed -- this is a THIRD independent gate alongside
  // "every gate passes" and "the committed shard dir is untouched", never a
  // replacement for either. RED (unsupported_confirmed/misplaced_unconfirmed
  // failing) does not by itself fail baselinePin -- only a WORSENING does.
  const baselineDoc = JSON.parse(await readFile(BASELINE_PATH, 'utf8'))
  const baselinePin = diffBaseline({
    currentGates: result.gateResults, currentFactCounts: result.factCounts, baseline: baselineDoc,
  })
  printBaselinePin(baselinePin)

  const overallPassed = result.passed && digestCheck.ok && baselinePin.ok
  await mkdir(REPORTS_DIR, { recursive: true })
  await writeJsonAtomic(join(REPORTS_DIR, 'report.json'), {
    generated_at: new Date().toISOString(),
    passed: overallPassed,
    gateResults: result.gateResults,
    manifestIntegrity: result.manifestIntegrity,
    selfTest: result.selfTest,
    factCounts: result.factCounts,
    article: { readStatus: result.article.readStatus, reviewStatus: result.article.reviewStatus, stanzaCount: result.article.stanzas.length },
    digestCheck,
    baselinePin,
    selectionPerCase: result.selectionPerCase,
    fixturePerCase: result.fixturePerCase,
  })
  await writeFileAtomic(join(REPORTS_DIR, 'report.md'), renderReportMarkdown({
    passed: overallPassed, gateResults: result.gateResults, manifestIntegrity: result.manifestIntegrity,
    selfTest: result.selfTest, factCounts: result.factCounts, article: result.article, digestCheck, baselinePin,
  }))

  console.log(overallPassed ? 'ALL GATES PASSED' : 'GATE FAILURE -- see table above')
  console.log(`reports written to ${REPORTS_DIR}`)
  process.exitCode = overallPassed ? 0 : 1
}

await main()
