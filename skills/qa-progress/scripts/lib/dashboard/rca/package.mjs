import { verifiedBytes } from '../source.mjs'
import { assertSafeContent } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'
export function candidatePackage(root, reference) {
  const value = JSON.parse(verifiedBytes(root, reference).toString('utf8'))
  if (value.schema !== 'qa-progress-source-package/v1' || !Array.isArray(value.search)) throw new Error('INVALID_SOURCE_PACKAGE')
  // Only the existing pagination cursor slot is exempt from credential-key validation.
  const checked = { ...value, search: value.search.map(entry => ({ ...entry,
    pages: entry.pages.map(({ token, ...page }) => ({ ...page, pageCursor: token })) })) }
  assertSafeContent(checked)
  return value
}
