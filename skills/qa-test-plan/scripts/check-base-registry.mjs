// Checks the behavior-model base registry (references/models/registry.json): every surface's files exist, its
// module declares the hooks of its contract, its backlog parses and its README states the registry's contract
// version. Feature modules passed as arguments must each EXTEND one registered base.
// I/O only; the logic lives in lib/registry/.
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFeatures, checkRegistry, surfaceFiles } from './lib/registry/checkRegistry.mjs';
import { parseRegistry } from './lib/registry/parseRegistry.mjs';

const USAGE = 'Usage: node skills/qa-test-plan/scripts/check-base-registry.mjs [--registry <registry.json>] [<Feature.tla> ...]';
export const DEFAULT_REGISTRY = fileURLToPath(new URL('../references/models/registry.json', import.meta.url));

class UsageError extends Error {}

function parseArgs(args) {
  const at = args.indexOf('--registry');
  const registryPath = at < 0 ? DEFAULT_REGISTRY : args[at + 1];
  const rest = at < 0 ? args : args.filter((_, k) => k !== at && k !== at + 1);
  if (!registryPath || rest.some(arg => arg.startsWith('--'))) throw new UsageError(USAGE);
  return { registryPath: resolve(registryPath), features: rest.map(path => resolve(path)) };
}

const readIfPresent = path => readFile(path, 'utf8').catch(() => undefined);

async function readRegistry(registryPath) {
  const text = await readFile(registryPath, 'utf8').catch(error => {
    throw new UsageError(`cannot read ${registryPath} (${error.code ?? error.message})`);
  });
  const { registry, problems } = parseRegistry(text);
  if (problems.length > 0) throw new UsageError(problems.join('\n'));
  return registry;
}

async function readSurfaceFiles(registry, root) {
  const paths = registry.surfaces.flatMap(surface => Object.values(surfaceFiles(surface)));
  const entries = await Promise.all(paths.map(async path => [path, await readIfPresent(join(root, path))]));
  return Object.fromEntries(entries.filter(([, text]) => text !== undefined));
}

async function readFeatures(paths) {
  return Promise.all(paths.map(async path => ({ path, text: await readIfPresent(path) })));
}

async function main(args) {
  const { registryPath, features } = parseArgs(args);
  const registry = await readRegistry(registryPath);
  const [files, modules] = await Promise.all([readSurfaceFiles(registry, dirname(registryPath)), readFeatures(features)]);
  const unreadable = modules.filter(m => m.text === undefined).map(m => `${m.path}: cannot read the feature module`);
  const featureCheck = checkFeatures({ registry, features: modules.filter(m => m.text !== undefined) });
  const problems = [...checkRegistry({ registry, files }), ...unreadable, ...featureCheck.problems];
  const report = { ok: problems.length === 0, surfaces: registry.surfaces.length, problems, warnings: featureCheck.warnings };
  process.stdout.write(`${JSON.stringify(report)}\n`);
  return report.ok ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2))
    .then(code => { process.exitCode = code; })
    .catch(error => {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = error instanceof UsageError ? 2 : 3;
    });
}
