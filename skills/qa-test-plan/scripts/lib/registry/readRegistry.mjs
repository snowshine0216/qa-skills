// I/O boundary: read and validate the base registry. QA_MODELS_REGISTRY overrides the default path (tests and
// backtests); an entry's dir is relative to the registry's folder.
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRegistry } from './parseRegistry.mjs';

export const DEFAULT_REGISTRY = fileURLToPath(new URL('../../../references/models/registry.json', import.meta.url));

export class RegistryError extends Error {}

export const registryPath = (env = process.env) => resolve(env.QA_MODELS_REGISTRY || DEFAULT_REGISTRY);

// One plain folder name beside registry.json (the scorecard's base reader applies the same rule).
export const SAFE_NAME = /^(?!\.\.?$)[\w.-]+$/;

// The absolute folder of a surface's base files; a dir that is not a plain folder name is refused.
export const surfaceDir = (path, surface) => {
  if (typeof surface.dir !== 'string' || !SAFE_NAME.test(surface.dir)) {
    throw new RegistryError(`surface ${surface.id}: dir ${JSON.stringify(surface.dir)} is not a plain folder name beside ${path}`);
  }
  return resolve(dirname(path), surface.dir);
};

export async function readRegistry(path = registryPath()) {
  const text = await readFile(path, 'utf8').catch(error => {
    throw new RegistryError(`cannot read ${path} (${error.code ?? error.message})`);
  });
  const { registry, problems } = parseRegistry(text);
  if (problems.length > 0) throw new RegistryError(`${path}: ${problems.join('; ')}`);
  return registry;
}
