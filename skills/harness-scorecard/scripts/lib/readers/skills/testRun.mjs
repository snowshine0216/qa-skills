// qa-test-run run (as read by lib/qa-plans/run-reader) → `run-finding` rows plus one run note.
// Pure. Run recall reads defect rows (metrics/runDetection.mjs, SPEC-nft-authentic §4.4), not these rows.
import { featureFolderKey } from '../../../../../../lib/qa-plans/featureFolder.mjs'
import { rowId } from '../../ledger/rowId.mjs'

const VERDICTS = {
  real: 'real', duplicate: 'duplicate', dup: 'duplicate',
  'false-alarm': 'false-alarm', 'false alarm': 'false-alarm', falsealarm: 'false-alarm',
  'needs-info': 'needs-info', 'needs info': 'needs-info',
}

export const normalizeVerdict = (cell) => {
  const text = String(cell ?? '').replace(/[*_`]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')
  return VERDICTS[text] ?? null
}

export const jiraKeyOf = (cell) => /\b([A-Z][A-Z0-9_]*-\d+)\b/.exec(String(cell ?? ''))?.[1] ?? null

// The run header's free-text `Model:` → the first model slug in it; "unavailable" and prose → null.
const MODEL = /\b((?:claude|gpt|grok|gemini)-[\w.-]*[\w]|opus|sonnet|haiku)\b/i
export const modelSlug = (text) => MODEL.exec(String(text ?? ''))?.[1]?.toLowerCase() ?? null

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000
export const shanghaiDate = (time) => new Date(time + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10)

const planFolderOf = (target) => /(?:^|\/)qa-test-plan\/([^/]+)\//.exec(String(target ?? ''))?.[1] ?? null

const runContext = (run) => {
  const planFolder = planFolderOf(run.header?.plan?.target)
  const planKey = featureFolderKey(planFolder ?? '') ?? featureFolderKey(run.feature)
  return { planFolder, planKey, date: shanghaiDate(run.time), runState: run.runState?.status ?? null }
}

const findingRow = (run, ctx, candidate, { readAt, hash }) => ({
  id: rowId('run-finding', run.feature, run.name, candidate.id),
  lane: 'run-finding', date: ctx.date,
  project: ctx.planKey ? ctx.planKey.split('-')[0] : null, view: null, job: null, model: modelSlug(run.header?.model),
  facts: {
    kind: 'finding', feature: run.feature, run: run.name, findingId: candidate.id,
    verdict: normalizeVerdict(candidate.verdict), verdictRaw: candidate.verdict || null, jiraKey: jiraKeyOf(candidate.jira),
    severity: candidate.severity || null, runState: ctx.runState, inProgress: Boolean(run.inProgress),
    planKey: ctx.planKey, planFolder: ctx.planFolder, planStatusAtRun: run.header?.plan?.statusAtRun ?? null,
  },
  source: { kind: 'qa-test-run', ref: `qa-test-run/${run.sourcePath}`, hash, readAt },
})

// One row per run, findings or not, so a tested feature always counts (owner 2026-11-17). It is
// never a metric unit (run.detection reads findings and defect rows) nor a cost unit.
const runRow = (run, ctx, { readAt, hash }) => ({
  id: rowId('run-finding', run.feature, run.name, 'run'),
  lane: 'run-finding', date: ctx.date,
  project: ctx.planKey ? ctx.planKey.split('-')[0] : null, view: null, job: null, model: modelSlug(run.header?.model),
  facts: { kind: 'run', feature: run.feature, run: run.name, runState: ctx.runState, inProgress: Boolean(run.inProgress), planKey: ctx.planKey, planFolder: ctx.planFolder },
  source: { kind: 'qa-test-run', ref: `qa-test-run/${run.sourcePath}`, hash, readAt },
})

export const buildRunRows = (run, { readAt, hash = null }) => {
  const ctx = runContext(run)
  return {
    runRow: runRow(run, ctx, { readAt, hash }),
    rows: (run.defectCandidates ?? []).map((c) => findingRow(run, ctx, c, { readAt, hash })),
    run: { feature: run.feature, run: run.name, date: ctx.date, planKey: ctx.planKey, runState: ctx.runState },
  }
}
