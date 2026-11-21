// Pure: refs that may appear in a `gh api .../compare/<base>...<head>` path.
// Only commit SHAs, the RRE route's `v<digits and dots>` tags, and devops
// installation snapshot tags (`<version>_installation_start`) are accepted, so
// no deployed value can reshape the API path or query.

const COMMIT_SHA = /^[0-9a-f]{7,40}$/
const VERSION_TAG = /^v\d+(?:\.\d+)*$/
const INSTALL_TAG = /^\d+(?:\.\d+)+_installation_start$/

export const isCommitSha = (ref) => typeof ref === 'string' && COMMIT_SHA.test(ref)

export const isCompareRef = (ref) => isCommitSha(ref)
  || (typeof ref === 'string' && (VERSION_TAG.test(ref) || INSTALL_TAG.test(ref)))

// Reason a merge SHA / deployed ref pair cannot be compared, or null.
export function refProblem(mergeSha, deployed) {
  if (!isCommitSha(mergeSha)) return `merge SHA "${mergeSha}" is not a commit SHA`
  if (!isCompareRef(deployed)) return `deployed ref "${deployed}" is not a commit SHA, a v<version> tag, or a <version>_installation_start tag`
  return null
}
