import { basename } from 'node:path'
import { DRAFT_SCHEMA_VERSION } from './draftSchema.mjs'

const KEY_PATTERN = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/

const stubDraftFor = (key) => ({
  schemaVersion: DRAFT_SCHEMA_VERSION,
  key,
  deliverySurface: ['Library-Report'],
  capability: ['export'],
  rcaClass: 'missed-test',
  rcaGist: 'Coverage missed the export filter.',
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

export function stubOverlayDraft(filePath, taskText = '') {
  const fromTask = keysFromDraftTask(taskText)
  const name = basename(filePath, '.json')
  const fallback = KEY_PATTERN.test(name) ? [name] : []
  const keys = fromTask.length > 0 ? fromTask : fallback
  return `${JSON.stringify(keys.map(stubDraftFor), null, 2)}\n`
}

const taskTitle = (keyList) => (
  keyList.length === 1
    ? `# Overlay draft for ${keyList[0]}`
    : `# Overlay drafts for ${keyList.length} keys`
)

const taskPreamble = (keyList, precedence) => [
  taskTitle(keyList),
  '',
  'Input is already sanitized. Draft all three overlays including a 1–2 sentence RCA gist.',
  'Never persist a Trends record. Never invent customer names, INC/SN ids, or credentials.',
  'Do not use CDA tokens (product-code, changeStatus, causalStatus, upgrade-migration,',
  'environment-config, unsupported-capability) or Issue Category names as RCA class.',
  'Empty overlay → null or [] , never the string Unknown.',
  'Prefer a starter Delivery surface token over [] when the source mentions a product surface;',
  'use empty [] only when there is no surface signal. Prefer a starter capability token over []',
  'when the source mentions a product capability; empty [] only when there is no capability signal.',
  'Delivery surface uses Surface-coordinate grammar (PascalCase, hyphen-joined).',
  'No hyphen roll-up. No Cross-surface. Capability tokens are kebab-case slugs.',
  `RCA class is closed. Precedence: ${precedence}.`,
]

export function buildOverlayDraftTask({
  keys,
  deliverySurfaceTokens,
  capabilityTokens,
  rca,
  feedbackExamples,
} = {}) {
  const items = keys ?? []
  const keyList = items.map((item) => item.key)
  const lines = [
    ...taskPreamble(keyList, (rca?.precedence ?? []).join(' → ')),
    '',
    '## Keys',
    JSON.stringify(keyList),
    '',
    '## Sanitized sources',
    JSON.stringify(items, null, 2),
    '',
    '## Delivery surface tokens',
    JSON.stringify(deliverySurfaceTokens ?? [], null, 2),
    '',
    '## Capability tokens',
    JSON.stringify(capabilityTokens ?? [], null, 2),
    '',
    '## RCA class values',
    JSON.stringify(rca?.values ?? [], null, 2),
    'missed-test: coverage existed; this case was not in it; extend or fix an existing test.',
    'no-test: this behavior had no coverage; add a test.',
  ]
  if ((feedbackExamples ?? []).length > 0) {
    lines.push('', '## Operator corrections', JSON.stringify(feedbackExamples, null, 2))
  }
  lines.push(
    '',
    '## Output JSON',
    `schemaVersion ${DRAFT_SCHEMA_VERSION}; key; deliverySurface[]; capability[]; rcaClass; rcaGist.`,
    'Write a JSON array of those objects, one per key, to the output file. Do not write records/.',
  )
  return lines.join('\n')
}
