// PURE: owner/repo from github_diff_* PR narrative.
const OWNER_REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const URL_REPO = /https:\/\/github\.com\/([^/\s]+)\/([^/\s]+)(?:\/pull\/(\d+))?/gi

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function isOwnerRepo(value) {
  const text = String(value ?? '').trim()
  return OWNER_REPO.test(text) && text !== '—'
}

function sectionForChange(text, changeId) {
  const heading = new RegExp(`^##\\s+${escapeRegex(changeId)}\\s*$`, 'm')
  const start = text.search(heading)
  if (start < 0) return ''
  const rest = text.slice(start)
  const next = rest.slice(1).search(/\n##\s+/)
  return next >= 0 ? rest.slice(0, next + 1) : rest
}

function repoFromUrl(text, changeId) {
  const pr = String(changeId ?? '').match(/(\d+)\s*$/)?.[1]
  const pattern = new RegExp(URL_REPO.source, 'gi')
  for (const match of String(text ?? '').matchAll(pattern)) {
    if (!pr || match[3] === pr) return `${match[1]}/${match[2]}`
  }
  return ''
}

export function repoForChangeId(githubDiffText, changeId) {
  const text = String(githubDiffText ?? '')
  const section = sectionForChange(text, changeId)
  const listed = section.match(/^- Repository:\s*(\S+)/m)?.[1]
  if (isOwnerRepo(listed)) return listed
  return repoFromUrl(section || text, changeId)
}
