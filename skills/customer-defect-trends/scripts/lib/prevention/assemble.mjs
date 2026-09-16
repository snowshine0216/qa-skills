import { buildPreventionDossier } from './dossier.mjs'
import { freezeEvaluation } from './evaluate.mjs'
import { assemblePreventionMetrics } from './metrics.mjs'
import { recommendDecision } from './recommend.mjs'
import { listQueue } from './trial.mjs'
import { tracePreventiveControl } from './trace.mjs'

const KIND_BY_TYPE = Object.freeze({
  detection: 'detection-replay',
  'execution-selection': 'process-rehearsal',
  'signal-handling': 'process-rehearsal',
  'evidence-repair': 'evidence-repair',
})

export function classifyActionDimensions({ action, verification, adoption, outcomes } = {}) {
  return {
    implemented: action?.state === 'implemented' || action?.implemented === true,
    applied: (adoption?.numerator?.count ?? 0) > 0 || action?.applied === true,
    verification: verification ?? action?.verification ?? {
      status: 'unverified',
      kind: KIND_BY_TYPE[action?.actionType] ?? null,
    },
    adoption: adoption ?? action?.adoption ?? null,
    outcomes: outcomes ?? action?.outcomes ?? null,
  }
}

function resolveEvaluation(spec) {
  if (spec?.evaluation?.frozen === true) return spec.evaluation
  if (spec?.evaluations?.frozen === true) return spec.evaluations
  if (spec?.evaluation == null) return null
  const frozen = freezeEvaluation(spec.evaluation)
  return frozen.frozen ? frozen.evaluation : null
}

function actionVerification(action, spec) {
  return action.verification ?? spec.verifications?.[action.actionId] ?? null
}

const strings = (value) =>
  (Array.isArray(value) ? value : []).filter((item) => typeof item === 'string')

function actionLinks(action) {
  return {
    caseKeys: [...new Set([
      ...strings(action?.links?.caseKeys),
      ...strings(action?.supportedGap?.caseKeys),
    ])],
    findingIds: [...new Set([
      ...strings(action?.links?.findingIds),
      ...strings(action?.hypothesis?.findingIds),
    ])],
  }
}

function linkedAction(action) {
  return {
    ...action,
    links: actionLinks(action),
  }
}

function trialView(queue, action, spec) {
  return {
    ...queue,
    activeId: queue.active?.actionId ?? null,
    backlogIds: (queue.backlog ?? []).map((row) => row.actionId).filter(Boolean),
    budget: action.budget ?? spec.budget ?? queue.active?.budget ?? null,
    checkpoint: action.budget?.checkpoint
      ?? spec.budget?.checkpoint
      ?? queue.active?.budget?.checkpoint
      ?? null,
  }
}

function recommendationsOf(spec, actions, queue, adoption) {
  return actions.map((action) => {
    const verification = actionVerification(action, spec)
    const recommendation = recommendDecision({
      action,
      queue,
      verification,
      adoption,
      outcomes: spec.outcomes ?? action.outcomes ?? null,
      costs: spec.costs ?? action.costs,
      budget: action.budget ?? spec.budget,
    })
    return {
      ...recommendation,
      actionState: action.state ?? 'proposed',
      verificationStatus: verification?.status ?? 'unverified',
      trialStatus: action.trialStatus ?? 'backlog',
    }
  })
}

function dossiersOf(spec, actions, queue, adoption, evaluation) {
  if (spec.dossiers != null) return spec.dossiers
  return actions.map((action) => buildPreventionDossier({
    action,
    verification: actionVerification(action, spec),
    trial: trialView(queue, action, spec),
    adoption,
    evaluation,
    outcomes: spec.outcomes ?? null,
    names: spec.names,
  }))
}

export function assemblePrevention(input = {}) {
  const spec = input.prevention
  if (spec == null) return null
  const actions = (spec.actions ?? []).map(linkedAction)
  const queue = listQueue({ actions })
  const evaluation = resolveEvaluation(spec)
  const metrics = assemblePreventionMetrics({
    ...spec,
    evaluation: evaluation ?? spec.evaluation,
    asOf: spec.asOf ?? input.asOf,
  })
  const adoption = metrics.find((row) => row.metricId === 'control-adoption') ?? null
  return {
    actions: actions.map((action) => ({
      ...action,
      verification: actionVerification(action, spec),
    })),
    trials: queue,
    evaluations: evaluation,
    metrics,
    dossiers: dossiersOf(spec, actions, queue, adoption, evaluation),
    recommendations: recommendationsOf(spec, actions, queue, adoption),
    dimensions: actions.map((action) => classifyActionDimensions({
      action,
      verification: actionVerification(action, spec),
      adoption,
      outcomes: spec.outcomes ?? null,
    })),
    traces: actions.map((action) => tracePreventiveControl({
      findingId: action.findingId,
      action,
      verification: actionVerification(action, spec),
      laterAttempt: spec.laterAttempts?.[action.actionId],
      adoption,
      effectiveness: spec.outcomes?.effectiveness,
    })),
  }
}
