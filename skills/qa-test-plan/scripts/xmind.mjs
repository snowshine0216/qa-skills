import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportPlanToXmind } from './lib/xmind/xmindExport.mjs';

async function main(args) {
  if (args.length !== 2) {
    throw new Error('Usage: node skills/qa-test-plan/scripts/xmind.mjs <feature-dir> <output.xmind>');
  }
  const output = await exportPlanToXmind(args[0], args[1]);
  process.stdout.write(`Wrote ${output}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
