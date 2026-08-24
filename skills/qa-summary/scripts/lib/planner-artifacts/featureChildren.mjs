import { runJiraCli } from './jiraCli.mjs';

const CHILD_ISSUE_TYPES = new Set(['Story', 'Task']);

function parseChildRow(line) {
  const [key, issueType, ...extra] = String(line).split('\t').map((value) => value.trim());
  if (!key || !issueType || extra.length > 0) return null;
  return { key, issueType };
}

export function parseFeatureChildRows(stdout, maxChildren = 50) {
  const keys = String(stdout)
    .split('\n')
    .map(parseChildRow)
    .filter((row) => row && CHILD_ISSUE_TYPES.has(row.issueType))
    .map(({ key }) => key);
  return [...new Set(keys)].slice(0, maxChildren);
}

export function mergeFeatureChildKeys(nativeKeys, hierarchyKeys, maxChildren = 50) {
  return [...new Set([...(nativeKeys || []), ...(hierarchyKeys || [])])].slice(0, maxChildren);
}

export function fetchFeatureChildKeys(featureKey, deps = {}) {
  const jira = deps.runJiraCli || runJiraCli;
  const warn = deps.warn || console.error;
  const outcome = jira([
    'issue', 'list', '-q', `project IS NOT EMPTY AND parent = ${featureKey} AND type IN (Story, Task)`,
    '--plain', '--columns', 'key,type', '--no-headers',
  ]);
  if (outcome?.ok) return parseFeatureChildRows(outcome.stdout);
  warn(
    `WARNING: could not discover hierarchy children for ${featureKey} — ` +
    `${outcome?.reason || 'jira CLI produced no result'}`
  );
  return [];
}
