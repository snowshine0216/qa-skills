import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPlan } from '../../../lib/qa-plans/readPlan.mjs';
import { briefingProblems } from './lib/briefing/briefingProblems.mjs';
import { modelTableProblems } from './lib/briefing/modelTable.mjs';
import { readFrozenCases } from './lib/caseIds/readFrozenCases.mjs';
import { reusedIdProblems } from './lib/caseIds/reusedIds.mjs';

const USAGE = 'Usage: node skills/qa-test-plan/scripts/check-briefing.mjs <feature-dir>';

async function readOptional(path) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function briefingCheck(featureDir, plan) {
  const briefingText = await readOptional(join(featureDir, 'briefing.md'));
  if (briefingText === null) return ['briefing.md is missing'];
  const planText = await readFile(join(featureDir, 'test-plan.md'), 'utf8');
  const coverageText = await readOptional(join(featureDir, 'model', 'coverage.md'));
  return [
    ...briefingProblems({ planText, briefingText, caseIds: plan.cases.map(({ id }) => id) }),
    ...modelTableProblems({ planText, briefingText, coverageText }),
  ];
}

async function checkFeature(featureDir) {
  const plan = await readPlan(featureDir);
  const { frozenCases, frozenIds, problems } = await readFrozenCases(featureDir);
  return [
    ...problems,
    ...await briefingCheck(featureDir, plan),
    ...reusedIdProblems({ frozenCases, frozenIds, planCases: plan.cases }),
  ];
}

async function main(args) {
  if (args.length !== 1) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const problems = await checkFeature(resolve(args[0]));
  process.stdout.write(`${JSON.stringify({ ok: problems.length === 0, problems })}\n`);
  return problems.length === 0 ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2))
    .then(code => { process.exitCode = code; })
    .catch(error => {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 3;
    });
}
