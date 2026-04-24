import { findLatestDraft, readGoldenPlan, readLabelMap, readTextIfExists, relativeTo } from './shared/readArtifact.mjs'
import { computeCoverageMatch } from '../lib/coverageMatch.mjs'

export async function evaluate({ runDir, featureId, expectedDir }) {
  const draft = await findLatestDraft(runDir, 'phase6')
  if (!draft) {
    return {
      phase: 'phase6',
      missing: true,
      quantitative: null,
      validators: [{ name: 'draft_phase6_exists', ok: false, failures: ['No drafts/qa_plan_phase6_r<N>.md found'] }],
      artifact_paths: [],
      notes: ['phase 6 draft not present'],
    }
  }

  const content = await readTextIfExists(draft.path)
  if (!content) {
    return {
      phase: 'phase6',
      missing: true,
      quantitative: null,
      validators: [{ name: 'draft_phase6_exists', ok: false, failures: [`Draft unreadable: ${draft.path}`] }],
      artifact_paths: [],
      notes: [],
    }
  }

  const validators = [
    { name: 'draft_phase6_exists', ok: true, failures: [] },
  ]

  // Observability-only coverage quantitative — does NOT affect ok/missing.
  // Guardrails make the actual gating decision independently.
  let quantitative = null
  const [golden, labelMap] = await Promise.all([
    readGoldenPlan(expectedDir),
    readLabelMap(expectedDir),
  ])
  if (golden) {
    const { quantitative: cq } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: content, labelMap })
    quantitative = cq
  }

  return {
    phase: 'phase6',
    missing: false,
    quantitative,
    validators,
    artifact_paths: [relativeTo(runDir, draft.path)],
    notes: [],
  }
}
