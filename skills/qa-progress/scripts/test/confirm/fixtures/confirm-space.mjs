import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runQaProgressCli } from '../../../lib/core/cli.mjs'
import { githubPackage, githubSearch, pullDetail, pullDetailError, pullRequest } from '../../collection/fixtures/github-package.mjs'
import { collectRequest, workspace } from '../../collection/fixtures/workspace.mjs'

// T13-02: a temp store driven only through the CLI. Synthetic PRs, reviewer and chat references.
export const REVIEWER = 'synthetic-reviewer'
export const REPORTER = 'qa-progress-reporter'
export const SOURCE_REF = 'chat:synthetic-reporter/message-1'
export const DAY1 = '2026-10-21T07:00:00+08:00'
export const DAY1_BATCH = '2026-10-21T07:05:00+08:00'
export const DAY1_LATER = '2026-10-21T19:00:00+08:00'
export const DAY2 = '2026-10-22T07:00:00+08:00'
export const DAY2_BATCH = '2026-10-22T07:05:00+08:00'
export const DAY3 = '2026-10-23T07:00:00+08:00'
export const DAY3_BATCH = '2026-10-23T07:05:00+08:00'
const PR_SOURCES = [{ sourceId: 'automation-prs' }]

export const BLOCK = '```ai-qa\n{"schema":"ai-qa/v1","kind":"ai-fix","tcsFixed":["TC00001_01","TC00002_02"],' +
  '"tcsNotFixed":[{"id":"TC00003_03","reason":"product defect QAC-0002"}]}\n```'

const merged = (number, title, updatedAt = '2026-10-20T02:00:00Z') =>
  pullRequest(7000 + number, number, title, { state: 'closed', mergedAt: '2026-10-20T02:00:00Z', updatedAt })
export const PRS = {
  fix: merged(201, 'QAC-569; stabilize export oracles'),
  coverage: merged(202, 'QAC-0001: WDIO coverage for grid'),
  helpers: merged(206, 'Update helpers'),
  unread: merged(208, 'QAC-569; never read'),
  late: merged(209, 'QAC-569; later fix'),
  noLineCounts: merged(210, 'QAC-569; no line counts'),
}
const detail = (number, headRef, additions, deletions, body = '') =>
  pullDetail(number, { headRef, additions, deletions, mergedAt: '2026-10-20T02:00:00Z', body })
export const DETAILS = {
  fix: detail(201, 'fix/export-oracles-20261020', 230, 39, BLOCK),
  coverage: detail(202, 'qa/QAC-0001-grid', 849, 0),
  helpers: detail(206, 'docs/helpers', 1, 1),
  unread: pullDetailError(208, 404),
  late: detail(209, 'fix/later-20261021', 10, 2),
  // GitHub gave no additions/deletions, so LOC is null (R7).
  noLineCounts: detail(210, 'fix/no-line-counts', undefined, undefined, BLOCK),
}
export const FIRST_ITEMS = [PRS.fix, PRS.coverage, PRS.helpers, PRS.unread]
export const FIRST_PULLS = [DETAILS.fix, DETAILS.coverage, DETAILS.helpers, DETAILS.unread]

export function confirmSpace({ approvedReviewer = REVIEWER } = {}) {
  const space = workspace()
  const env = { ...process.env, QA_PROGRESS_APPROVED_REVIEWER: approvedReviewer }
  let sequence = 0
  const file = value => { sequence += 1; const path = join(space.root, `confirm-${sequence}.json`); writeFileSync(path, JSON.stringify(value)); return path }
  const run = (operation, value) => runQaProgressCli([operation, '--input', file(value), '--fixture-root', space.store],
    { env, localConfig: () => ({}) })
  const storeBytes = () => Object.fromEntries(readdirSync(space.store).sort().map(name => [name, readFileSync(join(space.store, name), 'utf8')]))
  return { ...space, run, storeBytes,
    storeHash: () => createHash('sha256').update(JSON.stringify(storeBytes())).digest('hex'),
    collectPrs: (now, items = FIRST_ITEMS, pulls = FIRST_PULLS) =>
      space.collect(collectRequest(now, { sources: PR_SOURCES }), githubPackage(githubSearch([items]), pulls)),
    batch: now => run('confirm-batch', { now, actor: REPORTER }),
    confirm: (now, answers, fields = {}) => run('confirm', { now, actor: REPORTER, reviewer: REVIEWER, sourceRef: SOURCE_REF,
      answers, ...fields }),
    prTags: async asOf => (await space.status({ sources: PR_SOURCES, asOf, views: ['pr-tags'] }))['pr-tags'] }
}

export const answer = (batchId, itemNo, values = {}) => ({ batchId, itemNo, values })
