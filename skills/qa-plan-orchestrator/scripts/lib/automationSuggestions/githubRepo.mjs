// Pure scoped repository identity; conflicting candidates are not provenance.
const OWNER_REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const recognizedPrHeading = match => [2,3].includes(match[1].length) && /^PR-\d+(?:\s*(?:—|–|-)\s+.*)?$/.test(match[2])
const escape = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function matchingSections(text, changeId) {
  const headings = [...String(text ?? '').matchAll(/^(#{1,6})\s+(.+)$/gm)]
  return headings.filter(match => new RegExp(`^${escape(changeId)}(?:\\s*(?:—|–|-)\\s+.*)?$`).test(match[2]) && [2,3].includes(match[1].length)).map(match => {
    const next = headings.find(other => other.index > match.index && (other[1].length <= match[1].length || recognizedPrHeading(other)))
    return String(text).slice(match.index, next?.index ?? String(text).length)
  })
}
export function repoForChangeId(githubDiffText, changeId) {
  const candidates = matchingSections(githubDiffText, changeId).flatMap(section => {
    const heading = section.split('\n')[0].match(/\s[—–-]\s+([^,\s]+)/)?.[1]
    const listed = [...section.matchAll(/^- Repository:\s*(\S+)/gm)].map(match => match[1])
    const pr = String(changeId).match(/(\d+)$/)?.[1]
    const urls = [...section.matchAll(/https:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)/g)].filter(match => match[3] === pr).map(match => `${match[1]}/${match[2]}`)
    return [heading,...listed,...urls].filter(value => value && OWNER_REPO.test(value))
  })
  const repos = [...new Set(candidates)]
  return repos.length === 1 ? repos[0] : ''
}
