import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadDotenv, mergeConfig } from '../../../../../lib/env.mjs';
import { timestamp } from '../../../../../lib/qa-plans/run-reader/timestamp.mjs';
import { classifyJira } from './jiraMetrics.mjs';

const executeFile = promisify(execFile);
const wrapper = fileURLToPath(new URL('../../../../jira-cli/scripts/jira-run.sh', import.meta.url));
function pageData(value) {
  if (Array.isArray(value)) return { issues: value };
  if (!Array.isArray(value?.issues)) throw new Error('Jira returned no issue list');
  return value;
}
function validateIssues(issues, feature) {
  for (const issue of issues) {
    const fields = issue.fields;
    if (!issue.key || !fields?.created || !Array.isArray(fields.labels) || !fields.status) throw new Error('Jira returned incomplete issue fields');
    if (fields.parent?.key && fields.parent.key !== feature) throw new Error('Jira returned a different feature child');
  }
  return issues;
}
async function featureIssues(feature, execute, env) {
  let issues = [];
  const seen = new Set();
  for (;;) {
    const args = [wrapper, 'issue', 'list', '--jql', `project IS NOT EMPTY AND parent = ${feature} AND type = Defect`, '--raw', '--paginate', `${issues.length}:100`];
    const { stdout } = await execute('bash', args, { env, encoding: 'utf8', timeout: 10000, killSignal: 'SIGKILL', maxBuffer: 8 * 1024 * 1024 });
    const page = pageData(JSON.parse(stdout));
    const rows = validateIssues(page.issues, feature);
    if (rows.some(row => seen.has(row.key))) throw new Error('Jira pagination repeated an issue');
    rows.forEach(row => seen.add(row.key));
    issues = [...issues, ...rows];
    if (Number.isFinite(page.total) ? issues.length >= page.total : rows.length < 100) return issues;
    if (!rows.length) throw new Error('Jira pagination ended before its reported total');
  }
}
export function jiraAdapter({ execute = executeFile, config } = {}) {
  return async (runs, { now }) => {
    const env = config ?? mergeConfig(process.env, loadDotenv());
    const groups = [...Map.groupBy(runs.filter(run => timestamp(run.header.timestamp, run.filePath) <= now.getTime()), run => run.feature)];
    const features = [];
    for (const [feature, featureRuns] of groups) {
      const issues = await featureIssues(feature, execute, env);
      features.push(classifyJira(feature, featureRuns, issues, now.getTime()));
    }
    return { features };
  };
}
