import { basename, dirname, resolve } from 'node:path';
import { realpath } from 'node:fs/promises';
import { readPlan } from './readPlan.mjs';
import { readRun } from './readRun.mjs';
import { planError } from './errors.mjs';
import { contextDocuments } from './context/documents.mjs';

function featureDirectory(runDir, featureKey) {
  const featureDir = dirname(dirname(runDir));
  if (!/^[A-Z][A-Z0-9]+-\d+$/.test(featureKey) || basename(featureDir) !== featureKey
    || basename(dirname(runDir)) !== 'runs') {
    throw planError(runDir, 'expected feature identity <FEATURE>/runs/<run-id>');
  }
  return featureDir;
}

function checkPlanLink(run, runDir, featureDir) {
  const target = run.header.plan.target;
  if (/[\\?#%]/.test(target) || resolve(runDir, target) !== resolve(featureDir, 'test-plan.md')) {
    throw planError(run.filePath, 'Plan link must name test-plan.md under the same feature');
  }
}

export async function readContext({ runDir, featureKey }) {
  if (!runDir) throw planError(null, 'explicit qa-run directory is required');
  const directory = resolve(runDir);
  const featureDir = featureDirectory(directory, featureKey);
  const [actualRun, actualFeature] = await Promise.all([realpath(directory), realpath(featureDir)]);
  if (dirname(dirname(actualRun)) !== actualFeature || basename(dirname(actualRun)) !== 'runs') {
    throw planError(directory, 'run resolves outside feature folder');
  }
  const run = await readRun(directory);
  checkPlanLink(run, directory, featureDir);
  const plan = await readPlan(featureDir);
  if (plan.header.jira !== featureKey) throw planError(plan.filePath, `plan Jira identity must be ${featureKey}`);
  const documents = await contextDocuments({ plan, run, featureDir, runDir: directory });
  return { featureKey, featureDir, runDir: directory, runId: basename(directory), plan, run, documents };
}
