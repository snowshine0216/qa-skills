import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { contractDraftPath, contractPath } from '../contract/paths.mjs'
import { validateContract } from '../contract/validate.mjs'

export async function promoteDraft({ runDir, feature }) {
  const draft = await readJson(contractDraftPath(runDir), null)
  const result = validateContract(draft, { feature })
  if (!result.ok) return result
  await writeJsonAtomic(contractPath(runDir), result.value)
  return result
}
