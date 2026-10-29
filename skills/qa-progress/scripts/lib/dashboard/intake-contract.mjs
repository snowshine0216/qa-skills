const fail = () => { throw new Error('INVALID_PROJECTION_SHAPE') }
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const scalar = value => value == null || ['string', 'number', 'boolean'].includes(typeof value)
const text = value => value == null || typeof value === 'string'
function requireRecord(value) { if (!record(value)) fail() }
function fields(value, names, predicate = text) {
  for (const name of names) if (!predicate(value[name])) fail()
}
function optionalRecord(value, validate = () => {}) {
  if (value == null) return
  requireRecord(value); validate(value)
}
function list(value, validate) {
  if (value == null) return
  if (!Array.isArray(value)) fail()
  for (const item of value) validate(item)
}
function stringMember(value) { if (typeof value !== 'string') fail() }
function reference(value) {
  requireRecord(value)
  stringMember(value.path); stringMember(value.sha256)
}
function gap(value) {
  if (typeof value === 'string') return
  requireRecord(value)
  fields(value, ['sourceId', 'code', 'message', 'action', 'key', 'sourcePath'])
  list(value.keys, stringMember); list(value.sourceRefs, stringMember)
}
function candidate(value) {
  requireRecord(value)
  fields(value, ['id', 'technicalAssessment', 'reasonCategory', 'humanVerdict', 'verdict', 'jira'], scalar)
}
function view(value) {
  requireRecord(value)
  fields(value, ['key', 'sourceRef', 'sha256'])
  optionalRecord(value.summary, summary => optionalRecord(summary.tc))
  optionalRecord(value.tc)
  list(value.candidates, candidate)
}
function dossier(value) {
  if (typeof value === 'string') return
  requireRecord(value); fields(value, ['sourceRef'])
}
function lineage(value) {
  requireRecord(value)
  fields(value, ['id', 'executionId', 'relation'])
  fields(value, ['summaryConflict', 'conflict'], item => item == null || typeof item === 'boolean')
  list(value.views, view); list(value.retestDossiers, dossier)
}
function streamModel(value) {
  requireRecord(value); stringMember(value.id)
  fields(value, ['handled', 'succeeded', 'failed', 'blocked', 'quality'], scalar)
  list(value.executions, lineage)
}
function metadata(value) {
  requireRecord(value)
  fields(value, ['provider', 'repository', 'repo', 'logicalId', 'url'])
  fields(value, ['issueId', 'prNumber', 'number'], item => item == null || ['string', 'number'].includes(typeof item))
  fields(value, ['feature', 'parent', 'created', 'createdAt', 'discoveredAt', 'startedAt', 'verifiedAt', 'verificationAt',
    'resolvedAt', 'candidateTechnicalAssessment', 'humanVerdict', 'linkageConfidence', 'author', 'aiAttribution'], scalar)
  list(value.labels, stringMember)
  optionalRecord(value.assistance, assistance => fields(assistance, ['state'], scalar))
  list(value.candidateEvidence, candidate)
  optionalRecord(value.lineage, lineage)
}
const queryOnly = ['revisions', 'aliases', 'revisionStatus', 'identityStatus', 'intakeSourceId', 'sourceSha256']
const recomputed = ['labelObservations', 'automationIdentity', 'automationKind', 'classificationBasis']
export function inputItem(value) {
  if (!record(value)) throw new Error('INVALID_ITEM')
  for (const name of ['id', 'key', 'kind', 'stream']) {
    if (value[name] != null && typeof value[name] !== 'string') throw new Error('INVALID_ITEM')
  }
  if (queryOnly.some(name => Object.hasOwn(value, name))) fail()
  fields(value, ['title', 'sourceId', 'sourceRef', 'sourcePath', 'eventTime', 'time', 'observedAt', 'outcome', 'state', 'reason', 'note', 'code'])
  optionalRecord(value.metadata, metadata)
  metadata(value)
  return Object.fromEntries(Object.entries(value).filter(([name]) => !recomputed.includes(name)))
}
export function assertInputEnvelope(value) {
  requireRecord(value)
  fields(value, ['schema', 'sourceRef', 'observedAt', 'observedDate', 'generatedAt'])
  list(value.gaps, gap); list(value.streams, streamModel); list(value.inputs, reference)
  for (const name of ['window', 'coverage', 'sources']) {
    if (value[name] != null && !record(value[name]) && !(name !== 'window' && Array.isArray(value[name]))) fail()
  }
}
export function assertSourceEnvelope(source) {
  requireRecord(source)
  fields(source, ['id', 'type', 'path', 'sha256', 'observedAt'])
  list(source.downloads, reference)
}
export function validatedInput(data) {
  assertInputEnvelope(data)
  return ['items', 'knownItems', 'observations'].reduce((result, name) => {
    if (data[name] == null) return result
    if (!Array.isArray(data[name])) fail()
    return { ...result, [name]: data[name].map(inputItem) }
  }, { ...data })
}
function labelObservation(value) {
  requireRecord(value); stringMember(value.label); stringMember(value.observedAt)
  fields(value, ['sourceId', 'sourceRef', 'sourceSha256', 'qualifier'])
  fields(value, ['feature', 'humanVerdict', 'linkageConfidence'], scalar)
}
export function assertProjection(projection) {
  assertInputEnvelope(projection)
  if (!Array.isArray(projection.items)) throw new Error('ITEMS_REQUIRED')
  for (const item of projection.items) {
    requireRecord(item)
    optionalRecord(item.metadata, metadata)
    list(item.labelObservations, labelObservation)
    optionalRecord(item.automationIdentity, identity => fields(identity, ['provider', 'repository', 'number']))
    fields(item, ['automationKind', 'classificationBasis'])
  }
  return projection
}
