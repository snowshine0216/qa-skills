// Corpus loader (the suite's only I/O edge besides run-eval.mjs) plus the pure
// evaluateFeatureCase. Deterministic: no network, no LLM calls — semantic-judge
// output and adjudication rows are recorded fixture inputs; absent or
// under-calibrated rows force a reported holdout-scoring refusal, never a guess.
import { readdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parsePlan } from './planParser.mjs'
import { normalizeText } from './conceptMatch.mjs'
import {
  scoreTrialSet, aggregateTrials, detectContradictions,
  detectInfeasibleHighRiskRoutes, detectUnsupportedRiskKinds,
} from './scoreFeature.mjs'
import { computeAmplification, computeFixtureBlockRates, aggregateBlockRates } from './runAccounting.mjs'
import { evaluateValueEquivalence } from './valueEquivalenceChecks.mjs'
import { scanSealedKeys, computeAgreement, holdoutRefusalReasons } from './contamination.mjs'
import { scanForSecrets } from '../sanitizeFixture.mjs'

export const BENCHMARK_DIR = dirname(dirname(fileURLToPath(import.meta.url)))
export const FIXTURE_ROOT = join(BENCHMARK_DIR, 'fixtures')
const REPO_ROOT = join(BENCHMARK_DIR, '..', '..', '..', '..')

const ZERO_METRICS = { directDefectIds: [], knownHighRiskRecall: 0, knownRecall: 0, predictiveHighShapeRecall: 0, predictiveRecall: 0 }

// Assertion sets are alternative PHRASINGS of the same frozen classification (the
// canonical/paraphrase pair guards the evaluator against wording brittleness): a
// defect earns credit when EITHER full set matches one scenario. The per-set scores
// are retained for reporting; the trial's official metrics come from union coverage.
function scoreTrial(parsed, defects, assertionSets) {
  const sets = Object.fromEntries(Object.entries(assertionSets).map(([name, assertionSet]) =>
    [name, scoreTrialSet({ scenarios: parsed.scenarios, defects, assertionSet })]))
  const rows = Object.values(sets)
  const covered = new Set(rows.flatMap((row) => row.directDefectIds))
  return { sets, ...unionCoverageMetrics(defects, covered) }
}

function recallOver(defects, covered) {
  return defects.length === 0 ? 1 : defects.filter((defect) => covered.has(defect.defect_key)).length / defects.length
}

function unionCoverageMetrics(defects, covered) {
  const known = defects.filter((defect) => defect.classification === 'known_at_cutoff')
  const predictive = defects.filter((defect) => defect.classification === 'predictive_after_cutoff')
  const highShapes = defects.some((defect) => defect.high_shape)
    ? defects.filter((defect) => defect.high_shape)
    : predictive.filter((defect) => defect.priority === 'High')
  return {
    directDefectIds: defects.filter((defect) => covered.has(defect.defect_key)).map((defect) => defect.defect_key),
    knownHighRiskRecall: recallOver(known.filter((defect) => defect.priority === 'High'), covered),
    knownRecall: recallOver(known, covered),
    predictiveHighShapeRecall: recallOver(highShapes, covered),
    predictiveRecall: recallOver(predictive, covered),
  }
}

// Pure: one feature case from already-loaded inputs.
export function evaluateFeatureCase({ featureDef, sealed = null, trials = [], corpusContext = {}, provenanceLeaks = [] }) {
  const classification = featureDef.role === 'blind_holdout' ? sealed : featureDef
  const defects = classification?.defects ?? []
  const assertionSets = classification?.assertion_sets ?? { canonical: {} }
  const refusalReasons = featureDef.role === 'blind_holdout' ? (corpusContext.refusalReasons ?? []) : []
  const refused = refusalReasons.length > 0
  const parsedTrials = trials.map((trial) => ({ ...trial, parsed: parsePlan(trial.markdown) }))
  const perTrial = refused ? [] : parsedTrials.map((trial) => ({
    id: trial.id, ...scoreTrial(trial.parsed, defects, assertionSets),
  }))
  const first = parsedTrials[0]?.parsed ?? null
  const infeasible = featureDef.execution_evidence?.infeasible_fixtures ?? []
  const routing = first ? computeFixtureBlockRates(first.scenarios, infeasible) : null
  const executable = first ? first.scenarios.filter((s) => s.executable) : []
  return {
    feature_key: featureDef.feature_key,
    role: featureDef.role,
    trials: parsedTrials.map(({ id, markdown }) => ({
      id, sha256: createHash('sha256').update(markdown, 'utf8').digest('hex'),
    })),
    ...(refused ? ZERO_METRICS : aggregateTrials(perTrial)),
    contradictions: parsedTrials
      .flatMap((trial) => detectContradictions(normalizeText(trial.markdown), featureDef.contradiction_probes))
      .filter((found, index, all) => all.findIndex((other) => other.id === found.id) === index),
    initialAmplification: computeAmplification(featureDef.execution_evidence?.run_accounting)?.initial ?? null,
    realizedAmplification: computeAmplification(featureDef.execution_evidence?.run_accounting)?.realized ?? null,
    infeasibleHighRiskRoutes: first ? detectInfeasibleHighRiskRoutes(first.scenarios, infeasible) : [],
    p0p1FixtureBlockRate: routing?.p0p1Rate ?? 0,
    totalFixtureBlockRate: routing?.totalRate ?? 0,
    fixtureRouting: {
      blockedCount: routing?.blocked.length ?? 0,
      executableCount: executable.length,
      p0p1BlockedCount: routing?.blocked.filter((row) => /^P[01]$/.test(row.priority)).length ?? 0,
      p0p1Count: executable.filter((s) => /^P[01]$/.test(s.priority)).length,
    },
    valueEquivalence: featureDef.value_equivalence
      ? evaluateValueEquivalence({
        trials: parsedTrials.map((trial) => ({ id: trial.id, scenarios: trial.parsed.scenarios })),
        config: featureDef.value_equivalence,
      })
      : null,
    emptyChecks: first ? Math.max(...parsedTrials.map((t) => t.parsed.emptyChecks)) : 0,
    executableScenarios: first ? Math.max(...parsedTrials.map((t) => t.parsed.executableScenarios)) : 0,
    unsupportedRiskKinds: parsedTrials.length === 0
      ? ['missing_plan_snapshot']
      : [...new Set(parsedTrials.flatMap((t) => detectUnsupportedRiskKinds(t.parsed.scenarios, featureDef.proportionality_probes)))],
    provenanceLeaks,
    semanticJudgeAgreement: corpusContext.semanticJudgeAgreement ?? 0,
    perTrial,
    refused,
    refusalReasons,
  }
}

async function listFilesRecursive(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  const nested = await Promise.all(entries.map((entry) => {
    const path = join(dir, entry.name)
    return entry.isDirectory() ? listFilesRecursive(path) : Promise.resolve([path])
  }))
  return nested.flat()
}

const readTextFiles = (paths) => Promise.all(paths.map(async (path) => ({ path, text: await readFile(path, 'utf8') })))

async function loadTrials(featureDir) {
  const trialsDir = join(featureDir, 'trials')
  const entries = await readdir(trialsDir, { withFileTypes: true }).catch(() => [])
  const trialDirs = entries.filter((e) => e.isDirectory() && e.name.startsWith('trial-')).map((e) => e.name).sort()
  return Promise.all(trialDirs.map(async (name) => ({
    id: name, markdown: await readFile(join(trialsDir, name, 'qa_plan_final.md'), 'utf8'),
  })))
}

function sealedTokensOf(sealed, featureKey) {
  const prTokens = (sealed?.pr_keys ?? []).flatMap((key) => [key, key.replace('#', '/pull/')])
  return [featureKey, ...(sealed?.defects ?? []).map((d) => d.defect_key), ...prTokens]
}

async function scanActiveKnowledge(activeKnowledge, sealedTokens) {
  const findings = []
  for (const entry of activeKnowledge?.entries ?? []) {
    const path = join(REPO_ROOT, entry.path)
    const text = await readFile(path, 'utf8').catch(() => null)
    if (text === null) {
      findings.push({ path: entry.path, key: 'missing_file', kind: 'knowledge_drift' })
      continue
    }
    if (createHash('sha256').update(text, 'utf8').digest('hex') !== entry.sha256) {
      findings.push({ path: entry.path, key: 'sha256_mismatch', kind: 'knowledge_drift' })
    }
    findings.push(...scanSealedKeys([{ path: entry.path, text }], sealedTokens, 'active_knowledge'))
  }
  return findings
}

// I/O edge: load the frozen corpus and evaluate every case deterministically.
export async function evaluateCorpus(fixtureRoot = FIXTURE_ROOT) {
  const benchmarkDir = dirname(fixtureRoot)
  const cases = JSON.parse(await readFile(join(benchmarkDir, 'cases.json'), 'utf8'))
  const calibrationRows = cases.semantic_judge.calibration_file
    ? JSON.parse(await readFile(join(benchmarkDir, cases.semantic_judge.calibration_file), 'utf8'))
    : null
  const semanticJudgeAgreement = computeAgreement(calibrationRows)

  const loaded = await Promise.all(cases.features.map(async (featureDef) => {
    const featureDir = join(fixtureRoot, featureDef.feature_key)
    const sealed = featureDef.sealed_classification
      ? JSON.parse(await readFile(join(benchmarkDir, featureDef.sealed_classification), 'utf8'))
      : null
    const files = await readTextFiles(await listFilesRecursive(featureDir))
    const inputs = files
      .filter(({ path }) => relative(featureDir, path).startsWith('inputs'))
      .map(({ path, text }) => ({ path: relative(benchmarkDir, path), text }))
    const provenanceLeaks = files.flatMap(({ path, text }) =>
      scanForSecrets(text).map((finding) => ({ path: relative(benchmarkDir, path), ...finding })))
    return { featureDef, sealed, trials: await loadTrials(featureDir), inputs, provenanceLeaks }
  }))

  const holdouts = loaded.filter(({ featureDef }) => featureDef.role === 'blind_holdout')
  const sealedTokens = holdouts.flatMap(({ featureDef, sealed }) => sealedTokensOf(sealed, featureDef.feature_key))
  const allInputs = loaded.flatMap(({ inputs }) => inputs)
  const contaminationFindings = [
    ...scanSealedKeys(allInputs, sealedTokens, 'inputs'),
    ...await scanActiveKnowledge(cases.active_knowledge, sealedTokens),
  ]
  const provenanceLeakCount = loaded.reduce((acc, { provenanceLeaks }) => acc + provenanceLeaks.length, 0)
  const refusalReasons = holdoutRefusalReasons({
    semanticJudgeAgreement,
    minAgreement: cases.semantic_judge.calibration_min_agreement,
    provenanceLeakCount,
    contaminationCount: contaminationFindings.length,
  })

  const corpusContext = { semanticJudgeAgreement, refusalReasons }
  const featureResults = loaded.map((row) => evaluateFeatureCase({ ...row, corpusContext }))
  const rates = aggregateBlockRates(featureResults.map((r) => r.fixtureRouting))
  return {
    ...Object.fromEntries(featureResults.map((result) => [result.feature_key.replace(/-/g, '_'), result])),
    corpus: {
      ...rates,
      semanticJudgeAgreement,
      contaminationFindings,
      provenanceLeakCount,
      holdoutRefusalReasons: refusalReasons,
      trialsRequired: cases.trial_config.trials_required,
    },
  }
}
