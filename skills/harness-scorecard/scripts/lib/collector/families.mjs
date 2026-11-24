// Source families: which receipt owns a row's source kind, and which families a run may retire.
// Pure. A family retires rows only when its read completed (receipt ok or partial); an error or an
// unavailable source keeps every row it wrote before.
const COMPLETE = ['ok', 'partial']
const AREVIEW_RECEIPTS = ['areview-summary', 'areview-hand', 'areview-outcomes', 'areview-fix']

// receipt sourceId → the row source-kind prefix it owns. `usage` is deliberately absent: a
// session log gets deleted by its runtime, and its cached reading must keep the session row.
const FAMILY = {
  'qa-wdio-fix-jobs': 'fixjobs-',
  'qa-test-plan': 'qa-test-plan',
  'qa-test-run': 'qa-test-run',
  'qa-wdio-author': 'author-',
  jira: 'jira-',
  // The formal source (SPEC-scorecard-formal-tab §1): one receipt per input, each owning its kinds only.
  'formal-tlc': 'formal-tlc-',
  'formal-plans': 'formal-plan-',
  'formal-pbt': 'formal-pbt-',
  'formal-base': 'formal-base-',
}

const KIND_TO_RECEIPT = [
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
  [/^areview-fix$/, 'areview-fix'],
  [/^formal-tlc-/, 'formal-tlc'],
  [/^formal-plan-/, 'formal-plans'],
  [/^formal-pbt-/, 'formal-pbt'],
  [/^formal-base-/, 'formal-base'],
]

export const receiptOfKind = (kind) => KIND_TO_RECEIPT.find(([re]) => re.test(kind ?? ''))?.[1] ?? null

// collect source (`--sources`) → the receipts its reader writes. The retired Grok source has none: its
// stored rows are never retired, only hidden where the ledger is read (ledger/origin.mjs isGrokRow).
export const RECEIPT_IDS = Object.freeze({
  fixjobs: ['qa-wdio-fix-jobs'],
  skills: ['qa-test-plan', 'qa-test-run', 'qa-wdio-author'], jira: ['jira'], github: ['github'], usage: ['usage'],
  areview: AREVIEW_RECEIPTS,
  formal: ['formal-tlc', 'formal-plans', 'formal-pbt', 'formal-base'],
})

// The collect source that writes a row of this source kind, or null.
export const sourceOfKind = (kind) => {
  const receipt = receiptOfKind(kind)
  return Object.keys(RECEIPT_IDS).find((source) => RECEIPT_IDS[source].includes(receipt)) ?? null
}

const completeIds = (receipts) => new Set(receipts.filter((r) => COMPLETE.includes(r.status)).map((r) => r.sourceId))

export const retireFamilies = (receipts) => {
  const complete = completeIds(receipts)
  const areview = AREVIEW_RECEIPTS.every((id) => complete.has(id)) ? ['areview-'] : []
  const others = Object.entries(FAMILY).filter(([id]) => complete.has(id)).map(([, prefix]) => prefix)
  return [...areview, ...others].sort()
}
