import { digestOf } from '../delivery/digest.mjs'
import { approveAction } from './approval.mjs'

const materialBody = (value) => ({
  actionType: value?.actionType,
  supportedGap: value?.supportedGap,
  hypothesis: value?.hypothesis,
  scope: value?.scope,
})

export function isMaterialScopeChange(previous, next) {
  const resolved = { ...previous, ...next }
  return digestOf(materialBody(previous)) !== digestOf(materialBody(resolved))
}

const pick = (revision, action, key) =>
  revision[key] !== undefined ? revision[key] : action[key]

const revisionProposal = (action, revision) => ({
  proposalId: revision.proposalId ?? action.proposalId ?? action.actionId,
  version: revision.version,
  digest: revision.digest,
  evidenceDigest: pick(revision, action, 'evidenceDigest'),
  actionType: pick(revision, action, 'actionType'),
  supportedGap: pick(revision, action, 'supportedGap'),
  hypothesis: pick(revision, action, 'hypothesis'),
  scope: pick(revision, action, 'scope'),
  intendedCheck: pick(revision, action, 'intendedCheck'),
  owner: pick(revision, action, 'owner'),
})

const previousVersionOf = (action) => {
  const { history: _history, ...previousVersion } = action
  return previousVersion
}

const applyRevision = (action, revision, extra = {}) => {
  const priorHistory = Array.isArray(action.history) ? action.history : []
  return {
    revised: true,
    action: {
      ...action,
      version: pick(revision, action, 'version'),
      digest: pick(revision, action, 'digest'),
      evidenceDigest: pick(revision, action, 'evidenceDigest'),
      actionType: pick(revision, action, 'actionType'),
      supportedGap: pick(revision, action, 'supportedGap'),
      hypothesis: pick(revision, action, 'hypothesis'),
      scope: pick(revision, action, 'scope'),
      intendedCheck: pick(revision, action, 'intendedCheck'),
      state: 'revised',
      trialStatus: action.trialStatus,
      ...extra,
      history: [...priorHistory, previousVersionOf(action)],
    },
  }
}

export function reviseAction({ action, revision = {}, approval } = {}) {
  if (!isMaterialScopeChange(action, revision)) return applyRevision(action, revision)
  const approved = approveAction({ proposal: revisionProposal(action, revision), approval })
  if (!approved.approved) return { revised: false, reason: 'renewed-approval-required' }
  return applyRevision(action, revision, { approval: approved.action.approval })
}
