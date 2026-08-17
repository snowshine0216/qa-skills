import { readFile } from 'node:fs/promises'
import { jiraRequest, getJiraConfig, setAssignee, addComment, getIssue, getAllIssueComments } from '../../../lib/jira/client.mjs'
import { createT15JiraServeOptions } from '../scripts/lib/http/jira-assignment.mjs'
import { createTriageServer } from '../scripts/lib/http/server.mjs'

const OUTPUT_DIR = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage'
const projectionPath = process.argv[2]
if (!projectionPath) {
  process.stderr.write('usage: node serve-live.mjs <projection.json>\n')
  process.exit(1)
}

const jiraConfig = getJiraConfig()
const myself = await jiraRequest(jiraConfig, 'GET', '/rest/api/3/myself')
const server = createTriageServer(createT15JiraServeOptions({
  readFile,
  projectionPath,
  jiraConfig,
  jira: { setAssignee, addComment, getIssue, getAllIssueComments },
  serviceAccountId: myself.accountId,
  outputDir: OUTPUT_DIR,
}))
server.on('error', err => {
  process.stderr.write(`${err.code ?? 'error'}: ${err.message}\n`)
  process.exit(1)
})
server.listen(4319, '0.0.0.0', () => {
  process.stdout.write(`up ${process.pid} ${projectionPath}\n`)
})
