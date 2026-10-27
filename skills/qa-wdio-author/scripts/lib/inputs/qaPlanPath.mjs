import {
  inspectOperatorFile,
  OPERATOR_FILE_MAX_BYTES,
} from './readOperatorFile.mjs'

export const QA_PLAN_BASENAME = 'qa_plan_final.md'
export const QA_PLAN_REQUIRED_ERROR = '--qa-plan is required (no default)'
export const QA_PLAN_UNREADABLE_ERROR = '--qa-plan must exist and be readable'
export const QA_PLAN_OVERSIZE_ERROR = '--qa-plan exceeds the size limit'
export const QA_PLAN_MAX_BYTES = OPERATOR_FILE_MAX_BYTES

/** Pure: require an explicit source path; filenames carry no producer contract. */
export function qaPlanBasenameError(path) {
  return String(path ?? '').trim() ? '' : QA_PLAN_REQUIRED_ERROR
}

/** I/O: Explicit path, then regular file within size cap. Packed halt strings, not usage 1. */
export async function qaPlanPathErrors(path, { maxBytes = QA_PLAN_MAX_BYTES } = {}) {
  const basenameError = qaPlanBasenameError(path)
  if (basenameError) return [basenameError]
  const inspected = await inspectOperatorFile(String(path).trim(), { maxBytes })
  if (inspected.ok) return []
  if (inspected.reason === 'oversize') return [QA_PLAN_OVERSIZE_ERROR]
  return [QA_PLAN_UNREADABLE_ERROR]
}
