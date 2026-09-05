import {
  getAllIssueChangelog,
  getIssue,
  getIssueComments,
  jiraRequest,
  searchJqlPages,
} from '../../../../../lib/jira/client.mjs'
import { runWithSlidingWindow } from '../../../../../lib/sliding-semaphore.mjs'
import { populationSearchFields } from './fields.mjs'
import { buildPopulationJql } from './jql.mjs'

export const CHANGELOG_CONCURRENCY = 4

export function createLiveAdapter() {
  return {
    searchJqlPages,
    getAllIssueChangelog,
    getIssue,
    getIssueComments,
    request: jiraRequest,
  }
}

export async function searchPopulation({ adapter, config, jiraConfig = {} }) {
  const { issues } = await adapter.searchJqlPages(jiraConfig, {
    jql: buildPopulationJql(config),
    fields: populationSearchFields(config),
  })
  return issues ?? []
}

export async function fetchChangelogs({
  adapter,
  keys,
  jiraConfig = {},
  concurrency = CHANGELOG_CONCURRENCY,
}) {
  const tasks = keys.map((key) => async () => {
    const histories = await adapter.getAllIssueChangelog(jiraConfig, key)
    return [key, histories ?? []]
  })
  const entries = await runWithSlidingWindow(tasks, concurrency)
  return Object.fromEntries(entries)
}
