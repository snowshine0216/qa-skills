// Source families: which receipt owns a row's source kind, and which families a run may retire.
// Pure. A family retires rows only when its read completed (receipt ok or partial); an error or an
// unavailable source keeps every row it wrote before.
const COMPLETE = ['ok', 'partial']
const GROK_RECEIPTS = ['grok-summary-json', 'grok-hand-report', 'grok-fix-artifacts']
const AREVIEW_RECEIPTS = ['areview-summary', 'areview-hand', 'areview-outcomes']

// receipt sourceId → the row source-kind prefix it owns. `usage` is deliberately absent: a
// session log gets deleted by its runtime, and its cached reading must keep the session row.
const FAMILY = {
  'qa-wdio-fix-jobs': 'fixjobs-',
  'qa-test-plan': 'qa-test-plan',
  'qa-test-run': 'qa-test-run',
  'qa-wdio-author': 'author-',
  jira: 'jira-',
}

const KIND_TO_RECEIPT = [
  [/^grok-(summary-json|review-html)$/, 'grok-summary-json'],
  [/^grok-hand-report$/, 'grok-hand-report'],
  [/^grok-fix-artifacts$/, 'grok-fix-artifacts'],
  [/^fixjobs-/, 'qa-wdio-fix-jobs'],
  [/^qa-test-plan$/, 'qa-test-plan'],
  [/^qa-test-run$/, 'qa-test-run'],
  [/^author-/, 'qa-wdio-author'],
  [/^jira-/, 'jira'],
  [/^usage-/, 'usage'],
  [/^areview-case$/, 'areview-summary'],
  [/^areview-run$/, 'areview-summary'],
  [/^areview-outcome$/, 'areview-outcomes'],
  [/^areview-schedule$/, 'areview-outcomes'],
  [/^areview-schedule-settings$/, 'areview-outcomes'],
]

export const receiptOfKind = (kind) => KIND_TO_RECEIPT.find(([re]) => re.test(kind ?? ''))?.[1] ?? null

// collect source (`--sources`) → the receipts its reader writes.
export const RECEIPT_IDS = Object.freeze({
  grok: ['grok-summary-json', 'grok-hand-report', 'grok-fix-artifacts'], fixjobs: ['qa-wdio-fix-jobs'],
  skills: ['qa-test-plan', 'qa-test-run', 'qa-wdio-author'], jira: ['jira'], github: ['github'], usage: ['usage'],
  areview: AREVIEW_RECEIPTS,
})

// The collect source that writes a row of this source kind, or null.
export const sourceOfKind = (kind) => {
  const receipt = receiptOfKind(kind)
  return Object.keys(RECEIPT_IDS).find((source) => RECEIPT_IDS[source].includes(receipt)) ?? null
}

const completeIds = (receipts) => new Set(receipts.filter((r) => COMPLETE.includes(r.status)).map((r) => r.sourceId))

export const retireFamilies = (receipts) => {
  const complete = completeIds(receipts)
  const grok = GROK_RECEIPTS.every((id) => complete.has(id)) ? ['grok-'] : []
  const areview = AREVIEW_RECEIPTS.every((id) => complete.has(id)) ? ['areview-'] : []
  const others = Object.entries(FAMILY).filter(([id]) => complete.has(id)).map(([, prefix]) => prefix)
  return [...grok, ...areview, ...others].sort()
}
