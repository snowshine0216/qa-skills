// Pure names for the Jira handoff: package file names and the issue key a feature folder belongs to.
import { firstJiraKey } from '../jira/jiraKey.mjs'
import { featureFolderKey } from '../qa-plans/featureFolder.mjs'

const pad = (value) => String(value).padStart(2, '0')

/** Local wall-clock YYYYMMDD-HHMM (the run-id format). */
export const timeStamp = (date) =>
  `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`

export const planPackageName = ({ key, event, at }) => `${key}-qa-plan-${event}-${timeStamp(at)}.zip`

export const runPackageName = ({ key, runId }) => `${key}-qa-run-${runId}.zip`

/** The plan header's Jira key, else the feature folder's base key (BCIN-1140-web → BCIN-1140), else null. */
export const featureIssueKey = ({ header = {}, folder }) => firstJiraKey(header.jira) ?? featureFolderKey(folder)
