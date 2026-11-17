// Pure: refs that may appear in a `gh api .../compare/<base>...<head>` path.
// Only commit SHAs and the RRE route's `v<digits and dots>` tags are accepted,
// so no deployed value can reshape the API path or query.

const COMMIT_SHA = /^[0-9a-f]{7,40}$/
const VERSION_TAG = /^v\d+(?:\.\d+)*$/

export const isCommitSha = (ref) => typeof ref === 'string' && COMMIT_SHA.test(ref)

export const isCompareRef = (ref) => isCommitSha(ref) || (typeof ref === 'string' && VERSION_TAG.test(ref))

// Reason a merge SHA / deployed ref pair cannot be compared, or null.
export function refProblem(mergeSha, deployed) {
  if (!isCommitSha(mergeSha)) return `merge SHA "${mergeSha}" is not a commit SHA`
  if (!isCompareRef(deployed)) return `deployed ref "${deployed}" is neither a commit SHA nor a v<version> tag`
  return null
}
