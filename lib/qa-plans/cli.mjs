import { resolve } from 'node:path';
import { isMainModule } from '../isMainModule.mjs';
import { readPlan, isPlanApproved } from './readPlan.mjs';
import { readRun, realDefectRows, approvedAutomationRows, validateRunDir } from './readRun.mjs';

const COMMANDS = ['plan-approved', 'defects-real', 'automation-approved', 'validate-run'];
const USAGE = 'Usage: plan-approved <featureDir> | defects-real <runDir> | automation-approved <runDir> | validate-run <runDir>';

async function validateRunCommand(runDir) {
  try {
    const result = await validateRunDir(runDir);
    return { exitCode: result.ok ? 0 : 1, output: result };
  } catch (error) {
    const problem = error.problem ?? error.message;
    return { exitCode: 3, output: { ok: false, filePath: error.filePath ?? resolve(runDir, 'test-results.md'), problems: [{ file: 'test-results.md', problem }] } };
  }
}

async function gateCommand(command, featureDir) {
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
}

export async function runCli(argv) {
  const [command, featureDir] = argv;
  if (argv.length !== 2 || !COMMANDS.includes(command)) {
    return { exitCode: 3, output: { open: false, filePath: null, problem: USAGE } };
  }
  if (command === 'validate-run') return validateRunCommand(featureDir);
  try {
    return await gateCommand(command, featureDir);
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
