/**
 * phase4b evaluator — top-category draft.
 *
 * The phase 4b artifact is `drafts/qa_plan_phase4b_r<N>.md`. Top-layer labels
 * (the lines starting with a single `- ` at column 0) must be a subset of the
 * allowed taxonomy: canonical layers + standard checklist sections (Platform,
 * Upgrade, Pendo) + conditional UI Responsive section.
 *
 * The "allowed top layers" list mirrors ALLOWED_TOP_LAYERS in
 * scripts/lib/qaPlanValidators.mjs so a regression in either set surfaces
 * during eval rather than at production phase 4b post-validation.
 */
import { findLatestDraft, readTextIfExists, relativeTo } from './shared/readArtifact.mjs'

const CANONICAL_TOP_LAYERS = [
  'EndToEnd',
  'Core Functional Flows',
  'Error Handling / Recovery',
  'Regression / Known Risks',
  'Compatibility',
  'Security',
  'i18n',
  'Accessibility',
  'Performance / Resilience',
  'Out of Scope / Assumptions',
]

const ALLOWED_TOP_LAYERS = new Set([
  ...CANONICAL_TOP_LAYERS,
  'Platform',
  'Upgrade',
  'Pendo',
  'UI Responsive',
])

function extractTopLayerLabels(content) {
  const lines = String(content || '').split('\n')
  const labels = []
  for (const line of lines) {
    const m = line.match(/^- ([^\n]+?)\s*$/)
    if (m) labels.push(m[1].trim())
  }
  return labels
}

function countScenariosUnderEachLayer(content) {
  const layerLines = []
  const lines = content.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^- ([^\n]+?)\s*$/)
    if (m) layerLines.push({ label: m[1].trim(), index: i })
  }
  const result = {}
  for (let i = 0; i < layerLines.length; i++) {
    const start = layerLines[i].index
    const end = i + 1 < layerLines.length ? layerLines[i + 1].index : lines.length
    const slice = lines.slice(start, end).join('\n')
    result[layerLines[i].label] = (slice.match(/^\s*\*\s+<P\d>/gm) || []).length
  }
  return result
}

export async function evaluate({ runDir, featureId, task = {} }) {
  const draft = await findLatestDraft(runDir, 'phase4b')

  if (!draft) {
    return {
      phase: 'phase4b',
      missing: true,
      quantitative: {},
      validators: [{ name: 'phase4b_draft_present', ok: false, failures: ['No drafts/qa_plan_phase4b_r<N>.md found'] }],
      artifact_paths: [],
      notes: ['phase 4b draft not present — fixture may be from a phase ≥5a snapshot'],
    }
  }

  const content = await readTextIfExists(draft.path)
  if (!content) {
    return {
      phase: 'phase4b',
      missing: true,
      quantitative: {},
      validators: [{ name: 'phase4b_draft_present', ok: false, failures: [`Draft file unreadable: ${draft.path}`] }],
      artifact_paths: [],
      notes: [],
    }
  }

  const topLayers = extractTopLayerLabels(content)
  const disallowed = topLayers.filter((label) => !ALLOWED_TOP_LAYERS.has(label))
  const scenariosPerLayer = countScenariosUnderEachLayer(content)
  const scenariosTotal = Object.values(scenariosPerLayer).reduce((acc, n) => acc + n, 0)
  const featureClassification = String(task.feature_classification || '').toLowerCase() === 'non_user_facing' ? 'non_user_facing' : 'user_facing'
  const requiresEndToEnd = featureClassification === 'user_facing'

  const validators = [
    { name: 'phase4b_draft_present', ok: true, failures: [] },
    {
      name: 'top_layers_within_allowed_taxonomy',
      ok: disallowed.length === 0,
      failures: disallowed.length > 0
        ? [`Disallowed top-layer labels: ${disallowed.join(', ')}`]
        : [],
    },
    {
      name: 'has_scenarios',
      ok: scenariosTotal > 0,
      failures: scenariosTotal === 0 ? ['No scenarios found under any top layer'] : [],
    },
    {
      name: 'endtoend_layer_present_when_user_facing',
      ok: !requiresEndToEnd || topLayers.includes('EndToEnd'),
      failures: requiresEndToEnd && !topLayers.includes('EndToEnd')
        ? ['user_facing draft missing EndToEnd top layer']
        : [],
    },
  ]

  const counts = Object.values(scenariosPerLayer)
  const minPerLayer = counts.length > 0 ? Math.min(...counts) : 0
  const maxPerLayer = counts.length > 0 ? Math.max(...counts) : 0
  const meanPerLayer = counts.length > 0 ? +(scenariosTotal / counts.length).toFixed(2) : 0

  return {
    phase: 'phase4b',
    missing: false,
    quantitative: {
      draft_round: draft.round,
      top_layer_count: topLayers.length,
      disallowed_top_layer_count: disallowed.length,
      scenarios_total: scenariosTotal,
      scenarios_per_layer_min: minPerLayer,
      scenarios_per_layer_max: maxPerLayer,
      scenarios_per_layer_mean: meanPerLayer,
      line_count: content.split('\n').length,
      byte_size: content.length,
    },
    validators,
    artifact_paths: [relativeTo(runDir, draft.path)],
    notes: [],
  }
}
