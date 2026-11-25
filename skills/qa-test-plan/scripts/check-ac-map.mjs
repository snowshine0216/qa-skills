// Checks <feature-dir>/model/ac-map.md: every acceptance criterion the feature module, briefing.md or test-plan.md
// names (and every number in a declared "Source: ..., AC1..ACn" range) has a row; each row maps to a rule, reach
// target or action the module (or its base) defines, with INV_/REACH_ names checked as INVARIANT in the feature cfg,
// or to "not modelled: <reason>". Prints a one-line JSON summary. Exit 0 ok, 1 problems, 2 usage or layout.
// I/O only; the logic lives in lib/model/acMap.mjs.
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPlan } from '../../../lib/qa-plans/readPlan.mjs';
import { readAcMap } from './lib/model/acMapIo.mjs';
import { exists, LayoutError, locate } from './lib/model/graphIo.mjs';

const USAGE = 'Usage: node skills/qa-test-plan/scripts/check-ac-map.mjs <feature-dir>';

async function planCaseIds(featureDir) {
  if (!(await exists(join(featureDir, 'test-plan.md')))) return undefined;
  return (await readPlan(featureDir)).cases.map(({ id }) => id);
}

async function locateFeature(dir) {
  const model = await locate(dir);
  if (!model.featureDir) throw new LayoutError(`${dir}: check-ac-map needs a feature folder (<feature-dir>/model/), not a bare model folder`);
  return model;
}

async function main(args) {
  const [dir, ...rest] = args;
  if (!dir || dir.startsWith('--') || rest.length > 0) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const model = await locateFeature(resolve(dir));
  const caseIds = await planCaseIds(model.featureDir);
  const map = await readAcMap(model, caseIds);
  if (!map) throw new LayoutError(`${model.modelDir}: model/ac-map.md is missing; write one row per acceptance criterion`);
  const notModelled = map.rows.filter(row => row.notModelled !== null).length;
  const ok = map.problems.length === 0;
  process.stdout.write(`${JSON.stringify({ ok, acs: map.rows.length, notModelled, casesChecked: Boolean(caseIds), problems: map.problems })}\n`);
  return ok ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2))
    .then(code => { process.exitCode = code; })
    .catch(error => {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = error instanceof LayoutError ? 2 : 3;
    });
}
