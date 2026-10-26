import sourceDefaults from '../../../config/jira-source.json' with { type: 'json' }
import biDefaults from '../../../config/bi-intake.json' with { type: 'json' }
import rosterDocument from '../../../config/live-eligible-roster.json' with { type: 'json' }
import { loadLiveEligibleRoster } from '../owner/liveRoster.mjs'
import { LIVE_SOURCE_PROJECTS } from '../source-scope.mjs'
import { buildNoProgressCandidateJql } from '../source/noProgressCandidates.mjs'
import { biOpenJql } from '../biIntake/discovery.mjs'
import { quoteJql } from '../jira-source.mjs'

const canonical = (name) => name.toLowerCase() === 'yaoli' ? 'yaolli' : name.toLowerCase()
const withoutOrder = (jql) => jql.replace(/ ORDER BY .*$/i, '')
const unique = (values) => [...new Set(values)].toSorted()
const rosterNames = loadLiveEligibleRoster(rosterDocument).candidates
  .filter((person) => person.eligible).map((person) => person.candidateName)

export const safeJiraOrigin = (value) => {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.origin : null
  } catch { return null }
}

const observedLabels = (rows, name) => rows.flatMap((row) => row.labelProcessors ?? [])
  .filter((person) => canonical(person.displayName) === canonical(name)).flatMap((person) => person.labels)
const labelsFor = (name, rows) => {
  const names = canonical(name) === 'yaolli' ? ['yaolli', 'yaoli'] : [canonical(name)]
  const generated = names.flatMap((prefix) => ['Q1', 'Q2', 'Q3', 'Q4', 'q1', 'q2', 'q3', 'q4']
    .map((quarter) => `${prefix}_${quarter}`))
  return unique([...generated, ...observedLabels(rows, name)])
}
const vocabularyOf = (rows) => unique([
  ...rosterNames, ...rows.flatMap((row) => row.labelProcessors ?? []).map((person) => person.displayName),
].flatMap((name) => labelsFor(name, rows)))

const labelClause = (group, rows) => {
  if (!group) return ''
  const labels = group.groupId === 'unlabelled' ? vocabularyOf(rows) : labelsFor(group.displayName, rows)
  const values = labels.map(quoteJql).join(', ')
  return group.groupId === 'unlabelled'
    ? ` AND (labels IS EMPTY OR labels NOT IN (${values}))` : ` AND labels IN (${values})`
}

// This is deliberately a live source filter, not the retained history/classification result set.
export const buildNoProgressSourceFilter = (snapshot, group, options = {}) => {
  if (group?.groupId === 'unknown') return { kind: 'source-filter', jql: '', jiraUrl: null,
    reason: 'Processor label evidence is unknown in this snapshot; no QE source filter can be inferred.' }
  const sourceConfig = options.sourceConfig ?? { ...sourceDefaults, projects: LIVE_SOURCE_PROJECTS }
  const biPolicy = options.biPolicy ?? biDefaults
  const base = `(${withoutOrder(buildNoProgressCandidateJql(sourceConfig))}) OR (${withoutOrder(biOpenJql(biPolicy, sourceConfig))})`
  const jql = `(${base})${labelClause(group, snapshot.rows)} ORDER BY updated ASC, key ASC`
  const origin = snapshot.rows.map((row) => safeJiraOrigin(row.jiraUrl)).find(Boolean)
    ?? safeJiraOrigin(options.jiraBaseUrl)
  return { kind: 'source-filter', jql, jiraUrl: origin ? `${origin}/issues/?jql=${encodeURIComponent(jql)}` : null,
    reason: origin ? null : 'Jira origin unavailable. Copy the source filter into your trusted Jira site.' }
}
