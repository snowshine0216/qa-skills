import { basename } from 'node:path'
import { INTRODUCTION_SCHEMA_VERSION } from './schema.mjs'

const KEY_PATTERN = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/
const UNRESOLVED_GIST = 'Need more evidence to match a Feature.'

const stubDraftFor = (key, release) => ({
  schemaVersion: INTRODUCTION_SCHEMA_VERSION,
  key,
  release,
  introducedByFeature: null,
  decision: 'unresolved',
  gist: UNRESOLVED_GIST,
})

const parseKeysBlock = (text) => {
  const match = String(text ?? '').match(/## Keys\n(\[[\s\S]*?\])\n/)
  if (!match) return []
  try {
    const parsed = JSON.parse(match[1])
    return Array.isArray(parsed) && parsed.every((key) => typeof key === 'string') ? parsed : []
  } catch {
    return []
  }
}

const keysFromSources = (text) => {
  const matches = String(text ?? '').matchAll(/"key"\s*:\s*"([A-Z][A-Z0-9]+-[A-Z0-9]+)"/g)
  return [...new Set([...matches].map((match) => match[1]))]
}

export function keysFromDraftTask(taskText) {
  const fromBlock = parseKeysBlock(taskText)
  return fromBlock.length > 0 ? fromBlock : keysFromSources(taskText)
}

const parseRelease = (text) => {
  const match = String(text ?? '').match(/## Release\n([^\n]+)/)
  const token = match?.[1]?.trim()
  return token || '25.12'
}

export function stubIntroductionDraft(filePath, taskText = '') {
  const fromTask = keysFromDraftTask(taskText)
  const name = basename(filePath, '.json')
  const fallback = KEY_PATTERN.test(name) ? [name] : []
  const keys = fromTask.length > 0 ? fromTask : fallback
  const release = parseRelease(taskText)
  return `${JSON.stringify(keys.map((key) => stubDraftFor(key, release)), null, 2)}\n`
}

const taskTitle = (keyList) => (
  keyList.length === 1
    ? `# Introduction draft for ${keyList[0]}`
    : `# Introduction drafts for ${keyList.length} keys`
)

const taskPreamble = (keyList) => [
  taskTitle(keyList),
  '',
  'Input is already sanitized. Draft which Feature in this release introduced each customer defect C (or not-in-cohort / unresolved).',
  'Never persist a Trends record. Never invent customer names, INC/SN ids, or credentials.',
  'Never overwrite rcaClass. Never call Jira. Never auto-accept.',
]

export function buildIntroductionDraftTask({
  keys,
  release,
  features,
  prs,
} = {}) {
  const items = keys ?? []
  const keyList = items.map((item) => item.key)
  const lines = [
    ...taskPreamble(keyList),
    '',
    '## Keys',
    JSON.stringify(keyList),
    '',
    '## Release',
    release,
    '',
    '## Sanitized sources',
    JSON.stringify(items, null, 2),
    '',
    '## Features',
    JSON.stringify(features ?? [], null, 2),
  ]
  if (prs != null) {
    lines.push('', '## Pull requests', JSON.stringify(prs, null, 2))
  }
  lines.push(
    '',
    '## Output JSON',
    `schemaVersion ${INTRODUCTION_SCHEMA_VERSION}; key; release; introducedByFeature; decision; gist; source.`,
    'Write a JSON array of those objects, one per key, to the output file. Do not write records/.',
    'decision is in-cohort, not-in-cohort, or unresolved. introducedByFeature is a Feature key only when in-cohort, otherwise null.',
    'source is null or { kind, id, release }. If source is already set, do not invent a different this-release Feature; use not-in-cohort unless source.id is in ## Features.',
    'Do not stamp cohorts/<release>/introductions/. Automatic acceptance stays off.',
  )
  return lines.join('\n')
}
