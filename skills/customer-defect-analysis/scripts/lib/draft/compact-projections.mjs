import { commentFormat } from './format-adapter.mjs'

export function assertCompactOwnership(markdown, routing) {
  const body = commentFormat(markdown).body('ownership')
  const known = routing.recommendedTeam !== 'unknown'
  if (known && !body.toLowerCase().includes(routing.recommendedTeam.toLowerCase())) {
    throw new Error('compact assessment must include the supported recommended team')
  }
  const ownershipLookup = /\b(?:confirm|identify|find|lookup|look up|check|review)\b[^.!?\n]{0,100}\b(?:owner\w*|team|codeowners)\b/i
  if (!known && !ownershipLookup.test(body)) {
    throw new Error('compact assessment requires a useful ownership lookup')
  }
}
export function assertCompactCodePath(markdown, smokingGun) {
  const view = commentFormat(markdown)
  const body = view.body('code')
  if (smokingGun.status === 'located'
    && ![smokingGun.path, smokingGun.symbol].some((value) => body.includes(value))) {
    throw new Error('compact code-path finding must identify the validated path or symbol')
  }
  if (smokingGun.status === 'unresolved' && body
    && !/\b(?:unresolved|not (?:yet )?(?:located|identified|established)|unverified|unknown)\b/i.test(body)) {
    throw new Error('compact code-path finding must retain the unresolved code-path limit')
  }
}
export function assertUsefulNextCheck(nextChecks) {
  if (!/(?:^|\n)\s*1\.\s+\S.{8,}/.test(String(nextChecks ?? ''))) {
    throw new Error('compact assessment requires a useful next engineering check')
  }
}
export function assertCompactBuilds(markdown, record) {
  const view = commentFormat(markdown)
  const body = view.body('environment').replace(/[*`]/g, '')
  if (record.status === 'unresolved') {
    if (!/\b(?:unknown|unverified|unavailable|not (?:yet )?(?:verified|established))\b/i.test(body)) {
      throw new Error('compact Environment must state the unresolved build limit')
    }
    return
  }
  for (const [label, expected] of [['Library', record.libraryVersion], ['iServer', record.iServerVersion]]) {
    const values = [...body.matchAll(new RegExp(`\\b${label}(?: version| build)?\\s*:\\s*([\\w.-]+)`, 'gi'))]
      .map((match) => match[1])
    if (values.length === 0 || values.some((value) => value !== expected)) {
      throw new Error(`compact Environment ${label} build/version must match validated deployment lineage`)
    }
  }
}

export function compactEnvironmentErrors(body, logins) {
  const urls = [...body.matchAll(/https?:\/\/[^\s<>`\])]+/g)]
    .filter(([url]) => logins.some((row) => row.url === url))
  return logins.flatMap((row) => {
    const candidates = urls.flatMap(([url], index) => url === row.url
      ? [body.slice(urls[index].index, urls[index + 1]?.index ?? body.length)] : [])
    if (!candidates.length) return [`${row.env} Environment URL does not match logins`]
    const matches = candidates.some((block) => {
      const prose = block.replace(/[*`]/g, '')
      const project = prose.match(/\bProject:\s*([^\n|]+)/i)?.[1].trim()
      return project == null ? prose.includes(row.project) : project === row.project
    })
    return matches ? [] : [`${row.env} Environment Project does not match logins`]
  })
}
