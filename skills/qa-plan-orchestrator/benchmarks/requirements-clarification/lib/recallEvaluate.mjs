import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'
import { scanSealedKeys, holdoutRefusalReasons } from './recallContamination.mjs'
import { validateRecallCampaign } from './recallCampaign.mjs'
import { plannerInputDir, trialDir } from './recallInputs.mjs'
import { missShapeRecall, scoreTrial, aggregateHoldout, trainingGate } from './recallScore.mjs'

const DEFAULT_LIB = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../scripts/lib/clarification',
)

async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT' && fallback !== undefined) return fallback
    throw error
  }
}

async function walkFiles(root) {
  const out = []
  let names
  try {
    names = await readdir(root)
  } catch (error) {
    if (error?.code === 'ENOENT') return out
    throw error
  }
  for (const name of names) {
    const path = join(root, name)
    const info = await stat(path)
    if (info.isDirectory()) out.push(...await walkFiles(path))
    else out.push(path)
  }
  return out
}

async function loadTexts(paths) {
  return Promise.all(paths.map(async (path) => ({
    path,
    text: path.endsWith('.json') || path.endsWith('.md') || path.endsWith('.mjs') || path.endsWith('.sh')
      ? await readFile(path, 'utf8')
      : '',
  })))
}

function proposalsOf(raw) {
  if (Array.isArray(raw)) return raw
  if (Array.isArray(raw?.proposals)) return raw.proposals
  return []
}

async function loadTrials(campaignRoot, key) {
  const trials = []
  for (const id of ['trial-1', 'trial-2', 'trial-3']) {
    const dir = trialDir(campaignRoot, key, id)
    const claims = await readJson(join(dir, 'candidate_claims.json'), null)
    if (!claims) continue
    const spine = await readJson(join(dir, 'spine.json'), {})
    const feature = await readJson(join(plannerInputDir(campaignRoot, key), 'feature.json'), {})
    trials.push({ id, proposals: proposalsOf(claims), spine, feature })
  }
  return trials
}

function scoreFeature({ key, role, trials, blockerLabels, clearControls, missShapes, buildClarificationPacket }) {
  if (role === 'canary') {
    return { scored: false, recall: null, precision: null, trials: trials.length }
  }
  if (trials.length === 0) {
    return { recall: null, precision: null, missingTrials: true, ...trainingGate({ missingTrials: true }) }
  }
  const perTrial = trials.map((trial) => {
    const { packet } = buildClarificationPacket({
      featureId: trial.feature.feature_id || key,
      askedAt: '2026-09-03T00:00:00Z',
      proposals: trial.proposals,
      spine: trial.spine,
      featureType: trial.feature.feature_type,
      legacyReference: trial.feature.legacy_reference,
    })
    const askedItems = packet.items
    return {
      ...scoreTrial({ askedItems, blockerLabels, clearControls }),
      missShapeRecall: missShapeRecall(askedItems, missShapes),
    }
  })
  if (role === 'sealed_holdout') {
    const agg = aggregateHoldout(perTrial)
    return { ...agg, perTrial, refused: false }
  }
  const score = perTrial[0]
  return { ...score, ...trainingGate(score), perTrial }
}

export async function evaluateRecallCampaign(campaignRoot, {
  buildClarificationPacket,
  scriptsLibRoot = DEFAULT_LIB,
} = {}) {
  const campaign = await readJson(join(campaignRoot, 'campaign.json'))
  const casesDoc = await readJson(join(campaignRoot, 'cases.json'))
  const sealed = await readJson(join(campaignRoot, 'sealed', 'classification.json'))
  const validationErrors = validateRecallCampaign(campaign, casesDoc, sealed)
  const inputFiles = []
  for (const row of campaign.cases) {
    inputFiles.push(...await walkFiles(plannerInputDir(campaignRoot, row.key)))
  }
  const libFiles = (await walkFiles(scriptsLibRoot)).filter((path) => path.endsWith('.mjs') || path.endsWith('.sh'))
  const texts = await loadTexts([...inputFiles, ...libFiles])
  const contamination = scanSealedKeys(texts, sealed.sealed_tokens, 'inputs')
  const refusal = holdoutRefusalReasons({ contaminationCount: contamination.length })
  const byKey = new Map((casesDoc.features || []).map((row) => [row.key, row]))
  const training = {}
  let holdout = { refused: refusal.length > 0, refusalReasons: refusal }
  let canary = { scored: false }
  for (const row of campaign.cases) {
    const trials = await loadTrials(campaignRoot, row.key)
    const feature = byKey.get(row.key) || {}
    const blockers = (feature.blockers || []).filter((item) => item.blocking !== false)
    const clears = feature.clear_controls || []
    if (row.role === 'canary') {
      canary = scoreFeature({
        key: row.key, role: row.role, trials, blockerLabels: [], clearControls: [],
        missShapes: [], buildClarificationPacket,
      })
      continue
    }
    if (row.role === 'sealed_holdout') {
      holdout = refusal.length > 0
        ? { ...holdout, missShapeRecall: 0, recall: 0, precision: 0 }
        : scoreFeature({
          key: row.key, role: row.role, trials, blockerLabels: [
            ...(sealed.miss_shapes || []),
            ...(sealed.extra_blockers || sealed.blockers || []),
          ].filter((item) => item.blocking !== false),
          clearControls: [],
          missShapes: sealed.miss_shapes || [],
          buildClarificationPacket,
        })
      continue
    }
    training[row.key] = scoreFeature({
      key: row.key, role: row.role, trials, blockerLabels: blockers, clearControls: clears,
      missShapes: [], buildClarificationPacket,
    })
  }
  return {
    validationErrors,
    contamination,
    contaminationCount: contamination.length,
    training,
    holdout,
    canary,
  }
}
