// `read <grok|skills|jira|github|areview> --dry-run [--root <qa-runs>]` — run one reader and print a summary.
// Writes nothing: Grok archives go to a temp folder that is removed afterwards; Jira, GitHub and the
// automation-review runs (under the primary checkout's output/) are read-only by construction.
// Writing to the ledger is `collect`.
import { mkdtempSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { readGrok } from '../readers/grok/index.mjs'
import { readFixJobs } from '../readers/skills/fixJobsIndex.mjs'
import { readSkillRuns } from '../readers/skills/skillRunsIndex.mjs'
import { readJira } from '../readers/jira/index.mjs'
import { readGitHub } from '../readers/github/index.mjs'
import { readAreview } from '../readers/areview/index.mjs'

const tally = (items, keyOf) => items.reduce((acc, item) => ({ ...acc, [keyOf(item)]: (acc[keyOf(item)] ?? 0) + 1 }), {})

const dateRange = (rows) => {
  const dates = rows.map((r) => r.date).sort()
  return dates.length ? { from: dates[0], to: dates.at(-1) } : null
}

export const summarizeRead = (out) => ({
  files: out.notes.files,
  notes: out.notes,
  rows: tally(out.rows, (r) => r.lane),
  dateRange: dateRange(out.rows),
  quarantine: { total: out.quarantine.length, byReason: tally(out.quarantine, (q) => q.reason), sample: out.quarantine.slice(0, 50) },
  warnings: { total: out.warnings.length, sample: out.warnings.slice(0, 50) },
  receipts: out.receipts.map((r) => ({ sourceId: r.sourceId, status: r.status, itemsRead: r.itemsRead, quarantined: r.quarantined.length, warnings: r.warnings.length })),
  jiraKeyCandidates: out.jiraKeyCandidates.length,
})

const receiptSummary = (receipts) => receipts.map((r) => ({ sourceId: r.sourceId, status: r.status, itemsRead: r.itemsRead, quarantined: r.quarantined?.length ?? 0 }))

const summarizeRows = (source, out) => ({
  source,
  rows: tally(out.rows ?? [], (r) => r.lane),
  dateRange: dateRange(out.rows ?? []),
  quarantine: { total: (out.quarantine ?? []).length, byReason: tally(out.quarantine ?? [], (q) => q.reason) },
  receipts: receiptSummary(out.receipts ?? []),
  notes: out.notes ?? {},
})

const readSkills = async (paths) => {
  const output = join(paths.root, 'output')
  const fixJobs = readFixJobs({ root: join(output, 'qa-wdio-fix-jobs') })
  const runs = await readSkillRuns({ outputRoot: output })
  return summarizeRows('skills', { rows: [...fixJobs.rows, ...runs.rows], quarantine: [...fixJobs.quarantine, ...runs.quarantine], receipts: [...fixJobs.receipts, ...runs.receipts], notes: { fixJobs: fixJobs.notes, skillRuns: runs.notes } })
}

const readGrokDry = (root) => {
  const extractRoot = mkdtempSync(join(tmpdir(), 'hs-dry-extract-'))
  try {
    return { root, ...summarizeRead(readGrok({ root, extractRoot })) }
  } finally {
    rmSync(extractRoot, { recursive: true, force: true })
  }
}

// The automation-review summary adds the triage split and the warnings (same-day conflicts, orphan hands).
const readAreviewDry = (paths) => {
  const out = readAreview({ dataRoot: paths.root })
  return { ...summarizeRows('areview', out), triage: tally(out.rows, (r) => r.facts.triage), warnings: { total: out.warnings.length, sample: out.warnings.slice(0, 50) } }
}

const READERS = {
  grok: async (values) => readGrokDry(values.root),
  skills: async (_values, paths) => readSkills(paths),
  jira: async () => summarizeRows('jira', await readJira({})),
  github: async () => { const out = await readGitHub({}); return { source: 'github', prs: out.prs.length, receipts: receiptSummary(out.receipts), quarantine: out.quarantine.length, notes: out.notes } },
  areview: async (_values, paths) => readAreviewDry(paths),
}

export const readCommand = async (args, paths) => {
  const [source, ...rest] = args
  const { values } = parseArgs({ args: rest, options: { root: { type: 'string', default: join(homedir(), 'Work', 'qa-runs') }, 'dry-run': { type: 'boolean' } } })
  if (!READERS[source] || !values['dry-run']) return { exitCode: 1, error: 'USAGE', message: `read <${Object.keys(READERS).join('|')}> --dry-run [--root <qa-runs>] (writing is \`collect\`)` }
  return { exitCode: 0, dryRun: true, ...(await READERS[source](values, paths)) }
}
