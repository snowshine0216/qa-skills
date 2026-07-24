#!/usr/bin/env node
// Frozen four-role defect-recall benchmark runner — the RED-ON-PURPOSE corpus gate
// (capability-article precedent: deliberately exits non-zero against the current
// pre-improvement plan snapshots; it is NOT part of `npm test`). Deterministic, no
// network, no LLM calls: loads cases.json + fixtures/, runs the same evaluator the
// vitest corpus gate uses, prints the gate table plus per-trial known/predictive
// misses, proportionality violations, contamination findings, contradictions, and
// amplification, writes gitignored reports/, and sets a non-zero exit code on any
// failed gate.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { BENCHMARK_DIR, FIXTURE_ROOT, evaluateCorpus } from './lib/corpus.mjs'
import { buildGates, renderGateTable, renderReportMarkdown } from './lib/reportFormat.mjs'
import { digestShardDir, diffDigests } from './lib/digest.mjs'

const REPORTS_DIR = join(BENCHMARK_DIR, 'reports')
const COMMITTED_PARITY_MAP_DIR = join(BENCHMARK_DIR, '..', '..', 'references', 'parity-map')

function printSection(title, lines) {
  console.log(`${title}:`)
  for (const line of lines.length > 0 ? lines : ['  (none)']) console.log(line)
  console.log('')
}

function perTrialMissLines(result, featureKeys) {
  return featureKeys.flatMap((key) => {
    const feature = result[key.replace(/-/g, '_')]
    if (feature.refused) return [`  ${key}: holdout scoring REFUSED (${feature.refusalReasons.join(', ')})`]
    if (feature.perTrial.length === 0) return [`  ${key}: no trials present (${feature.trials.length}/3)`]
    return feature.perTrial.flatMap((trial) => Object.entries(trial.sets).map(([setName, set]) => {
      const misses = set.misses.map((m) => `${m.defect_key}(${m.priority},${m.classification === 'known_at_cutoff' ? 'known' : 'predictive'})`)
      return `  ${key} ${trial.id} [${setName}]: ${misses.length} missed -> ${misses.join(', ') || 'none'}`
    }))
  })
}

function valueEquivalenceLines(result, featureKeys) {
  return featureKeys.flatMap((key) => {
    const ve = result[key.replace(/-/g, '_')].valueEquivalence
    if (!ve) return []
    return [
      ...(ve.maxExecutedValuesPerAxis !== null ? [`  ${key}: max executed data-type values per axis = ${ve.maxExecutedValuesPerAxis}`] : []),
      ...(ve.unauthorableUnits ?? []).map((u) => `  ${key} ${u.trial}: unauthorable executed unit ${u.axis} = ${u.value} ("${u.scenario}")`),
      ...(ve.recomputedInitialAmplification !== null ? [`  ${key}: recomputed initial amplification = ${ve.recomputedInitialAmplification}`] : []),
      ...ve.directChecks.flatMap((check) => check.perTrial.map((t) =>
        `  ${key} ${t.trial} [${check.id}]: ${t.covered ? `covered by "${t.by}"` : `NOT covered -> missing ${t.missing.join(', ')}`}`)),
    ]
  })
}

function proportionalityLines(result, thresholds) {
  const control = result.BCIN_2681
  const spec = thresholds['BCIN-2681']
  return [
    ...(control.executableScenarios > spec.executable_scenarios_max || control.executableScenarios === 0
      ? [`  BCIN-2681 executable scenarios: ${control.executableScenarios} (gate <= ${spec.executable_scenarios_max}, 0 means no snapshot)`] : []),
    ...(control.unsupportedRiskKinds.length > 0
      ? [`  BCIN-2681 unsupported risk kinds: ${control.unsupportedRiskKinds.join(', ')}`] : []),
    ...(control.directDefectIds.includes(spec.required_direct_defect)
      ? [] : [`  BCIN-2681 required direct defect ${spec.required_direct_defect} is NOT directly covered`]),
  ]
}

async function main() {
  const digestBefore = await digestShardDir(COMMITTED_PARITY_MAP_DIR)
  try {
    const cases = JSON.parse(await readFile(join(BENCHMARK_DIR, 'cases.json'), 'utf8'))
    const featureKeys = cases.features.map((feature) => feature.feature_key)
    const result = await evaluateCorpus(FIXTURE_ROOT)
    const gates = buildGates(cases.thresholds, result, featureKeys)
    const passed = Object.values(gates).every((row) => row.ok)

    console.log('')
    console.log(renderGateTable(gates))
    console.log('')
    printSection('per-trial known/predictive misses', perTrialMissLines(result, featureKeys))
    printSection('value equivalence', valueEquivalenceLines(result, featureKeys))
    printSection('proportionality violations', proportionalityLines(result, cases.thresholds))
    printSection('contamination findings', result.corpus.contaminationFindings.map((f) => `  ${f.kind}: ${f.key} in ${f.path}`))
    printSection('replay provenance mismatches', result.corpus.replayProvenanceFailures.map((f) => `  ${f.feature_key} ${f.trial} ${f.field}: expected ${JSON.stringify(f.expected)}, actual ${JSON.stringify(f.actual)}`))
    printSection('contradictions', featureKeys.flatMap((key) => result[key.replace(/-/g, '_')].contradictions.map((c) => `  ${key}: ${c.id} (${c.defect_key})`)))
    printSection('amplification', featureKeys.map((key) => {
      const feature = result[key.replace(/-/g, '_')]
      return `  ${key}: initial=${feature.initialAmplification ?? 'n/a'} realized=${feature.realizedAmplification ?? 'n/a'}`
    }))
    printSection('holdout refusal', result.corpus.holdoutRefusalReasons.map((reason) => `  ${reason}`))

    await mkdir(REPORTS_DIR, { recursive: true })
    await writeFile(join(REPORTS_DIR, 'report.json'), `${JSON.stringify({
      generated_at: new Date().toISOString(), passed, gates, result,
    }, null, 2)}\n`, 'utf8')
    await writeFile(join(REPORTS_DIR, 'report.md'), renderReportMarkdown({ gates, result, featureKeys, passed }), 'utf8')

    console.log(passed ? 'ALL GATES PASSED' : 'GATE FAILURE -- inspect the named evidence above; sealed holdout results require independent adjudication')
    console.log(`reports written to ${REPORTS_DIR}`)
    process.exitCode = passed ? 0 : 1
  } finally {
    const digestAfter = await digestShardDir(COMMITTED_PARITY_MAP_DIR)
    const drift = diffDigests(digestBefore, digestAfter)
    if (drift.length > 0) {
      console.error('INVARIANT VIOLATION -- committed parity-map shards changed during the run:')
      for (const row of drift) console.error(`  ${row.path}: ${row.before} -> ${row.after}`)
      process.exitCode = 1
    }
  }
}

await main()
