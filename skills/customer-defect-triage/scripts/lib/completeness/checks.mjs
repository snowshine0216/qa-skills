import { checkCompleteness, stageExpectations } from '../../../../../lib/run-trace/completeness.mjs'
import { completenessPipeline, GATE_PHASE } from './pipeline.mjs'

const STARTED = new Set(['completed', 'stopped', 'started'])
const TERMINAL_DECISIONS = new Set([
  'accepted', 'human_review_required', 'qe_poc_not_applicable_policy_exception',
  'not_proposal_eligible',
])
const RECEIPT_STATES = new Set(['terminal', 'uncertain'])
const TRACE_GAPS = new Set(['untraced_stage', 'unclosed_stage'])

export const finding = (type, id) => ({ type, id })

const marksOf = (value) => value?.highWaterMarks ?? {}
const text = (value) => typeof value === 'string' && value.length > 0

const dispatchReady = (dispatch) => Boolean(
  dispatch.manifest
  && (dispatch.receipt || dispatch.terminalFailure)
  && dispatch.validatedOutput
  && ((dispatch.timing && dispatch.tokens) || text(dispatch.unmeasurableReason)),
)

const latestAttemptEnded = (expectations, stage) => {
  const attempts = expectations.find((row) => row.stage === stage)?.attempts ?? []
  return attempts.at(-1)?.ended === true
}

export const oracleGaps = ({ phaseManifest, costEvents, candidateProjection }) => [
  ...(!phaseManifest || typeof phaseManifest !== 'object'
    ? [finding('missing_phase_manifest', 'phaseManifest')] : []),
  ...(!Array.isArray(costEvents)
    ? [finding('missing_cost_events', 'costEvents')] : []),
  ...(!candidateProjection || typeof candidateProjection !== 'object'
    ? [finding('missing_candidate_projection', 'candidateProjection')] : []),
]

export const lifecycleGaps = ({ phaseManifest, costEvents = [] }) => {
  const expectations = stageExpectations({ pipeline: completenessPipeline(), costEvents })
  return (phaseManifest?.phases ?? []).flatMap((phase) => {
    if (!STARTED.has(phase.status)) return []
    if (phase.id === GATE_PHASE && phase.status === 'started') return []
    return latestAttemptEnded(expectations, phase.id)
      ? []
      : [finding('missing_lifecycle', phase.id)]
  })
}

export const traceGaps = ({ costEvents = [], traceRecords = [] }) =>
  checkCompleteness({
    pipeline: completenessPipeline(),
    costEvents,
    traceRecords,
    status: 'finalized',
  }).violations
    .filter((row) => TRACE_GAPS.has(row.type))
    .map((row) => finding('missing_trace', row.stage))

export const artifactGaps = ({ artifacts = [] }) => artifacts.flatMap((artifact) => (
  artifact.exists === true && artifact.hash && artifact.hash === artifact.actualHash
    ? []
    : [finding('missing_artifact', artifact.path)]
))

export const dispatchGaps = ({ dispatches = [] }) => dispatches.flatMap((dispatch) => (
  dispatchReady(dispatch) ? [] : [finding('missing_dispatch', dispatch.id)]
))

export const decisionGaps = ({ fingerprints = [], decisions = [] }) =>
  fingerprints.flatMap((fingerprint) => {
    const matches = decisions.filter((row) => row.issueFingerprint === fingerprint
      && (TERMINAL_DECISIONS.has(row.disposition) || row.abstentionReason))
    return matches.length === 1 ? [] : [finding('missing_decision', fingerprint)]
  })

export const receiptGaps = ({ mutations, receipts = [] }) => {
  const needed = mutations ?? receipts
  return needed.flatMap((mutation) => {
    const receipt = receipts.find((row) => row.mutationId === mutation.mutationId)
    return receipt?.durable === true && RECEIPT_STATES.has(receipt.state)
      ? []
      : [finding('missing_receipt', mutation.mutationId)]
  })
}

export const highWaterGaps = ({ journals = [], projections = [], prePublicationReport }) => {
  const documents = [...projections, ...(prePublicationReport ? [prePublicationReport] : [])]
  return journals.flatMap((journal) => (
    documents.some((doc) => marksOf(doc)[journal.id] !== journal.highWaterMark)
      ? [finding('missing_high_water_mark', journal.id)]
      : []
  ))
}

export const reportGaps = ({ prePublicationReport }) => (
  prePublicationReport && typeof prePublicationReport === 'object'
    ? []
    : [finding('missing_pre_publication_report', 'prePublicationReport')]
)

export const residualGaps = ({ residualFindings = [] }) => (
  residualFindings.length > 0
    ? [finding('residual_redaction', residualFindings[0]?.path)]
    : []
)
