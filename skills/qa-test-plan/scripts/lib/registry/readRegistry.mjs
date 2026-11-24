// I/O boundary: read and validate the base registry. QA_MODELS_REGISTRY overrides the default path (tests and
// backtests); an entry's dir is relative to the registry's folder.
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRegistry } from './parseRegistry.mjs';

export const DEFAULT_REGISTRY = fileURLToPath(new URL('../../../references/models/registry.json', import.meta.url));

export class RegistryError extends Error {}

export const registryPath = (env = process.env) => resolve(env.QA_MODELS_REGISTRY || DEFAULT_REGISTRY);

// The absolute folder of a surface's base files.
export const surfaceDir = (path, surface) => resolve(dirname(path), surface.dir);

export async function readRegistry(path = registryPath()) {
  const text = await readFile(path, 'utf8').catch(error => {
    throw new RegistryError(`cannot read ${path} (${error.code ?? error.message})`);
  });
  const { registry, problems } = parseRegistry(text);
  if (problems.length > 0) throw new RegistryError(`${path}: ${problems.join('; ')}`);
  return registry;
}
