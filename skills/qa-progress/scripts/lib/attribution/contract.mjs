// Supplied attribution judgments are validated and transported, never inferred.
const DISCOVERY_MODES = ['human', 'ai', 'joint', 'customer', 'unknown']
const FILING_MODES = ['human', 'ai', 'joint', 'unknown']
const ASSISTANCE_MODES = ['human', 'ai', 'joint', 'none', 'unknown']
const PERSON_BASES = ['substantive-activity', 'explicit-delegation', 'issue-author', 'pr-author', 'label', 'bot-identity',
  'mention', 'assignment']
const DISPOSITIONS = ['confirmed-new', 'duplicate', 'rejected', 'already-known', 'uncertain-duplicate']
const ATTRIBUTION_KEYS = ['type', 'findingId', 'issue', 'disposition', 'duplicateOf', 'discovery', 'filing', 'assistance', 'provenance']

const isText = value => typeof value === 'string' && value.trim() !== ''
const isInstantOrUnknown = value => value === null || (isText(value) && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value)))
const invalid = () => { throw new Error('INVALID_RECORD') }

const validPerson = person => isText(person?.accountId) && PERSON_BASES.includes(person.basis)
const validAxis = (axis, modes) => modes.includes(axis?.mode) && Array.isArray(axis.people) && axis.people.every(validPerson) &&
  isInstantOrUnknown(axis.date)

function validProvenance(provenance) {
  if (provenance?.kind === 'source-backed') return isText(provenance.sourceRef)
  return provenance?.kind === 'attested' && isText(provenance.attestation?.attestedBy) && isText(provenance.attestation?.statement)
}

export function assertAttribution(record) {
  if (Object.keys(record).some(key => !ATTRIBUTION_KEYS.includes(key))) invalid()
  if (!isText(record.findingId) || !isText(record.issue?.issueId) || !isText(record.issue?.key)) invalid()
  if (!DISPOSITIONS.includes(record.disposition) || !validProvenance(record.provenance)) invalid()
  if (!validAxis(record.discovery, DISCOVERY_MODES) || !validAxis(record.filing, FILING_MODES) ||
    !validAxis(record.assistance, ASSISTANCE_MODES)) invalid()
  return record
}
