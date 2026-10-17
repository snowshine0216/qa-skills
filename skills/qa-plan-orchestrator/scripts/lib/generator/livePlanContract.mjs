import { buildProjectedChangeSourceContext } from '../changeImpact/projectedSourceContext.mjs'
import { buildProjectedChangeCoverage, scoreProjectedFindings } from '../changeImpact/projectedChangeCoverage.mjs'
import { renderFindings } from '../changeImpact/renderFindings.mjs'
import { canonical } from '../spineEvidence/spineProjectionSchema.mjs'
// PURE: recorded validateDynamicPlan plus live Change-impact and Automation extra blocking_gaps.
import { validateDynamicPlan } from '../../../benchmarks/dynamic-template-v5/lib/planContract.mjs'
import { liveAutomationGaps } from '../automationSuggestions/automationGaps.mjs'
import { parseFindings } from '../changeImpact/parseFindings.mjs'
import { apiEvidenceClientJourneyGaps } from '../spine/apiEvidenceClientJourney.mjs'
import { implementationTokenSpineValueFailures } from '../spine/spineValueProductLanguage.mjs'
import { singletonIteratesGaps } from './singletonIteratesGaps.mjs'
import { validatePlanSpineCoverage } from '../spineEvidence/planSpineCoverage.mjs'
import { validateExecutableSteps, validateNoDraftUsageSection } from '../reviewContracts/executableStepsContract.mjs'

const SPINE_MODES = new Set(['authoring', 'consumption'])

function inventedCoordinate(subject, platformMatrix) {
  const [token, mode] = String(subject ?? '').split('/')
  if (!mode || !SPINE_MODES.has(mode)) return false
  const entry = (platformMatrix ?? []).find((row) => row.token === token)
  if (!entry) return true
  return !(entry.modes ?? []).includes(mode)
}

function extraFromRow(row, platformMatrix) {
  const gaps = []
  if (row.status === 'block') {
    gaps.push(`merged unmet Change-impact finding: ${row.change_id} ${row.kind} ${row.subject}`)
  }
  if (row.reason === 'or-combined' && row.status === 'block') {
    gaps.push(`or-combined: ${row.change_id} ${row.subject}`)
  }
  if (row.reason === 'stand-in-oracle' && row.status === 'block') {
    gaps.push(`stand-in-oracle: ${row.change_id} ${row.subject}`)
  }
  if (row.kind === 'named-coordinate-drop' && inventedCoordinate(row.subject, platformMatrix)) {
    gaps.push(`invented spine token: ${row.subject}`)
  }
  return gaps
}

export function liveChangeImpactGaps(planText, platformMatrix = [], options = {}) {
  if (Object.hasOwn(options, 'changeCoverage')) {
    try {
      const rows = scoreProjectedFindings(options.changeCoverage?.sourceContext?.atoms, planText, options.changeCoverage)
      return [...rows.flatMap(row => extraFromRow(row,platformMatrix)), ...(canonical(parseFindings(planText)) === canonical(parseFindings(renderFindings(rows))) ? [] : ['CHANGE_IMPACT_PROJECTION_INVALID: current findings table mismatch'])]
    } catch (error) { return [error.message] }
  }
  const parsed = parseFindings(planText)
  if (!parsed.present) return ['missing ## Change-impact findings']
  if (!parsed.parseable) return ['unparseable Change-impact findings table']
  return parsed.rows.flatMap((row) => extraFromRow(row, platformMatrix))
}

const GITHUB_FAMILY_GAP = 'missing source traceability: github'

function withGithubPrFamilyAlias(text, gaps) {
  if (!gaps.includes(GITHUB_FAMILY_GAP)) return gaps
  if (!/^\|\s*GitHub\/PR\s*\|/m.test(text)) return gaps
  return gaps.filter((gap) => gap !== GITHUB_FAMILY_GAP)
}

export function livePlanContract(text, recordedOptions = {}, liveOptions = {}) {
  const recorded = validateDynamicPlan(text, recordedOptions)
  const strictProof = liveOptions.spineEvidence
    ? validatePlanSpineCoverage({ planText: text, spine: liveOptions.spine ?? {}, ...liveOptions.spineEvidence })
    : null
  const projected = strictProof?.projection?.mode === 'projected'
  const sourceContext = projected ? buildProjectedChangeSourceContext({ verifiedInputs: liveOptions.spineEvidence }) : null
  const changeCoverage = projected ? buildProjectedChangeCoverage({ sourceContext, planText: text, mapping: liveOptions.spineEvidence.mapping, spineEvidence: liveOptions.spineEvidence }) : null
  const derivedOptions = projected ? { changeCoverage, sourceContext } : {}
  const projection = strictProof?.projection
  const proofOptions = { projection, mapping: liveOptions.spineEvidence?.mapping, technicalPlan: strictProof?.technicalPlan }
  const extra = [
    ...liveChangeImpactGaps(text, liveOptions.platformMatrix ?? [], derivedOptions),
    ...liveAutomationGaps(text, derivedOptions),
    ...apiEvidenceClientJourneyGaps(text, liveOptions.spine ?? {}, proofOptions),
    ...singletonIteratesGaps(text),
    ...implementationTokenSpineValueFailures(liveOptions.spine ?? {}, proofOptions),
    ...(strictProof?.failures ?? []),
    ...validateExecutableSteps(text, { strictSpineProof: strictProof }).failures,
    ...validateNoDraftUsageSection(text).failures,
  ]
  const blocking_gaps = withGithubPrFamilyAlias(text, [...new Set([...recorded.blocking_gaps, ...extra])])
  return {
    ...recorded,
    blocking_gaps,
    deterministic_quality: blocking_gaps.length === 0 ? 1 : 0,
  }
}
