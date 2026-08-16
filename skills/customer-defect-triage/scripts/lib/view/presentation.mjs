import { adfToText } from '../../../../../lib/jira/adf.mjs'
import { PROJECT_KEYS } from '../rollout/constants.mjs'

const walk = (node, visit) => {
  if (!node || typeof node !== 'object') return
  visit(node)
  for (const child of node.content ?? []) walk(child, visit)
}

export const mentionDisplayNames = (adf) => {
  const names = []
  walk(adf, (node) => {
    if (node.type !== 'mention') return
    const label = String(node.attrs?.text ?? '').replace(/^@/, '').trim()
    if (label) names.push(label)
  })
  return Object.freeze([...new Set(names)])
}

const isAdf = (value) => Boolean(
  value && typeof value === 'object' && !Array.isArray(value) && value.type === 'doc',
)

const fromAdf = (value) => {
  const text = adfToText(value).replace(/\s+/g, ' ').trim()
  return text || null
}

export const affectedCustomersText = (value) => {
  if (value == null || value === '') return null
  if (typeof value === 'string') return value
  if (isAdf(value)) return fromAdf(value)
  if (Array.isArray(value)) {
    const parts = value.map((item) => {
      if (typeof item === 'string') return item
      return item?.value ?? item?.name ?? item?.label ?? null
    }).filter(Boolean)
    return parts.length ? parts.join(', ') : null
  }
  return value.value ?? value.name ?? value.label ?? null
}

export const latestStatusText = (value) => {
  if (value == null || value === '') return null
  if (typeof value === 'string') return value
  if (isAdf(value)) return fromAdf(value)
  return value.value ?? value.name ?? null
}

export const keyTrail = ({ originIssueKey, currentIssueKey }) => {
  const origin = originIssueKey ?? currentIssueKey
  const current = currentIssueKey ?? originIssueKey
  if (!origin || !current || origin === current) return current ?? origin ?? null
  return `${origin} → ${current}`
}

export const movedOutOfScope = (projectKey) =>
  Boolean(projectKey) && !PROJECT_KEYS.includes(projectKey)

export const assigneePresentation = ({ accountId, displayName, identityNames }) => {
  if (!accountId) return null
  return Object.freeze({
    accountId,
    displayName: displayName ?? identityNames?.[accountId] ?? null,
  })
}
