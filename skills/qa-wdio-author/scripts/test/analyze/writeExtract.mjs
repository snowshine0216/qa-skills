import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { e2eSuggestionsExtractPath } from '../../lib/contract/paths.mjs'

export function extractFromContract(contract, skips = []) {
  const cases = Array.isArray(contract?.selected_cases) ? contract.selected_cases : []
  return {
    selected_cases: cases.map(({ purpose, objects }) => ({ purpose, objects })),
    skips,
  }
}

export async function writeExtract(runDir, contract, skips = []) {
  const extract = extractFromContract(contract, skips)
  await writeJsonAtomic(e2eSuggestionsExtractPath(runDir), extract)
  return extract
}
