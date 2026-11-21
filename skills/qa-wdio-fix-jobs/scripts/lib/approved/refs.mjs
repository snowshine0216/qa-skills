// What approved-draft may push to (ADR 0055), pure:
//   fixBranchErrors  the fix branch is exactly areview/<profile>/<tc> (lower-case profile id, one TC segment,
//                    a valid ref name): never m2021, main or any other branch
//   githubRepoOf     owner / repo of a github.com remote URL (ssh or https), else null
//   isPrOfRepo       a pull request URL of exactly that repository (Checkpoint F L11)
export const FIX_BRANCH = /^areview\/[a-z0-9-]+\/[A-Za-z0-9_-]+$/
const GITHUB_REMOTE = /^(?:git@github\.com:|ssh:\/\/git@github\.com\/|https:\/\/github\.com\/)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/

export const fixBranchErrors = (branch) => (FIX_BRANCH.test(String(branch ?? ''))
  ? []
  : [`the fix branch must be areview/<profile>/<tc> (got ${JSON.stringify(branch ?? '')})`])

export const githubRepoOf = (url) => {
  const match = GITHUB_REMOTE.exec(String(url ?? '').trim())
  return match ? { owner: match[1], repo: match[2], slug: `${match[1]}/${match[2]}` } : null
}

/** Is `url` exactly https://github.com/<slug>/pull/<n>? A prefix comparison: no part of the slug is a pattern. */
export const isPrOfRepo = (url, slug) => {
  const prefix = `https://github.com/${slug}/pull/`
  const text = String(url ?? '')
  return text.startsWith(prefix) && /^\d+$/.test(text.slice(prefix.length))
}
