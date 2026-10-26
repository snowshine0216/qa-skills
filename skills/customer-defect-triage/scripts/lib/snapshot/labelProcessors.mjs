import rosterDocument from '../../../config/live-eligible-roster.json' with { type: 'json' }
import { loadLiveEligibleRoster } from '../owner/liveRoster.mjs'

const roster = loadLiveEligibleRoster(rosterDocument).candidates.filter((person) => person.eligible)
// The live source-policy label vocabulary uses yaoli for the canonical yaolli identity.
const canonicalName = (name) => name === 'yaoli' ? 'yaolli' : name
const processorOf = (label) => {
  if (typeof label !== 'string') return null
  const match = /^([a-z]+)_q[1-4]$/i.exec(label)
  return match ? roster.find((person) => person.candidateName === canonicalName(match[1].toLowerCase())) : null
}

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

const processorValid = (person) => {
  if (!person || typeof person !== 'object'
    || Object.keys(person).toSorted().join(',') !== 'accountId,displayName,labels'
    || typeof person.accountId !== 'string' || typeof person.displayName !== 'string'
    || !Array.isArray(person.labels) || person.labels.length === 0
    || new Set(person.labels).size !== person.labels.length) return false
  return Array.from(person.labels).every((label) => {
    const inferred = processorOf(label)
    return Boolean(inferred && inferred.accountId === person.accountId && inferred.candidateName === person.displayName)
  })
}

export const validLabelProcessors = (value) => Array.isArray(value)
  && Array.from(value).every(processorValid)
  && new Set(value.map((person) => person.accountId)).size === value.length
