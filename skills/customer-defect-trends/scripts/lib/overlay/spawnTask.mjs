import { basename } from 'node:path'
import { DRAFT_SCHEMA_VERSION } from './draftSchema.mjs'

export function stubOverlayDraft(filePath) {
  const key = basename(filePath, '.json')
  const draft = {
    schemaVersion: DRAFT_SCHEMA_VERSION,
    key,
    deliverySurface: ['Library-Report'],
    capability: ['export'],
    rcaClass: 'missed-test',
    rcaGist: 'Coverage missed the export filter.',
  }
  return `${JSON.stringify(draft, null, 2)}\n`
}

export function buildOverlayDraftTask({
  key,
  source,
  deliverySurfaceTokens,
  capabilityTokens,
  rca,
}) {
  const precedence = (rca?.precedence ?? []).join(' → ')
  return [
    `# Overlay draft for ${key}`,
    '',
    'Input is already sanitized. Draft all three overlays including a 1–2 sentence RCA gist.',
    'Never persist a Trends record. Never invent customer names, INC/SN ids, or credentials.',
    'Do not use CDA tokens (product-code, changeStatus, causalStatus, upgrade-migration,',
    'environment-config, unsupported-capability) or Issue Category names as RCA class.',
    'Empty overlay → null or [] , never the string Unknown.',
    'Delivery surface uses Surface-coordinate grammar (PascalCase, hyphen-joined).',
    'No hyphen roll-up. No Cross-surface. Capability tokens are kebab-case slugs.',
    `RCA class is closed. Precedence: ${precedence}.`,
    '',
    '## Sanitized source',
    JSON.stringify(source, null, 2),
    '',
    '## Delivery surface tokens',
    JSON.stringify(deliverySurfaceTokens ?? [], null, 2),
    '',
    '## Capability tokens',
    JSON.stringify(capabilityTokens ?? [], null, 2),
    '',
    '## RCA class values',
    JSON.stringify(rca?.values ?? [], null, 2),
    '',
    '## Output JSON',
    `schemaVersion ${DRAFT_SCHEMA_VERSION}; key; deliverySurface[]; capability[]; rcaClass; rcaGist.`,
    'Write that object to the output file. Do not write records/.',
  ].join('\n')
}
