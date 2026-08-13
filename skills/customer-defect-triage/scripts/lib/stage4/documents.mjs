const pick = (value, names) => Object.fromEntries(names.map((name) => [name, value?.[name]]))

export const CORPUS_FIELDS = [
  'candidateCommit', 'candidateTree', 'projects', 'candidates', 'jiraAsOf',
  'sourcePolicyVersion', 'redactionProfileVersion', 'generations',
]
export const CORPUS_CANDIDATE_FIELDS = ['candidateName', 'accountId']
export const ROSTER_FIELDS = [
  'candidateCommit', 'candidateTree', 'corpusManifestSha256', 'processorLedgerSha256',
  'approvedBy', 'approvedAt', 'rosterPolicyVersion', 'registrySha256', 'candidates',
  'eligibleAccountIds',
]
export const ROSTER_CANDIDATE_FIELDS = [
  'candidateName', 'accountId', 'mappingEvidenceSha256', 'mappingCaveat', 'eligible',
  'managerRestriction', 'availabilityRestriction', 'effectiveFrom', 'effectiveUntil',
  'team', 'domain',
]
export const ADJUDICATION_FIELDS = [
  'candidateCommit', 'candidateTree', 'corpusManifestSha256', 'processorLedgerSha256',
  'rosterApprovalSha256', 'reductionAt', 'records',
]
export const FROZEN_FIELDS = [
  'candidateCommit', 'candidateTree', 'corpusManifestSha256', 'processorLedgerSha256',
  'rosterApprovalSha256', 'adjudicationManifestSha256', 'evaluationSha256', 'reviewers',
  'samplingMethod', 'holdoutMethod', 'leakageCheckPass', 'datasetVersion', 'contentSha256',
]
export const FROZEN_PAYLOAD_FIELDS = FROZEN_FIELDS.filter((name) =>
  name !== 'evaluationSha256' && name !== 'contentSha256')

export const persistCorpusDocument = (value) => ({
  ...pick(value, CORPUS_FIELDS),
  candidates: (value.candidates ?? []).map((row) => pick(row, CORPUS_CANDIDATE_FIELDS)),
})

export const persistRosterDocument = (value) => ({
  ...pick(value, ROSTER_FIELDS),
  candidates: (value.candidates ?? []).map((row) => pick(row, ROSTER_CANDIDATE_FIELDS)),
})

export const persistAdjudicationDocument = (value) => pick(value, ADJUDICATION_FIELDS)

export const persistFrozenDocument = (value) => pick(value, FROZEN_FIELDS)
