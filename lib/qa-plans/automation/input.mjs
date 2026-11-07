import { access, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path';
import { readPlan, isPlanApproved } from '../readPlan.mjs';
import { readRun, approvedAutomationRows } from '../readRun.mjs';
import { planError } from '../errors.mjs';
import { featureFolderKey } from '../featureFolder.mjs';

const FEATURE_KEY = '[A-Za-z][A-Za-z0-9_]*-\\d+';

const fail = (path, problem) => { throw planError(path, problem); };
const inside = (root, path) => {
  const local = relative(root, path);
  return local !== '..' && !local.startsWith('../') && !isAbsolute(local);
};

async function resolveSource(runDir, feature) {
  const runPath = resolve(runDir);
  const featureDir = dirname(dirname(runPath));
  if (!featureFolderKey(feature, FEATURE_KEY)
    || basename(featureDir) !== feature || basename(dirname(runPath)) !== 'runs') {
    fail(runPath, 'run must belong to the expected feature/runs folder');
  }
  if (!inside(await realpath(featureDir), await realpath(runPath))) {
    fail(runPath, 'run resolves outside feature folder');
  }
  return { runPath, featureDir };
}

async function defaultPlanDirectory(featureDir, feature) {
  const outputRoot = dirname(dirname(featureDir));
  const canonical = resolve(outputRoot, 'qa-test-plan', feature);
  try {
    await access(resolve(canonical, 'test-plan.md'));
    return canonical;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return featureDir;
  }
}

export function selectAutomationCase(run, plan, row) {
  const candidates = run.automationCandidates.filter(item => item.case === row.case);
  const results = run.results.filter(item => item.case === row.case);
  const item = plan.cases.find(item => item.id === row.case);
  if (candidates.length !== 1 || results.length !== 1) fail(run.filePath, `ambiguous case ${row.case}`);
  if (results[0].result !== 'pass') fail(run.filePath, `${row.case} must have a pass result`);
  if (!item || item.automate.decision !== 'yes') fail(plan.filePath, `${row.case} must be automate: yes`);
  if (!item.rawBlock.startsWith('##### ') || !item.steps.length || !item.expected.length) {
    fail(plan.filePath, `${row.case} requires a detailed case block`);
  }
  return { row, case: item, objects: plan.testObjects.filter(object => usesObject(item, object)) };
}

function usesObject(item, object) {
  const ids = object.usedBy.match(/\bTC-\d+\b/g) ?? [];
  const escaped = object.object.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return ids.includes(item.id) || new RegExp(`(?<![\\w])${escaped}(?![\\w])`).test(item.rawBlock);
}

export async function readAutomationInput({ runDir, feature, planDir, allowCompleted = false, caseIds }) {
  const { runPath, featureDir } = await resolveSource(runDir, feature);
  const planFeatureDir = resolve(planDir ?? await defaultPlanDirectory(featureDir, feature));
  if (basename(planFeatureDir) !== feature) fail(planFeatureDir, 'configured plan directory must match feature');
  const run = await readRun(runPath);
  const target = run.header.plan.target;
  if (/[?#%]/.test(target) || resolve(runPath, target) !== resolve(planFeatureDir, 'test-plan.md')) {
    fail(run.filePath, 'plan link must resolve to the configured feature/test-plan.md');
  }
  const plan = await readPlan(planFeatureDir);
  if (plan.header.jira !== featureFolderKey(feature, FEATURE_KEY)) fail(plan.filePath, 'plan Jira does not match feature');
  if (!isPlanApproved(plan)) fail(plan.filePath, 'plan must be approved');
  const eligible = approvedAutomationRows(run, { actionableOnly: !allowCompleted });
  const rows = caseIds ? eligible.filter(row => caseIds.includes(row.case)) : eligible;
  if (caseIds && !caseIds.every(id => rows.some(row => row.case === id))) {
    fail(run.filePath, 'source case approval revoked or row removed');
  }
  if (!rows.length) fail(run.filePath, 'no approved actionable automation rows');
  return { run, plan, selected: rows.map(row => selectAutomationCase(run, plan, row)) };
}
