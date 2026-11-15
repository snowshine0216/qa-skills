// Dry run of the skill-run reader (qa-test-plan, qa-test-run, qa-wdio-author): prints a JSON
// summary of rows, quarantine and receipts. Writes nothing. Collector wiring is a later task.
//   node skills/harness-scorecard/scripts/lib/readers/skills/skillRunsDryRun.mjs [--root <output dir>] [--cutoff YYYY-MM-DD]
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { readSkillRuns } from './skillRunsIndex.mjs'

const DEFAULT_ROOT = '/Users/xuyin/Documents/Repository/qa-skills/output'

const tally = (items, keyOf) => items.reduce((acc, item) => ({ ...acc, [keyOf(item)]: (acc[keyOf(item)] ?? 0) + 1 }), {})
const ofKind = (rows, lane, kind) => rows.filter((r) => r.lane === lane && (!kind || r.facts.kind === kind))

export const summarizeSkillRuns = (out, runtimeMs) => {
  const scenarios = ofKind(out.rows, 'plan-scenario', 'scenario')
  return {
    runtimeMs,
    rows: tally(out.rows, (r) => `${r.lane}${r.facts.kind ? `/${r.facts.kind}` : ''}`),
    plans: {
      byStatus: tally(ofKind(out.rows, 'plan-scenario', 'plan'), (r) => `${r.facts.status}(${r.facts.statusRaw})`),
      frozenDrafts: ofKind(out.rows, 'plan-scenario', 'plan').filter((r) => r.facts.hasFrozenDraft).map((r) => r.facts.folder),
      noFrozenDraft: out.notes.noFrozenDraft,
      scenarios: tally(scenarios, (r) => `inDraft=${r.facts.inDraft} inApproved=${r.facts.inApproved} by=${r.facts.matchedBy}`),
    },
    findings: { byVerdict: tally(ofKind(out.rows, 'run-finding', 'finding'), (r) => String(r.facts.verdict)), runs: out.notes.runs.length, testRun: out.notes.testRun },
    author: {
      byRepoStatus: tally(ofKind(out.rows, 'author-pr'), (r) => `${r.facts.repo ?? 'no-repo'} pr=${r.facts.pr ? 'known' : 'none'} stage=${r.facts.prStatus}`),
      ids: ofKind(out.rows, 'author-pr').map((r) => r.id),
      notes: out.notes.author,
    },
    quarantine: { total: out.quarantine.length, byReason: tally(out.quarantine, (q) => q.reason), entries: out.quarantine },
    receipts: out.receipts.map((r) => ({ sourceId: r.sourceId, status: r.status, itemsRead: r.itemsRead, quarantined: r.quarantined.length })),
  }
}

const main = async (argv) => {
  const { values } = parseArgs({ args: argv, options: { root: { type: 'string', default: DEFAULT_ROOT }, cutoff: { type: 'string', default: '2026-10-01' } } })
  const started = Date.now()
  const out = await readSkillRuns({ outputRoot: resolve(values.root), cutoff: values.cutoff })
  process.stdout.write(`${JSON.stringify({ dryRun: true, root: values.root, ...summarizeSkillRuns(out, Date.now() - started) }, null, 2)}\n`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2))
