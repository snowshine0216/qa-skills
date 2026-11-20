// qa-test-run run (as read by lib/qa-plans/run-reader) → `run-finding` rows plus one run note.
// Pure. Run recall reads defect rows (metrics/runDetection.mjs, SPEC-nft-authentic §4.4), not these rows.
// A finding is every product issue file (`findings/issues/I-xx.md`, SPEC-data-accuracy §4.1); a
// filing-table row (`DC-n`) that links no read issue file stays as its own finding (older reports).
// Every filing-table row that links a read issue file folds into that issue's row (never a leftover
// DC finding); two such rows with different keys keep the first in table order and note
// RUN_ISSUE_KEY_CONFLICT. Two files with one I-xx id give one row; the other is quarantined.
import { posix } from 'node:path'
import { featureFolderKey } from '../../../../../../lib/qa-plans/featureFolder.mjs'
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { firstJiraKey } from '../../jiraKey.mjs'
import { issueLinks, parseIssue, splitDuplicateIssues } from './runIssues.mjs'

const VERDICTS = {
  real: 'real', duplicate: 'duplicate', dup: 'duplicate',
  'false-alarm': 'false-alarm', 'false alarm': 'false-alarm', falsealarm: 'false-alarm',
  'needs-info': 'needs-info', 'needs info': 'needs-info',
}

export const normalizeVerdict = (cell) => {
  const text = String(cell ?? '').replace(/[*_`]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')
  return VERDICTS[text] ?? null
}

// The run header's free-text `Model:` → the first model slug in it; "unavailable" and prose → null.
const MODEL = /\b((?:claude|gpt|grok|gemini)-[\w.-]*[\w]|opus|sonnet|haiku)\b/i
export const modelSlug = (text) => MODEL.exec(String(text ?? ''))?.[1]?.toLowerCase() ?? null

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000
export const shanghaiDate = (time) => new Date(time + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10)

const planFolderOf = (target) => /(?:^|\/)qa-test-plan\/([^/]+)\//.exec(String(target ?? ''))?.[1] ?? null

const runContext = (run) => {
  const planFolder = planFolderOf(run.header?.plan?.target)
  const planKey = featureFolderKey(planFolder ?? '') ?? featureFolderKey(run.feature)
  return { planFolder, planKey, date: shanghaiDate(run.time), runState: run.runState?.status ?? null, runRef: `qa-test-run/${posix.dirname(run.sourcePath)}` }
}

const findingRow = (run, ctx, findingId, facts, { readAt, hash }) => ({
  id: rowId('run-finding', run.feature, run.name, findingId),
  lane: 'run-finding', date: ctx.date,
  project: ctx.planKey ? ctx.planKey.split('-')[0] : null, view: null, job: null, model: modelSlug(run.header?.model),
  facts: {
    kind: 'finding', feature: run.feature, run: run.name, findingId, ...facts,
    runState: ctx.runState, inProgress: Boolean(run.inProgress),
    planKey: ctx.planKey, planFolder: ctx.planFolder, planStatusAtRun: run.header?.plan?.statusAtRun ?? null,
  },
  source: { kind: 'qa-test-run', ref: `qa-test-run/${run.sourcePath}`, hash, readAt },
})

const candidateFacts = (candidate) => ({
  verdict: normalizeVerdict(candidate?.verdict), verdictRaw: candidate?.verdict || null,
  jiraKey: firstJiraKey(candidate?.jira), severity: candidate?.severity || null,
})

// A link out of the issue file → its ref under the run folder, or null when it leaves the folder.
const runLocalRef = (ctx, rel, target) => {
  if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('/')) return null
  const path = posix.normalize(posix.join(posix.dirname(rel), target))
  return path.startsWith('..') ? null : `${ctx.runRef}/${path}`
}

// Key order: the issue file's `- Jira:` line, then the filing-table row that links it.
const keyFacts = (issue, link) => {
  if (issue.jiraKey) return { jiraKey: issue.jiraKey, jiraKeySource: 'issue-file' }
  return link?.jiraKey ? { jiraKey: link.jiraKey, jiraKeySource: 'filing-table' } : { jiraKey: null, jiraKeySource: null }
}

// The issue's "- Filing:" decision (SPEC-no-silent-pending §4.3): not filed as a false alarm or by
// design is the run's verdict false-alarm, unless the Defect candidates table already has a verdict.
const NOT_FILED = ['false-alarm', 'by-design']
const FILING_WORDS = Object.freeze({ 'false-alarm': 'not filed: false alarm', 'by-design': 'not filed: by design' })
const filingVerdict = (filing) => {
  if (!NOT_FILED.includes(filing?.state)) return {}
  const raw = `Filing: ${FILING_WORDS[filing.state]}${filing.text ? ` (${filing.text})` : ''}`
  return { verdict: 'false-alarm', verdictRaw: raw }
}
const verdictFacts = (dc, filing) => {
  const fromTable = candidateFacts(dc)
  const decided = ['real', 'duplicate', 'false-alarm'].includes(fromTable.verdict)   // needs-info is no decision
  return decided ? fromTable : { ...fromTable, ...filingVerdict(filing) }
}
const filingOf = (filing) => (filing?.state ? { state: filing.state, text: filing.text } : null)

const issueFacts = (ctx, file, issue, link, dc) => ({
  ...verdictFacts(dc, issue.filing), ...keyFacts(issue, link), filing: filingOf(issue.filing), severity: dc?.severity || issue.severity,
  issueId: file.id, title: issue.title, issueKind: issue.issueKind, cases: issue.cases, seen: issue.seen,
  sourceRef: `${ctx.runRef}/${file.rel}`, auditRef: runLocalRef(ctx, file.rel, issue.auditLink),
})

const parsedFile = (file) => {
  if (file.error) return { file, detail: file.error }
  const parsed = parseIssue(file.text)
  return parsed.ok ? { file, issue: parsed.issue } : { file, detail: parsed.detail }
}

const unreadableNote = (ctx, { file, detail }) => ({ ref: `${ctx.runRef}/${file.rel}`, reason: 'RUN_ISSUE_UNREADABLE', detail })

// The filing-table rows linking one issue: the first row gives verdict and severity, the first key
// in table order gives the key. → { dcId, jiraKey, keyed: rows with a key, conflict }.
const foldLinks = (links = []) => {
  const keyed = links.filter((l) => l.jiraKey)
  return { dcId: links[0]?.dcId ?? null, jiraKey: keyed[0]?.jiraKey ?? null, keyed, conflict: new Set(keyed.map((l) => l.jiraKey)).size > 1 }
}

const conflictNote = (ctx, file, { keyed }) => ({
  ref: `${ctx.runRef}/${file.rel}`, reason: 'RUN_ISSUE_KEY_CONFLICT',
  detail: keyed.map((l) => `${l.jiraKey} (${l.dcId})`).join(', '), keys: [...new Set(keyed.map((l) => l.jiraKey))],
})

const readIssueFiles = (issueFiles) => {
  const { kept, duplicates } = splitDuplicateIssues(issueFiles)
  return [...kept.map(parsedFile), ...duplicates.map((file) => ({ file, detail: 'DUPLICATE_ISSUE_ID' }))]
}

const buildFindings = (run, ctx, issueFiles, opts) => {
  const candidates = run.defectCandidates ?? []
  const links = issueLinks(candidates)
  const parsed = readIssueFiles(issueFiles)
  const findings = parsed.filter((p) => p.issue?.product).map((p) => ({ ...p, link: foldLinks(links.get(p.file.id)) }))
  const folded = new Set(findings.flatMap((p) => (links.get(p.file.id) ?? []).map((l) => l.dcId)))
  const issueRows = findings.map(({ file, issue, link }) =>
    findingRow(run, ctx, file.id, issueFacts(ctx, file, issue, link, candidates.find((c) => c.id === link.dcId)), opts))
  const dcRows = candidates.filter((c) => !folded.has(c.id)).map((c) => findingRow(run, ctx, c.id, candidateFacts(c), opts))
  return {
    rows: [...issueRows, ...dcRows],
    quarantine: parsed.filter((p) => p.detail).map((p) => unreadableNote(ctx, p)),
    warnings: findings.filter((p) => p.link.conflict).map((p) => conflictNote(ctx, p.file, p.link)),
    notProduct: parsed.filter((p) => p.issue && !p.issue.product).length,
  }
}

// One row per run, findings or not, so a tested feature always counts (owner 2026-11-17). It is
// never a metric unit (run.detection reads findings and defect rows) nor a cost unit.
const runRow = (run, ctx, { readAt, hash }) => ({
  id: rowId('run-finding', run.feature, run.name, 'run'),
  lane: 'run-finding', date: ctx.date,
  project: ctx.planKey ? ctx.planKey.split('-')[0] : null, view: null, job: null, model: modelSlug(run.header?.model),
  facts: { kind: 'run', feature: run.feature, run: run.name, runState: ctx.runState, inProgress: Boolean(run.inProgress), planKey: ctx.planKey, planFolder: ctx.planFolder },
  source: { kind: 'qa-test-run', ref: `qa-test-run/${run.sourcePath}`, hash, readAt },
})

// issueFiles: as readRunIssueFiles returns them. The filing-table links come from run.defectCandidates.
export const buildRunRows = (run, { readAt, hash = null, issueFiles = [] }) => {
  const ctx = runContext(run)
  const found = buildFindings(run, ctx, issueFiles, { readAt, hash })
  return {
    runRow: runRow(run, ctx, { readAt, hash }),
    ...found,
    run: { feature: run.feature, run: run.name, date: ctx.date, planKey: ctx.planKey, runState: ctx.runState },
  }
}
