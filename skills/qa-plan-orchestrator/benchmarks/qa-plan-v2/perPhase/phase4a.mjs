/**
 * phase4a evaluator — subcategory draft.
 *
 * The phase 4a artifact is `drafts/qa_plan_phase4a_r<N>.md`. The structural
 * checks are:
 *   1. Draft exists.
 *   2. The draft contains scenario nodes (i.e. lines starting with `*`) — a
 *      draft with zero scenarios cannot be considered "covered" downstream.
 *   3. No banned vague phrases ("verify expected behavior", "ensure it works",
 *      etc.) — these are the regression marker for prompt drift in phase 4a.
 *
 * Quantitative counts: scenario count, subcategory count (lines starting with
 * a single `-` indent), banned-phrase hits, line count.
 */
import { findLatestDraft, readTextIfExists, relativeTo } from './shared/readArtifact.mjs'

const BANNED_VAGUE_PHRASES = [
  'verify correct behavior',
  'verify expected behavior',
  'ensure it works',
  'test parity',
  'perform another valid action',
  'confirm functionality',
  'validate integration',
  'check the feature',
]

function countScenarios(content) {
  return (content.match(/^\s*\*\s+<P\d>/gm) || []).length
}

function countSubcategories(content) {
  return (content.match(/^\s{4}-\s+/gm) || []).length
}

function countTopLayers(content) {
  return (content.match(/^-\s+\S/gm) || []).length
}

function countBannedPhraseHits(content) {
  let hits = 0
  const lower = content.toLowerCase()
  for (const phrase of BANNED_VAGUE_PHRASES) {
    const re = new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')
    const matches = lower.match(re)
    if (matches) hits += matches.length
  }
  return hits
}

function hasJourneySynthesisTable(content) {
  return /\|\s*Journey\s*\|/i.test(content) || /^##\s+.*Journey/im.test(content)
}

export async function evaluate({ runDir, featureId, task = {} }) {
  const draft = await findLatestDraft(runDir, 'phase4a')

  if (!draft) {
    return {
      phase: 'phase4a',
      missing: true,
      quantitative: {},
      validators: [{ name: 'phase4a_draft_present', ok: false, failures: ['No drafts/qa_plan_phase4a_r<N>.md found'] }],
      artifact_paths: [],
      notes: ['phase 4a draft not present — fixture may be from a phase ≥4b snapshot, or the run did not reach phase 4a'],
    }
  }

  const content = await readTextIfExists(draft.path)
  if (!content) {
    return {
      phase: 'phase4a',
      missing: true,
      quantitative: {},
      validators: [{ name: 'phase4a_draft_present', ok: false, failures: [`Draft file unreadable: ${draft.path}`] }],
      artifact_paths: [],
      notes: [],
    }
  }

  const scenarioCount = countScenarios(content)
  const subcategoryCount = countSubcategories(content)
  const topLayerCount = countTopLayers(content)
  const bannedHits = countBannedPhraseHits(content)
  const featureClassification = String(task.feature_classification || '').toLowerCase() === 'non_user_facing' ? 'non_user_facing' : 'user_facing'
  const journeyTablePresent = hasJourneySynthesisTable(content)

  const validators = [
    { name: 'phase4a_draft_present', ok: true, failures: [] },
    {
      name: 'has_scenarios',
      ok: scenarioCount > 0,
      failures: scenarioCount === 0 ? ['Draft contains no scenario lines (`* <P?>` patterns)'] : [],
    },
    {
      name: 'no_banned_vague_phrases',
      ok: bannedHits === 0,
      failures: bannedHits > 0 ? [`Draft contains ${bannedHits} banned vague phrase hit(s) (e.g. "verify expected behavior")`] : [],
    },
    {
      name: 'journey_table_present_when_user_facing',
      ok: featureClassification !== 'user_facing' || journeyTablePresent,
      failures: featureClassification === 'user_facing' && !journeyTablePresent
        ? ['user_facing draft missing a journey synthesis table']
        : [],
    },
  ]

  return {
    phase: 'phase4a',
    missing: false,
    quantitative: {
      draft_round: draft.round,
      scenario_count: scenarioCount,
      subcategory_count: subcategoryCount,
      top_layer_count: topLayerCount,
      banned_phrase_hits: bannedHits,
      line_count: content.split('\n').length,
      byte_size: content.length,
    },
    validators,
    artifact_paths: [relativeTo(runDir, draft.path)],
    notes: featureClassification === 'non_user_facing' ? ['journey table check skipped (non_user_facing)'] : [],
  }
}
