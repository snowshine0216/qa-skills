// M2: the public calendar response carries each source's identity, coverage and links, not its raw
// evidence body. Bodies (rttEvidence, prEvidence, attributionEvidence, rcaEvidence, …) stay byte-exact
// behind /api/evidence?id=<source>; the envelope names which ones were left out.
const isRecord = value => value != null && typeof value === 'object' && !Array.isArray(value)
const isBody = key => key.endsWith('Evidence')

export function publicSource(source) {
  const envelope = source?.envelope
  if (!isRecord(envelope)) return source
  const omitted = Object.keys(envelope).filter(isBody)
  if (!omitted.length) return source
  const kept = Object.fromEntries(Object.entries(envelope).filter(([key]) => !isBody(key)))
  return { ...source, envelope: { ...kept, omittedBodies: omitted } }
}
