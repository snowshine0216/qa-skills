// Supplied attribution judgments (agent-authored, evidence-linked). Accounts are synthetic.
export const PERSONAL = '5c6689ca27daf22edc5dc5be'
const BOT = 'qa-bot-synthetic'
const person = (accountId, basis = 'substantive-activity') => ({ accountId, basis })
const axis = (mode, people = [], date = '2026-10-06T10:00:00+08:00') => ({ mode, people, date })
const sourced = ref => ({ kind: 'source-backed', sourceRef: ref })

export function attribution(findingId, issueKey, fields) {
  return { type: 'issue-attribution', findingId, issue: { issueId: `id-${issueKey}`, key: issueKey },
    disposition: 'confirmed-new', discovery: axis('unknown'), filing: axis('unknown'), assistance: axis('none'),
    provenance: sourced(`jira:${issueKey}:activity`), ...fields }
}

export const records = [
  attribution('F1', 'BCIN-31', { discovery: axis('human', [person(PERSONAL)]), filing: axis('ai', [person(BOT, 'bot-identity')]) }),
  attribution('F2', 'BCED-32', { discovery: axis('ai'), filing: axis('human', [person(PERSONAL, 'issue-author')]) }),
  attribution('F3', 'BCVE-33', { discovery: axis('customer'), filing: axis('human'), assistance: axis('ai') }),
  attribution('F4', 'BCDA-34', { discovery: axis('joint', [person(PERSONAL)]), filing: axis('human') }),
  attribution('F5', 'BCIN-31', { disposition: 'duplicate', duplicateOf: 'F1', discovery: axis('ai'), filing: axis('ai') }),
  attribution('F6', 'BCFR-35', { disposition: 'rejected', discovery: axis('ai'), filing: axis('ai') }),
  attribution('F7', 'BCIN-36', { discovery: axis('human', [person(PERSONAL)], null), filing: axis('human', [], null),
    provenance: { kind: 'attested', attestation: { attestedBy: PERSONAL, statement: 'Recalled: I found this in September.' } } }),
  attribution('F8', 'BCED-37', { discovery: axis('ai'), filing: axis('ai'), provenance: sourced('import:sheet-a:row-4') }),
  attribution('F9', 'BCED-37', { discovery: axis('human'), filing: axis('ai'), provenance: sourced('import:sheet-b:row-9') }),
]

export const classifications = [
  { type: 'pr-classification', repository: 'mstr-kiai/web-dossier', number: 101, classification: 'maintenance', basis: 'title' },
  { type: 'pr-classification', repository: 'mstr-kiai/web-dossier', number: 103, classification: 'mixed', basis: 'title',
    evidenceRef: 'pr:103:body' },
  { type: 'pr-link', repository: 'mstr-kiai/web-dossier', number: 102, relation: 'replaced-by', target: { kind: 'pull-request', number: 101 } },
  { type: 'pr-link', repository: 'mstr-kiai/web-dossier', number: 101, relation: 'delivers', target: { kind: 'repair-task', id: 'task-export-flake' } },
]
