import rosterDocument from '../../../config/live-eligible-roster.json' with { type: 'json' }
import { loadLiveEligibleRoster } from '../owner/liveRoster.mjs'

const roster = loadLiveEligibleRoster(rosterDocument).candidates.filter((person) => person.eligible)
// The live source-policy label vocabulary uses yaoli for the canonical yaolli identity.
const canonicalName = (name) => name === 'yaoli' ? 'yaolli' : name
const labelNameOf = (label) => {
  if (typeof label !== 'string') return null
  const match = /^([a-z]+)_q[1-4]$/i.exec(label)
  return match?.[0] === label ? canonicalName(match[1].toLowerCase()) : null
}
const processorOf = (label) => roster.find((person) => person.candidateName === labelNameOf(label))

export const labelProcessorsOf = (labels) => {
  const names = [...new Set(Array.isArray(labels) ? labels : [])]
  const recognized = names.map((label) => ({ label, person: processorOf(label) }))
    .filter(({ person }) => person)
  const ids = [...new Set(recognized.map(({ person }) => person.accountId))]
  return ids.map((accountId) => {
    const matches = recognized.filter(({ person }) => person.accountId === accountId)
    return { accountId, displayName: matches[0].person.candidateName,
      labels: matches.map(({ label }) => label) }
  })
}

// Retained identities are captured evidence; only creation consults today's roster.
const exactProcessorShape = (person) => person && typeof person === 'object'
  && !Array.isArray(person) && Reflect.ownKeys(person).length === 3
  && ['accountId', 'displayName', 'labels'].every((key) => Object.hasOwn(person, key))
const meaningfulAccountId = (value) => typeof value === 'string' && value.length > 0
  && !/[\s\p{Cc}\p{Cf}]/u.test(value)
const canonicalDisplayName = (value) => typeof value === 'string'
  && /^[a-z]+$/.test(value) && !/\s/.test(value) && canonicalName(value) === value
const exactArray = (value) => Array.isArray(value)
  && Reflect.ownKeys(value).length === value.length + 1

const processorValid = (person) => Boolean(exactProcessorShape(person)
  && meaningfulAccountId(person.accountId) && canonicalDisplayName(person.displayName)
  && exactArray(person.labels) && person.labels.length > 0
  && new Set(person.labels).size === person.labels.length
  && Array.from(person.labels).every((label) => labelNameOf(label) === person.displayName))

export const validLabelProcessors = (value) => exactArray(value)
  && Array.from(value).every(processorValid)
  && new Set(value.map((person) => person.accountId)).size === value.length
