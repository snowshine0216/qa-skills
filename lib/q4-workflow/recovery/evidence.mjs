import { createEvidenceReader, inspectEvidence } from '../review/integrity.mjs'

export async function inspectImportEvidence(snapshot, reader = createEvidenceReader()) {
  const checkedReader = async reference => {
    const receipt = await reader(reference)
    if (receipt?.status === 'unsafe-path' || receipt?.unsafe === true) throw new Error('UNSAFE_EVIDENCE')
    return receipt
  }
  return inspectEvidence(snapshot, checkedReader)
}
