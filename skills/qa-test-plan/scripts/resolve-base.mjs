// Prints the registered base a TLA+ module is written on, found from its EXTENDS line, as one tab-separated line:
// id, absolute base folder, module, view, status, contract. Used by references/models/resolve-base.sh.
// Exit 0 resolved (a candidate base also warns on stderr), 2 usage, no base, more than one, or a bad registry.
// I/O only; the logic lives in lib/registry/.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFeatures } from './lib/registry/checkRegistry.mjs';
import { readRegistry, registryPath, surfaceDir } from './lib/registry/readRegistry.mjs';
import { resolveBase } from './lib/registry/resolveBase.mjs';

const USAGE = 'Usage: node skills/qa-test-plan/scripts/resolve-base.mjs <Module.tla>';

async function main(args) {
  if (args.length !== 1) throw new Error(USAGE);
  const path = resolve(args[0]);
  const text = await readFile(path, 'utf8').catch(() => { throw new Error(`resolve-base: cannot read ${path}`); });
  const regPath = registryPath();
  const registry = await readRegistry(regPath);
  const { problems, warnings } = checkFeatures({ registry, features: [{ path, text }] });
  if (problems.length > 0) throw new Error(`resolve-base: ${problems[0]} (registry ${regPath})`);
  warnings.forEach(warning => process.stderr.write(`resolve-base: warning: ${warning}\n`));
  const { surface } = resolveBase(text, registry);
  const fields = [surface.id, surfaceDir(regPath, surface), surface.module, surface.view, surface.status, surface.contract];
  process.stdout.write(`${fields.join('\t')}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 2;
  });
}
