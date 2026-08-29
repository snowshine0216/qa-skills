import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { contractDraftPath, contractPath, e2eSuggestionsExtractPath } from '../contract/paths.mjs'
import { matchSelectedCases } from '../inputs/e2eSuggestions.mjs'
import { validateContract } from '../contract/validate.mjs'

export async function promoteDraft({ runDir, feature }) {
  const draft = await readJson(contractDraftPath(runDir), null)
  const result = validateContract(draft, { feature })
  if (!result.ok) return result
  const extract = await readJson(e2eSuggestionsExtractPath(runDir), null)
  const matched = matchSelectedCases(extract, result.value.selected_cases)
  if (!matched.ok) return matched
  await writeJsonAtomic(contractPath(runDir), result.value)
  return result
}
