import { readJson } from '../../../../../lib/json-io.mjs'
import { writeAutomationSpecs } from '../../../../../lib/qa-plans/automation/writeSpecs.mjs'
import { e2eSuggestionsExtractPath } from '../contract/paths.mjs'

export async function writeQaRunSpecs({ runDir, task, contract, evaluation }) {
  if (!task.qa_run || !evaluation.ok) return evaluation
  try {
    const extract = await readJson(e2eSuggestionsExtractPath(runDir), null)
    const sourceCases = extract?.selected_cases ?? []
    if (!sourceCases.length) throw new Error('approved source cases are missing')
    const updates = sourceCases.map(({ source_case: source }) => {
      const matches = contract.selected_cases.filter(item => item.id === source?.id)
      if (matches.length !== 1) throw new Error(`ambiguous authored case ${source?.id}`)
      return { case: source.id, spec: matches[0].spec_path }
    })
    if (updates.length !== contract.selected_cases.length) {
      throw new Error('authored cases must match approved source cases')
    }
    await writeAutomationSpecs({ runDir: task.qa_run, feature: task.feature, updates })
    return evaluation
  } catch (error) {
    return { ok: false, errors: [...evaluation.errors, `Spec writeback: ${error.message}`] }
  }
}
