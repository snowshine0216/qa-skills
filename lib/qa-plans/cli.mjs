import { resolve } from 'node:path';
import { isMainModule } from '../isMainModule.mjs';
import { readPlan, isPlanApproved } from './readPlan.mjs';
import { readRun, realDefectRows, approvedAutomationRows } from './readRun.mjs';

export async function runCli(argv) {
  const [command, featureDir] = argv;
  if (argv.length !== 2 || !['plan-approved', 'defects-real', 'automation-approved'].includes(command)) {
    return { exitCode: 3, output: { open: false, filePath: null, problem: 'Usage: plan-approved <featureDir> | defects-real <runDir> | automation-approved <runDir>' } };
  }
  try {
    if (command !== 'plan-approved') {
      const run = await readRun(featureDir);
      const gate = command === 'defects-real' ? realDefectRows : approvedAutomationRows;
      const rows = gate(run, { actionableOnly: true });
      const open = rows.length > 0;
      return { exitCode: open ? 0 : 1, output: { open, rows, filePath: run.filePath } };
    }
    const plan = await readPlan(featureDir);
    const open = isPlanApproved(plan);
    return { exitCode: open ? 0 : 1, output: { open, status: plan.status, filePath: plan.filePath } };
  } catch (error) {
    return {
      exitCode: 3,
      output: {
        open: false, filePath: error.filePath ?? resolve(featureDir, command === 'plan-approved' ? 'test-plan.md' : 'test-results.md'),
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
