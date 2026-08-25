import { access, readFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { basename } from 'node:path'

export const QA_PLAN_BASENAME = 'qa_plan_final.md'
export const QA_PLAN_REQUIRED_ERROR = '--qa-plan is required (basename qa_plan_final.md; no default)'
export const QA_PLAN_UNREADABLE_ERROR = '--qa-plan must exist and be readable'

const basenameMismatch = (name) => `--qa-plan basename must be ${QA_PLAN_BASENAME} (got ${name})`

/** Pure: blank path or basename other than qa_plan_final.md. Empty string means ok. */
export function qaPlanBasenameError(path) {
  const trimmed = String(path ?? '').trim()
  if (!trimmed) return QA_PLAN_REQUIRED_ERROR
  const name = basename(trimmed)
  if (name !== QA_PLAN_BASENAME) return basenameMismatch(name)
  return ''
}

const isReadableFile = async (path) => {
  try {
    await access(path, constants.R_OK)
    await readFile(path)
    return true
  } catch {
    return false
  }
}

/** I/O: basename check, then exist + readable. Packed halt strings, not usage 1. */
export async function qaPlanPathErrors(path) {
  const basenameError = qaPlanBasenameError(path)
  if (basenameError) return [basenameError]
  if (!(await isReadableFile(String(path).trim()))) return [QA_PLAN_UNREADABLE_ERROR]
  return []
}
