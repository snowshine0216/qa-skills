// Pure: which release branch a check is about. Branches differ per env
// (mainline m2021, release branches such as m2612), so nothing assumes one.
import { branchFromTag } from './images.mjs'

// Used only when neither --branch nor the target names a branch.
export const DEFAULT_BRANCH = 'm2021'

const PREFERRED_IMAGES = Object.freeze(['iserver', 'web-dossier', 'biweb'])

// Image name -> tag map -> branch prefix of a product image tag (m2612-.-...).
export function branchFromImages(images) {
  const entries = Object.entries(images ?? {})
  const ordered = [
    ...PREFERRED_IMAGES.filter((name) => images?.[name]).map((name) => images[name]),
    ...entries.map(([, tag]) => tag),
  ]
  return ordered.map(branchFromTag).find(Boolean) ?? null
}

export function resolveBranch(explicit, detected) {
  if (explicit) return { branch: explicit, source: 'flag' }
  if (detected) return { branch: detected, source: 'target' }
  return { branch: DEFAULT_BRANCH, source: 'default' }
}

const WARNINGS = Object.freeze({
  target: (base, branch) => `PR merged into ${base}, but the target runs ${branch}; a fix on another branch reaches it only by a cherry-pick`,
  flag: (base, branch) => `PR merged into ${base}, but the check used --branch ${branch}`,
  default: (base, branch) => `PR merged into ${base}, but the check used ${branch} (default); pass --branch ${base} if the target runs ${base}`,
})

// A PR merged into another branch than the one checked (null when they agree,
// or when it merged into the one base its repository always uses).
export function baseRefWarning(baseRef, { branch, source }, expectedBase = null) {
  if (!baseRef || baseRef === branch || baseRef === expectedBase) return null
  return WARNINGS[source](baseRef, branch)
}
