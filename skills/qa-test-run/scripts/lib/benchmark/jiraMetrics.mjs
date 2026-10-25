import { timestamp } from '../../../../../lib/qa-plans/run-reader/timestamp.mjs';

const disputed = new Set(['Not a Defect', 'Works as Designed', 'Cannot Reproduce']);
function closed(fields) {
  return fields.status?.statusCategory?.key === 'done' || ['closed', 'done', 'resolved'].includes(fields.status?.name?.toLowerCase());
}
export function classifyJira(feature, runs, issues, end) {
  const start = Math.min(...runs.map(run => timestamp(run.header.timestamp, run.filePath)));
  const unique = [...new Map(issues.map(issue => [issue.key, issue])).values()];
  const available = unique.filter(issue => timestamp(issue.fields.created, `Jira ${issue.key}`) <= end);
  const escapes = available.filter(issue => !issue.fields.labels.includes('qa-bot-found') && timestamp(issue.fields.created, `Jira ${issue.key}`) > start);
  const disagreements = available.filter(issue => issue.fields.labels.includes('qa-bot-found') && closed(issue.fields) && disputed.has(issue.fields.resolution?.name));
  return { feature, escapes: escapes.map(issue => issue.key).sort(),
    disagreements: disagreements.map(issue => ({ key: issue.key, resolution: issue.fields.resolution.name })).sort((a, b) => a.key.localeCompare(b.key)) };
}
