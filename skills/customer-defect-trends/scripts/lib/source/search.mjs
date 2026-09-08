import {
  getAllIssueChangelog,
  getAllIssueComments,
  getIssue,
  getIssueComments,
  jiraRequest,
  searchJqlPages,
} from '../../../../../lib/jira/client.mjs'
import { runWithSlidingWindow } from '../../../../../lib/sliding-semaphore.mjs'
import { populationSearchFields } from './fields.mjs'
import { buildPopulationJql } from './jql.mjs'
import { jiraSourceReceipt } from './receipts.mjs'

export const CHANGELOG_CONCURRENCY = 4
export const COMMENT_CONCURRENCY = 4

const isoNow = () => new Date().toISOString()

export function createLiveAdapter() {
  return {
    searchJqlPages,
    getAllIssueChangelog,
    getAllIssueComments,
    getIssue,
    getIssueComments,
    request: jiraRequest,
  }
}

export async function searchPopulation({ adapter, config, jiraConfig = {}, now = isoNow }) {
  const result = await adapter.searchJqlPages(jiraConfig, {
    jql: buildPopulationJql(config),
    fields: populationSearchFields(config),
  })
  const issues = result?.issues
  if (!Array.isArray(issues)) {
    throw Object.assign(new Error('Jira search response field issues must be an array'), {
      type: 'JIRA_RESPONSE_ERROR',
    })
  }
  return {
    issues,
    receipt: jiraSourceReceipt({
      kind: 'jira-search',
      pageCount: result.pageCount ?? null,
      itemCount: issues.length,
      retrievedAt: now(),
    }),
  }
}

function keyedPage(kind, key, items, now) {
  if (!Array.isArray(items)) {
    throw new Error(`Jira ${kind} for ${key} must be an array`)
  }
  return [key, items, jiraSourceReceipt({
    kind,
    key,
    itemCount: items.length,
    retrievedAt: now(),
  })]
}

async function fetchKeyedPages({ adapter, keys, jiraConfig, concurrency, method, kind, now }) {
  const tasks = keys.map((key) => async () => keyedPage(
    kind,
    key,
    await adapter[method](jiraConfig, key),
    now,
  ))
  const rows = await runWithSlidingWindow(tasks, concurrency)
  return {
    items: Object.fromEntries(rows.map(([key, items]) => [key, items])),
    receipts: rows.map((row) => row[2]),
  }
}

export async function fetchChangelogs({
  adapter,
  keys,
  jiraConfig = {},
  concurrency = CHANGELOG_CONCURRENCY,
  now = isoNow,
}) {
  const { items, receipts } = await fetchKeyedPages({
    adapter,
    keys,
    jiraConfig,
    concurrency,
    method: 'getAllIssueChangelog',
    kind: 'jira-changelog',
    now,
  })
  return { changelogs: items, receipts }
}

export async function fetchComments({
  adapter,
  keys,
  jiraConfig = {},
  concurrency = COMMENT_CONCURRENCY,
  now = isoNow,
}) {
  const { items, receipts } = await fetchKeyedPages({
    adapter,
    keys,
    jiraConfig,
    concurrency,
    method: 'getAllIssueComments',
    kind: 'jira-comments',
    now,
  })
  return { comments: items, receipts }
}
