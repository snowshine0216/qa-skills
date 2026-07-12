// Golden-oracle scoring (spec §6, CONTEXT.md "Golden oracle"). Mechanical parts
// (leaf extraction, plan size) are pure + tested here; recall + duplicate rate are
// LLM-judged (temperature 0, versioned rubric) — see buildRecallManifest below.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseXMindToXMindMarkFile } from '@markxmind/markxmind-core'
import { findDuplicateCandidates } from '../../../scripts/lib/duplicateGate.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const RUBRIC_PATH = resolve(__dirname, '..', 'perPhase', 'graderPrompts', 'goldenOracle.md')
const GOLDENS_DIR = resolve(__dirname, '..', 'goldens')
const goldenXmindPath = (featureId) => join(GOLDENS_DIR, `${featureId}.xmind`)
const goldenCalibrationPath = (featureId) => join(GOLDENS_DIR, `${featureId}.calibration.json`)
const RULE3_CALIBRATION_PATH = join(GOLDENS_DIR, 'rubric-rule3.calibration.json')
const goldenSnapshotPath = (name) => join(GOLDENS_DIR, name)

// Pure: a bullet is terminal (a leaf) iff no deeper-indented bullet immediately
// follows it in document order — a same-or-shallower next bullet means it's a
// sibling or an ancestor's sibling, not a child.
function isTerminalBullet(bullet, nextBullet) {
  return !nextBullet || nextBullet.indent <= bullet.indent
}

// Pure: one fold step of the indentation-tree walk. `ancestors` is the still-open
// chain (indent strictly increasing); filtering to `indent < bullet.indent` closes
// every ancestor at or deeper than this bullet — equivalent to popping a stack, but
// via a new array (no mutation). `path` is this bullet's path-qualified key.
function foldBulletIntoLeaves({ ancestors, leaves }, bullet, index, bullets) {
  const openAncestors = ancestors.filter((a) => a.indent < bullet.indent)
  const parentPath = openAncestors.length ? openAncestors[openAncestors.length - 1].path : []
  const path = [...parentPath, bullet.text]
  const nextAncestors = [...openAncestors, { indent: bullet.indent, path }]
  const nextLeaves = isTerminalBullet(bullet, bullets[index + 1]) ? [...leaves, path.join(' > ')] : leaves
  return { ancestors: nextAncestors, leaves: nextLeaves }
}

// Pure: xmind leaves = TERMINAL bullets in the xmindmark textual form (the branches a
// senior QA enumerates that have no deeper-indented child bullet on a following line).
// The real converter (@markxmind/markxmind-core) emits NO '#'/'##' heading lines —
// every node, terminal or category, is a '-' bullet at some indentation depth; a
// bullet immediately followed by a MORE-indented bullet is a category/dimension GROUP
// and is excluded. Each surviving leaf is keyed by a path-qualified string
// ("Parent > … > Leaf", joined from its ancestor bullet chain) so duplicate basenames
// at different tree positions (e.g. two "Integer" metric-data-type leaves, one under
// Sort Rows and one under Sort Columns) never collide under a shared identity — the
// flat basename-only extraction previously flattened 147 bullets at ALL depths
// (category branches, URLs, and 36 duplicate strings) into one colliding leaf set.
// Converter decoration ("[S]" has-notes, "[F]" folded) is carried verbatim since the
// judge is shown the same rendered string and must echo it back byte-for-byte.
export function parseXmindLeaves(xmindMarkText) {
  const bullets = String(xmindMarkText || '').split('\n')
    .map((line) => line.match(/^(\s*)-\s+(.+)$/))
    .filter(Boolean)
    .map((m) => ({ indent: m[1].length, text: m[2].trim() }))

  const { leaves } = bullets.reduce(
    (state, bullet, index) => foldBulletIntoLeaves(state, bullet, index, bullets),
    { ancestors: [], leaves: [] },
  )
  return leaves
}

export function scorePlanSize(planMarkdown) {
  const text = String(planMarkdown || '')
  return { scenarioCount: (text.match(/<P\d+>/g) || []).length, bytes: Buffer.byteLength(text) }
}

// Pure: fills the pinned goldenOracle.md rubric template with the golden
// leaves, plan markdown, and overlapRatio-prefiltered duplicate candidates.
export function fillRubric(template, { goldenLeaves, planMarkdown, dupCandidates }) {
  return String(template)
    .replace('{{golden_leaves}}', JSON.stringify(goldenLeaves || []))
    .replace('{{artifact_content}}', String(planMarkdown || ''))
    .replace('{{dup_candidates}}', JSON.stringify(dupCandidates || []))
}

// Pure: assembles the scenario list shape findDuplicateCandidates expects
// ({ title, block }) from plan markdown scenario lines (`* <P1> Title text`).
export function extractScenariosForDupGate(planMarkdown) {
  const text = String(planMarkdown || '')
  return text.split('\n')
    .map((l) => l.match(/<P\d+>\s*(.+)$/))
    .filter(Boolean)
    .map((m) => ({ title: m[1].trim(), block: m[1].trim() }))
}

// I/O: writes a grader manifest mirroring llmGrader.mjs's spawnLlmGrader —
// fills the versioned rubric, writes it under runDir/eval/, and returns the
// manifest + expected result paths. Duplicate candidates are prefiltered by
// overlapRatio (via findDuplicateCandidates) before being handed to the judge.
export async function buildRecallManifest({ goldenLeaves, planMarkdown, runDir, rubricVersion, judgeModel }) {
  const evalDir = join(runDir, 'eval')
  await mkdir(evalDir, { recursive: true }).catch(() => {})

  const template = await readFile(RUBRIC_PATH, 'utf8')
  const dupCandidates = findDuplicateCandidates(extractScenariosForDupGate(planMarkdown))
  const filledPrompt = fillRubric(template, { goldenLeaves, planMarkdown, dupCandidates })

  const outputPath = join(evalDir, 'golden_oracle_recall_result.json')
  const manifest = {
    schema_version: 1,
    judge_model_id: judgeModel,
    rubric_version: rubricVersion,
    requests: [{
      openclaw: {
        agentName: 'general-purpose',
        args: {
          task: filledPrompt,
          output_file: outputPath,
        },
      },
    }],
  }
  const manifestPath = join(evalDir, 'golden_oracle_recall_manifest.json')
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')

  return { manifestPath, outputPath }
}

// Pure: a `covered` verdict without non-empty quoted evidence is an untrustworthy
// judge output (spec §6 drift control — auditable per-leaf verdicts), not a
// legitimate score. `missed` verdicts are exempt: the rubric only asks for a
// quote "if missed" evidence is optional ("" is the documented value).
function assertLeafHasEvidence(leaf) {
  const hasEvidence = Boolean(String(leaf.evidence || '').trim())
  if (leaf.verdict === 'covered' && !hasEvidence) {
    throw new Error(`GOLDEN_ORACLE_MISSING_EVIDENCE: covered verdict for leaf "${leaf.leaf}" has no quoted evidence`)
  }
  return leaf
}

// Pure: turns the judge's structured verdict JSON into the score record.
// recall = covered / total golden leaves; duplicateRate = judged duplicate
// pairs / totalScenarios. Every score record carries rubric_version (and,
// via buildRecallManifest's manifest, judge_model_id) so scores are only
// comparable within the same (model, rubric) pair.
export function parseJudgeVerdicts(resultJson, { totalScenarios = 0 } = {}) {
  const perLeaf = (resultJson && resultJson.per_leaf) || []
  perLeaf.forEach(assertLeafHasEvidence)
  const covered = perLeaf.filter((l) => l.verdict === 'covered').length
  const recall = perLeaf.length ? covered / perLeaf.length : 0
  const dupPairs = ((resultJson && resultJson.dup_pairs) || []).filter((p) => p.verdict === 'duplicate').length
  const duplicateRate = totalScenarios ? dupPairs / totalScenarios : 0
  return { recall, duplicateRate, perLeaf, rubricVersion: resultJson && resultJson.rubric_version }
}

// Pure: judge calibration + trust gate (spec §6). Replays the judge's covered|missed
// verdicts against the UNION of hand-labeled leaves — 19 from BCIN-8337.calibration.json
// + 5 from rubric-rule3.calibration.json, 24 labels across the two calibration sets —
// agreement below 90% flags the run's scores untrusted (drift control on the LLM judge
// itself).
const AGREEMENT_THRESHOLD = 0.9

export function judgeAgreement(judgeVerdicts, calibrationLabels) {
  const byLeaf = new Map((judgeVerdicts || []).map((v) => [v.leaf, v.verdict]))
  const labels = calibrationLabels || []
  const agree = labels.filter((l) => byLeaf.get(l.leaf) === l.label).length
  const agreement = labels.length ? agree / labels.length : 0
  return { agreement, trusted: agreement >= AGREEMENT_THRESHOLD }
}

// Task 6.4: wiring scoreGoldenOracle into the eval harness — composes the
// mechanical/pure pieces above with the raw-xmind golden and the judge result
// (when one exists) into a single score bundle.

// Pure: the rubric file's own "rubric_version" literal is the single source of
// truth for the version string — derived here rather than duplicated, so the
// score record can never drift from the pinned rubric (Task 6.4 handoff).
export function extractRubricVersion(template) {
  const m = String(template || '').match(/"rubric_version":\s*"([^"]+)"/)
  return m ? m[1] : null
}

// I/O: raw golden .xmind binary → xmindmark text (via @markxmind/markxmind-core,
// the same library xmindExporter.mjs uses in the write direction) → path-qualified
// terminal leaf labels. Exported (Task 6.4 fix round) so tests exercise this exact
// production path end-to-end instead of maintaining a parallel reimplementation.
export async function loadGoldenLeaves(featureId) {
  const buf = await readFile(goldenXmindPath(featureId))
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  const xmindMarkText = await parseXMindToXMindMarkFile(arrayBuffer)
  return parseXmindLeaves(xmindMarkText)
}

// I/O: the hand-labeled calibration set for featureId, or null if none is staged.
async function loadCalibrationSet(featureId) {
  try {
    return JSON.parse(await readFile(goldenCalibrationPath(featureId), 'utf8'))
  } catch {
    return null
  }
}

// I/O: read a committed plan-snapshot fixture (the frozen plan the human
// calibration labels were made against) by its basename under goldens/.
async function loadPlanSnapshot(snapshotName) {
  return readFile(goldenSnapshotPath(snapshotName), 'utf8')
}

// I/O: the rubric-level rule-3 certification calibration set — feature-agnostic,
// certifies the declaration-credit rule independent of any featureId (ADR 0017),
// or null if the fixture is absent.
async function loadRule3CalibrationSet() {
  try {
    return JSON.parse(await readFile(RULE3_CALIBRATION_PATH, 'utf8'))
  } catch {
    return null
  }
}

// I/O: compose the replay calibration sets — the feature's own set (loaded by
// featureId) plus the rubric-level rule-3 set. Returns null when the feature has
// no calibration set, preserving the pre-v3 "no calibration set -> calibration
// null" behavior (calibration stays a feature opt-in). Exported for tests.
export async function loadCalibrationReplaySets(featureId) {
  const featureSet = await loadCalibrationSet(featureId)
  if (!featureSet) return null
  const rule3Set = await loadRule3CalibrationSet()
  return [
    { key: 'feature', ...featureSet },
    ...(rule3Set ? [{ key: 'rule3', ...rule3Set }] : []),
  ]
}

// I/O: builds the calibration-replay manifest — a SEPARATE judge invocation,
// distinct from buildRecallManifest, with one request per pinned snapshot. Each
// request pairs a frozen plan-snapshot with its FULL labeled-leaf set (including
// the injected negative control) and its own output_file; neither request carries
// the current plan or the 96 real golden leaves (ADR 0017, design §3). Returns
// the manifest path + per-request {key, leaves, outputFile} so scoreCalibrationReplay
// knows which result files to union.
export async function buildCalibrationReplayManifest({ runDir, rubricVersion, judgeModel, rubricTemplate, calibrationSets }) {
  if (!calibrationSets || calibrationSets.length === 0) return { manifestPath: null, requests: [] }
  const evalDir = join(runDir, 'eval')
  await mkdir(evalDir, { recursive: true }).catch(() => {})

  const requests = await Promise.all(calibrationSets.map(async (set) => {
    const snapshotMarkdown = await loadPlanSnapshot(set.plan_snapshot)
    const leaves = set.labels.map((l) => l.leaf)
    const task = fillRubric(rubricTemplate, { goldenLeaves: leaves, planMarkdown: snapshotMarkdown, dupCandidates: [] })
    const outputFile = join(evalDir, `golden_oracle_calibration_replay_${set.key}_result.json`)
    return { key: set.key, leaves, outputFile, openclaw: { agentName: 'general-purpose', args: { task, output_file: outputFile } } }
  }))

  const manifest = {
    schema_version: 1,
    judge_model_id: judgeModel,
    rubric_version: rubricVersion,
    requests: requests.map((r) => ({ openclaw: r.openclaw })),
  }
  const manifestPath = join(evalDir, 'golden_oracle_calibration_replay_manifest.json')
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  return { manifestPath, requests: requests.map(({ key, leaves, outputFile }) => ({ key, leaves, outputFile })) }
}

// I/O: reads the replay result file(s) and computes agreement over the UNION of
// returned verdicts vs the union of labels (judgeAgreement, threshold 0.9),
// independently of the main-recall verdicts (ADR 0017). Returns null (pending) in
// stub mode, when no feature calibration set exists, or when any replay result
// file is absent — matching the recall-result "pending" semantics. A result file
// that is PRESENT but omits a labeled leaf still scores that leaf as disagreement
// (judgeAgreement's Map.get(leaf) !== label semantics).
//
// Evidence enforcement: the replay judge is the SAME judge the main-recall path
// uses, so it is held to the same invariant — every 'covered' verdict routes
// through assertLeafHasEvidence before it can move the agreement score. Without
// this, an evidence-less 'covered' replay verdict was silently counted, letting
// a hallucinating judge pass the trust gate (ADR-0017's premise: the gate
// measures judge quality, which requires the judge's evidence to be real).
async function scoreCalibrationReplay({ mode, replay, calibrationSets }) {
  if (mode === 'stub' || !calibrationSets) return null
  const unionLabels = calibrationSets.flatMap((s) => s.labels)
  if (unionLabels.length === 0) return null
  const results = await Promise.all(replay.requests.map((r) => tryReadJudgeResult(r.outputFile)))
  if (results.some((r) => !r)) return null
  const unionVerdicts = results.flatMap((r) => (r && r.per_leaf) || [])
  unionVerdicts.forEach(assertLeafHasEvidence)
  return judgeAgreement(unionVerdicts, unionLabels)
}

// I/O: a judge result may not exist yet (LLM_GRADER_BRIDGE=stub, or manifest
// mode before the outer orchestrator dispatches the judge). Absence is
// "pending", not an error.
async function tryReadJudgeResult(outputPath) {
  try {
    return JSON.parse(await readFile(outputPath, 'utf8'))
  } catch {
    return null
  }
}

// Pure: recall counted against the FULL golden-leaf set sent to the judge, not
// against however many verdicts came back. A truncated judge response is
// penalized (omitted leaves count as not-covered) rather than silently scored
// over the smaller returned subset (Task 6.4 binding handoff).
function recallOverGoldenLeaves(perLeaf, goldenLeafCount) {
  const covered = perLeaf.filter((l) => l.verdict === 'covered').length
  return {
    recall: goldenLeafCount ? covered / goldenLeafCount : 0,
    leafCountMismatch: perLeaf.length !== goldenLeafCount,
  }
}

// Shared by "no judge ran yet" (stub mode) and "manifest mode, recall result not
// written yet" — recall/duplicateRate stay honestly unknown. calibration/untrusted
// are threaded in: the replay is computed independently of the recall result, so a
// pending recall does not force calibration to null when a replay result exists.
function pendingScoreBundle({ size, manifestPath, replayManifestPath = null, rubricVersion, judgeModel, calibration = null, untrusted = null }) {
  return {
    size,
    recallManifestPath: manifestPath,
    replayManifestPath,
    recall: null,
    duplicateRate: null,
    perLeaf: null,
    leafCountMismatch: null,
    calibration,
    untrusted,
    rubric_version: rubricVersion,
    judge_model_id: judgeModel,
  }
}

// I/O: composes scorePlanSize + parseXmindLeaves(golden) + buildRecallManifest +
// a SEPARATE buildCalibrationReplayManifest into one golden-oracle score bundle
// (spec §6, ADR 0017). The trust gate (`untrusted`) is sourced from the calibration
// REPLAY — a distinct judge invocation over ALL labeled rows (incl. the injected
// negative control) × the pinned plan-snapshot(s) — never from the main-recall
// verdicts, so regenerating the current plan can no longer rot the calibration set.
// The recall manifest still targets the CURRENT plan with the real golden leaves
// only. parseJudgeVerdicts's GOLDEN_ORACLE_MISSING_EVIDENCE is never caught here —
// it surfaces to the caller.
export async function scoreGoldenOracle({ featureId, planMarkdown, runDir }) {
  const size = scorePlanSize(planMarkdown)
  const goldenLeaves = await loadGoldenLeaves(featureId)
  const rubricTemplate = await readFile(RUBRIC_PATH, 'utf8')
  const rubricVersion = extractRubricVersion(rubricTemplate)
  const judgeModel = process.env.GOLDEN_ORACLE_JUDGE_MODEL || null

  // Main recall manifest — UNCHANGED: the CURRENT plan × the real golden leaves only.
  const { manifestPath, outputPath } = await buildRecallManifest({
    goldenLeaves, planMarkdown, runDir, rubricVersion, judgeModel,
  })

  // Calibration replay — a SEPARATE judge invocation over ALL labeled rows
  // (incl. the injected negative control) × the pinned snapshot(s). untrusted is
  // sourced from this replay, computed independently of the main-recall verdicts.
  const calibrationSets = await loadCalibrationReplaySets(featureId)
  const replay = await buildCalibrationReplayManifest({
    runDir, rubricVersion, judgeModel, rubricTemplate, calibrationSets,
  })

  const mode = process.env.LLM_GRADER_BRIDGE || 'manifest'
  const calibration = await scoreCalibrationReplay({ mode, replay, calibrationSets })
  const untrusted = calibration ? !calibration.trusted : null

  const resultJson = mode === 'stub' ? null : await tryReadJudgeResult(outputPath)
  if (!resultJson) {
    return pendingScoreBundle({
      size, manifestPath, replayManifestPath: replay.manifestPath,
      rubricVersion, judgeModel, calibration, untrusted,
    })
  }

  const parsed = parseJudgeVerdicts(resultJson, { totalScenarios: size.scenarioCount })
  const { recall, leafCountMismatch } = recallOverGoldenLeaves(parsed.perLeaf, goldenLeaves.length)

  return {
    size,
    recallManifestPath: manifestPath,
    replayManifestPath: replay.manifestPath,
    recall,
    duplicateRate: parsed.duplicateRate,
    perLeaf: parsed.perLeaf,
    leafCountMismatch,
    calibration,
    untrusted,
    rubric_version: rubricVersion,
    judge_model_id: judgeModel,
  }
}
