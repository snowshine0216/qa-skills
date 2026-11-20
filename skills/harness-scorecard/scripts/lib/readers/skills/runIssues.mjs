// qa-test-run issue files (`findings/issues/I-xx.md`) and the filing table's I-xx links. Pure.
// Keys are strict (jiraKey.mjs): a run-local id (I-03, TC-05, DC-1) is never a key.
// An issue file is a finding when its kind is product (confirmed, suspected or intermittent);
// blockers (B-xx) and exclusions (X-xx) are other files (SPEC-data-accuracy §4.1).
import { firstJiraKey } from '../../jiraKey.mjs'
import { parseFiling } from '../../../../../../lib/qa-plans/results/filing.mjs'

const HEADING = /^#\s+(I-\d+):\s*(.+?)\s*$/m
const PRODUCT = /^product\b/i
const PRODUCT_STATE = /^product\s*\(\s*(confirmed|suspected|intermittent)\s*\)/i
const ISSUE_ID = /(?:^|[/[(\s])(I-\d+)(?=[-.\s\]]|$)/
const ISSUE_LINK = /\]\(([^)\s]*findings\/issues\/I-\d+[^)\s]*\.md)\)/

const unreadable = (detail) => ({ ok: false, reason: 'RUN_ISSUE_UNREADABLE', detail })

// The bullets between the `# I-xx:` heading and the first `## ` section.
const headerBlock = (text, headingIndex) => text.slice(headingIndex).split(/^##\s/m)[0]

const bullet = (block, label) => new RegExp(`^-\\s*${label}:\\s*(.*?)\\s*$`, 'im').exec(block)?.[1] ?? null
const orNull = (value) => (value ? value : null)
const linkTarget = (value) => /\]\(([^)\s]+)\)/.exec(value ?? '')?.[1] ?? null

const kindOf = (kind) => {
  if (!PRODUCT.test(kind)) return { product: false, issueKind: null }
  const state = PRODUCT_STATE.exec(kind)?.[1]
  return state ? { product: true, issueKind: state.toLowerCase() } : null
}

// → { ok: true, issue } | { ok: false, reason: 'RUN_ISSUE_UNREADABLE', detail }
export const parseIssue = (text) => {
  const heading = HEADING.exec(String(text ?? ''))
  if (!heading) return unreadable('NO_HEADING')
  const block = headerBlock(text, heading.index)
  const kind = bullet(block, 'Kind')
  if (!kind) return unreadable('NO_KIND')
  const kinds = kindOf(kind)
  if (!kinds) return unreadable('KIND_UNKNOWN')
  return {
    ok: true,
    issue: {
      issueId: heading[1], title: heading[2], ...kinds,
      severity: orNull(bullet(block, 'Severity(?:\\s*\\([^)]*\\))?')), seen: orNull(bullet(block, 'Seen')),
      cases: [...(bullet(block, 'Cases') ?? '').matchAll(/\bTC-\d+\b/g)].map((m) => m[0]),
      auditLink: linkTarget(bullet(block, 'Audit')), jiraKey: firstJiraKey(bullet(block, 'Jira')),
      filing: parseFiling(bullet(block, 'Filing')),
    },
  }
}

// `I-03` from a file name, a link target or a `[I-03](…)` cell; null for anything else.
export const issueIdOf = (text) => ISSUE_ID.exec(String(text ?? ''))?.[1] ?? null

// run.defectCandidates (the Defect candidates table as lib/qa-plans reads it) → Map I-xx → every
// row whose Finding cell links that issue file, in table order: [{ dcId, jiraKey }]. The key is
// read from the Jira column only, never the Reason cell.
export const issueLinks = (candidates) => (candidates ?? []).reduce((links, c) => {
  const target = ISSUE_LINK.exec(c.finding ?? '')?.[1]
  const id = target ? issueIdOf(target.split('/').at(-1)) : null
  return id ? new Map(links).set(id, [...(links.get(id) ?? []), { dcId: c.id, jiraKey: firstJiraKey(c.jira) }]) : links
}, new Map())

// Two files with one I-xx id (`I-02.md`, `I-02-copy.md`): the exact `I-02.md` is read, else the
// first by name; every other one is a duplicate. → { kept, duplicates }, each in input order.
const exactName = (file) => file.rel.split('/').at(-1) === `${file.id}.md`
const preferred = (a, b) => Number(exactName(b)) - Number(exactName(a)) || a.rel.localeCompare(b.rel)
const isChosen = (files) => (file) => files.filter((o) => o.id === file.id).sort(preferred)[0] === file

export const splitDuplicateIssues = (files) => ({
  kept: files.filter(isChosen(files)),
  duplicates: files.filter((f) => !isChosen(files)(f)),
})
