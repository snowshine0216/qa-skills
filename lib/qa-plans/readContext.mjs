import { basename, dirname, resolve } from 'node:path';
import { access, realpath } from 'node:fs/promises';
import { readPlan } from './readPlan.mjs';
import { readRun } from './readRun.mjs';
import { planError } from './errors.mjs';
import { contextDocuments } from './context/documents.mjs';
import { featureFolderKey } from './featureFolder.mjs';

const FEATURE_KEY = '[A-Z][A-Z0-9]+-\\d+';

function featureDirectory(runDir, featureKey) {
  const featureDir = dirname(dirname(runDir));
  if (!featureFolderKey(featureKey, FEATURE_KEY) || basename(featureDir) !== featureKey
    || basename(dirname(runDir)) !== 'runs') {
    throw planError(runDir, 'expected feature identity <FEATURE>/runs/<run-id>');
  }
  return featureDir;
}

function checkPlanLink(run, runDir, planDir) {
  const target = run.header.plan.target;
  if (/[\\?#%]/.test(target) || resolve(runDir, target) !== resolve(planDir, 'test-plan.md')) {
    throw planError(run.filePath, 'Plan link must name test-plan.md under the configured feature plan');
  }
}

async function defaultPlanDirectory(runFeatureDir, featureKey) {
  const outputRoot = dirname(dirname(runFeatureDir));
  const canonical = resolve(outputRoot, 'qa-test-plan', featureKey);
  try {
    await access(resolve(canonical, 'test-plan.md'));
    return canonical;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return runFeatureDir;
  }
}

export async function readContext({ runDir, featureKey, planDir }) {
  if (!runDir) throw planError(null, 'explicit qa-run directory is required');
  const directory = resolve(runDir);
  const runFeatureDir = featureDirectory(directory, featureKey);
  const planFeatureDir = resolve(planDir ?? await defaultPlanDirectory(runFeatureDir, featureKey));
  if (basename(planFeatureDir) !== featureKey) {
    throw planError(planFeatureDir, 'configured plan directory must match the feature identity');
  }
  const [actualRun, actualRunFeature, actualPlanFeature] = await Promise.all([
    realpath(directory), realpath(runFeatureDir), realpath(planFeatureDir),
  ]);
  if (dirname(dirname(actualRun)) !== actualRunFeature || basename(dirname(actualRun)) !== 'runs') {
    throw planError(directory, 'run resolves outside feature folder');
  }
  const run = await readRun(directory);
  checkPlanLink(run, directory, planFeatureDir);
  const plan = await readPlan(planFeatureDir);
  const jiraKey = featureFolderKey(featureKey, FEATURE_KEY);
  if (plan.header.jira !== jiraKey) throw planError(plan.filePath, `plan Jira identity must be ${jiraKey}`);
  const documents = await contextDocuments({
    plan, run, planDir: planFeatureDir, runDir: directory,
  });
  return {
    featureKey, jiraKey, featureDir: planFeatureDir, runFeatureDir: runFeatureDir,
    planDir: planFeatureDir, runDir: directory, runId: basename(directory), plan, run, documents,
  };
}
