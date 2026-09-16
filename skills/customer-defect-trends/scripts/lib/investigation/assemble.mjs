import { twoByTwo, twoFactorInteraction } from '../analytics/contrasts.mjs'
import { selectEligibleContrastUnits } from '../analytics/eligibility.mjs'
import { describeTwoByTwo, describeTwoFactor } from '../analytics/findings.mjs'
import { fitDriverModel } from '../analytics/models.mjs'
import { summarizeBatch } from './batch.mjs'
import { buildFindingsEnvelope } from './findingsEnvelope.mjs'
import { freezeRegistry, gateHypothesis } from './hypotheses.mjs'
import { classifyDriverClaim } from './proof.mjs'
import { buildSourceObservation } from './observations.mjs'

const asOutcomeFlag = (value) => value === true || value === 'escape'

const knownFactor = (value) => value === true || value === false
const knownOutcomeFlag = (value) => (
  value === true || value === false || value === 'escape' || value === 'no-known-escape'
)

export function eligibleContrastRows(eligibility) {
  return (eligibility?.eligible ?? [])
    .filter((row) => knownFactor(row.factor) && knownOutcomeFlag(row.outcome))
    .map((row) => ({
      id: row.id,
      factor: row.factor === true,
      outcome: asOutcomeFlag(row.outcome),
    }))
}

export function resolveContrastInput(input, timing = {}) {
  if (input.eligibility == null) {
    return {
      eligibility: null,
      contrastRows: input.contrastRows,
      contrastRowsTwoFactor: input.contrastRowsTwoFactor,
    }
  }
  const eligibility = selectEligibleContrastUnits({
    windowDays: timing.windowDays,
    asOf: timing.asOf,
    cutoffAt: timing.cutoffAt,
    proofCoverage: input.proofCoverage,
    ...input.eligibility,
  })
  return {
    eligibility,
    contrastRows: eligibleContrastRows(eligibility),
    contrastRowsTwoFactor: input.contrastRowsTwoFactor,
  }
}

export function assembleContrasts({ contrastRows, contrastRowsTwoFactor } = {}) {
  const contrasts = {}
  if (contrastRows != null) contrasts.twoByTwo = twoByTwo({ rows: contrastRows })
  if (contrastRowsTwoFactor != null) {
    contrasts.twoFactor = twoFactorInteraction({ rows: contrastRowsTwoFactor })
  }
  return contrasts
}

export function assembleFindings({ contrastRows, contrastRowsTwoFactor, interval } = {}) {
  const findings = {}
  if (contrastRows != null) findings.twoByTwo = describeTwoByTwo({ rows: contrastRows, interval })
  if (contrastRowsTwoFactor != null) {
    findings.twoFactor = describeTwoFactor({ rows: contrastRowsTwoFactor, interval })
  }
  return findings
}

function hypothesesOf(spec) {
  if (spec == null) return null
  const frozen = freezeRegistry(spec)
  if (Array.isArray(spec.gates)) {
    return { ...frozen, gates: spec.gates.map((row) => gateHypothesis(row)) }
  }
  if (spec.hypothesisId != null) return { ...frozen, gate: gateHypothesis(spec) }
  return frozen
}

const identityOf = (row) => ({
  caseKey: row.caseKey ?? row.ledger?.caseKey ?? null,
  familyId: row.familyId ?? row.finding?.familyId ?? null,
})

export function claimsOf(input, findings) {
  const ledgers = input.investigation?.ledgers
  if (!Array.isArray(ledgers)) return null
  return ledgers.map((row) => ({
    ...classifyDriverClaim({
      finding: row.finding ?? findings.twoByTwo,
      ledger: row.ledger ?? row,
      linkedChanges: row.linkedChanges,
      cdaReuse: row.cdaReuse,
      applicabilityEvidence: row.applicabilityEvidence,
    }),
    ...identityOf(row),
  }))
}

function dossierFor(claim, dossiers) {
  if (claim.familyId == null) return null
  const matches = dossiers.filter((row) => row?.familyId === claim.familyId)
  if (matches.length > 1) throw new Error(`mechanism-dossier-ambiguous:${claim.familyId}`)
  return matches[0] ?? null
}

function mechanismsWithDossiers(claims, dossiers) {
  return (claims ?? []).map((claim) => {
    const identity = claim.caseKey ?? claim.familyId
    if (identity == null) throw new Error('mechanism-identity-required')
    return { ...claim, dossier: dossierFor(claim, dossiers) }
  })
}

const mechanismFindingId = (row) => `${row.claimKind}:${row.caseKey ?? row.familyId}`

export function caseMechanismsOf({ claims, dossiers } = {}) {
  return mechanismsWithDossiers(
    Array.isArray(claims) ? claims : [],
    Array.isArray(dossiers) ? dossiers : [],
  ).map((row) => ({ ...row, findingId: mechanismFindingId(row) }))
}

export function buildAnalyticsFindingsEnvelope({
  sourceObservation,
  findings,
  hypothesisTables,
  claims,
  dossiers,
} = {}) {
  const classifiedMechanisms = caseMechanismsOf({ claims, dossiers })
  const envelope = buildFindingsEnvelope({
    sourceObservation,
    findings,
    hypothesisTables,
    classifiedMechanisms,
  })
  return {
    ...envelope,
    caseMechanisms: envelope.caseMechanisms.map((row) => ({
      ...row,
      findingId: mechanismFindingId(row),
    })),
  }
}

function batchOf(input) {
  const batch = input.investigation?.batch
  return batch == null ? null : summarizeBatch(batch)
}

export function assembleInvestigation(input, { findings, eligibility } = {}) {
  return {
    hypotheses: hypothesesOf(input.hypotheses),
    findings,
    eligibility,
    batch: batchOf(input),
    claims: claimsOf(input, findings ?? {}),
    models: fitDriverModel(input.modelInput),
    dossiers: input.investigation?.dossiers ?? null,
    sourceObservation: buildSourceObservation(input.investigation?.sourceObservation),
  }
}

export function assembleDriverAnalytics(input, timing) {
  const contrastInput = resolveContrastInput(input, timing)
  const findings = assembleFindings({ ...contrastInput, interval: input.interval })
  return {
    contrasts: assembleContrasts(contrastInput),
    findings,
    investigation: assembleInvestigation(input, {
      findings,
      eligibility: contrastInput.eligibility,
    }),
  }
}
