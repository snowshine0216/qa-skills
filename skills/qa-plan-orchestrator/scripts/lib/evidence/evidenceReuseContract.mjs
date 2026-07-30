// PURE: what a backtest run may carry forward from a previous run of the same
// feature, and what it must always fetch again.
//
// The 2026-07-27 BCIN-8194 pilot cost 2h45m and ~2.58M subagent tokens, of which
// phase 1's jira + github legs alone were ~356K. The stratified-5 backtest re-runs
// five features to establish a zero-point cohort at one known version; paying the
// same evidence-gathering cost five more times measures the fetchers, not the
// pipeline the backtest is actually calibrating.
//
// Two rules decide the split, and they are not "cheap vs expensive":
//
//   REUSABLE — evidence about the feature that does not change between two runs
//   at one version: the Jira issue, the design doc and its extracted contracts,
//   the Figma capture.
//
//   NEVER REUSED — anything the backtest is MEASURING, or anything that moves
//   underneath a run. Sibling-plan retrieval and wiki retrieval are the
//   measurement; carrying their output forward would re-measure the source run.
//   GitHub is the moving one: PRs land between runs, and the phase-3 risk gate
//   mints risk vectors from `github_traceability_<KEY>.md`'s change ids — a stale
//   copy would silently freeze the risk set and the gate would never notice.

/** Families whose artifacts a later run may adopt wholesale. Order is stable. */
export const REUSABLE_FAMILIES = Object.freeze(['jira', 'confluence', 'figma'])

/**
 * Per family: the artifacts that MUST all be present for the family to count as
 * carried forward, plus optional extras copied when the source run has them.
 * A family missing a required artifact is re-fetched entirely — half a family's
 * evidence is worse than none, because the gaps look like real absences.
 */
const FAMILY_ARTIFACTS = Object.freeze({
  jira: {
    required: (id) => [`jira_issue_${id}.md`, `jira_related_issues_${id}.md`],
    optional: (id) => [`supporting_issue_summary_${id}.md`, `supporting_issue_relation_map_${id}.md`],
  },
  confluence: {
    required: (id) => [`confluence_design_${id}.md`, `design_contracts_${id}.md`],
    optional: () => [],
  },
  figma: {
    required: (id) => [`figma_metadata_${id}.md`],
    optional: () => [],
  },
})

/** Refusals, each with the reason stated rather than implied. */
export const NEVER_REUSED_ARTIFACTS = Object.freeze([
  {
    match: (name, id) => name === `sibling_plans_${id}`,
    reason: 'sibling-plan retrieval is under test — reusing it would re-measure the source run',
  },
  {
    match: (name, id) => name === `wiki_knowledge_${id}.md`,
    reason: 'wiki retrieval is under test — reusing it would re-measure the source run',
  },
  {
    match: (name, id) => name === `github_diff_${id}.md` || name === `github_traceability_${id}.md`,
    reason: 'GitHub change impact moves between runs and the phase-3 risk gate keys off its change ids',
  },
])

/** Pure: is this artifact one the contract refuses to carry forward? */
export function isNeverReused(name, featureId) {
  return NEVER_REUSED_ARTIFACTS.some((row) => row.match(name, featureId))
}

/** Pure: every artifact name a family owns, required then optional. [] when not reusable. */
export function familyArtifactNames(family, featureId) {
  const spec = FAMILY_ARTIFACTS[family]
  if (!spec) return []
  return [...spec.required(featureId), ...spec.optional(featureId)]
}

const phase1OutputName = (family) => `phase1_${family}_output.md`

/**
 * Pure: the copy plan.
 *
 * @param {{featureId: string, families: string[],
 *          sourceContextNames: Set<string>, sourceRootNames: Set<string>}} input
 * @returns {{families: Array<{family, reusable, satisfied, missing}>,
 *            contextFiles: string[], rootFiles: string[]}}
 */
export function reusableArtifactPlan({ featureId, families, sourceContextNames, sourceRootNames }) {
  const contextFiles = []
  const rootFiles = []

  const rows = (families ?? []).map((family) => {
    const reusable = REUSABLE_FAMILIES.includes(family)
    if (!reusable) {
      return { family, reusable: false, satisfied: false, missing: [] }
    }
    const spec = FAMILY_ARTIFACTS[family]
    const required = spec.required(featureId)
    const outputName = phase1OutputName(family)
    const missing = [
      ...required.filter((name) => !sourceContextNames.has(name)),
      ...(sourceRootNames.has(outputName) ? [] : [outputName]),
    ]
    if (missing.length > 0) {
      return { family, reusable: true, satisfied: false, missing }
    }
    contextFiles.push(...required, ...spec.optional(featureId).filter((n) => sourceContextNames.has(n)))
    rootFiles.push(outputName)
    return { family, reusable: true, satisfied: true, missing: [] }
  })

  return { families: rows, contextFiles, rootFiles }
}

/**
 * Pure: the artifact whose fetch date represents a family — the family's FIRST
 * required artifact, which is the one its provenance line lives on.
 */
export function freshnessArtifactName(family, featureId) {
  return FAMILY_ARTIFACTS[family]?.required(featureId)?.[0] ?? null
}

/**
 * Pure: the provenance record stamped into run.json.
 *
 * A backtest row that reused evidence has fewer dispatches and a smaller token
 * total than one that did not. Without this marker the cohort silently compares
 * two different experiments — which is precisely the kind of unlabelled
 * difference the run-trace work exists to remove.
 */
export function buildReuseManifest({ sourceRunId, plan }) {
  return {
    source_run_id: sourceRunId,
    families_reused: plan.families.filter((f) => f.satisfied).map((f) => f.family),
    families_refetched: plan.families.filter((f) => !f.satisfied).map((f) => f.family),
    files: [
      ...plan.contextFiles.map((name) => `context/${name}`),
      ...plan.rootFiles,
    ],
  }
}
