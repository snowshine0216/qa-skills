import { resolve } from 'node:path';
import { isMainModule } from '../isMainModule.mjs';
import { readPlan, isPlanApproved } from './readPlan.mjs';

export async function runCli(argv) {
  const [command, featureDir] = argv;
  if (argv.length !== 2 || command !== 'plan-approved') {
    return { exitCode: 3, output: { open: false, filePath: null, problem: 'Usage: plan-approved <featureDir>' } };
  }
  try {
    const plan = await readPlan(featureDir);
    const open = isPlanApproved(plan);
    return { exitCode: open ? 0 : 1, output: { open, status: plan.status, filePath: plan.filePath } };
  } catch (error) {
    return {
      exitCode: 3,
      output: {
        open: false, filePath: error.filePath ?? resolve(featureDir, 'test-plan.md'),
        problem: error.problem ?? error.message,
      },
    };
  }
}

if (isMainModule(import.meta.url)) {
  const result = await runCli(process.argv.slice(2));
  process.stdout.write(`${JSON.stringify(result.output)}\n`);
  process.exitCode = result.exitCode;
}
