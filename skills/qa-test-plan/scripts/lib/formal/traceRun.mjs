// I/O boundary for check-trace.mjs and trace-from-counterexample.mjs: finding a feature's model files and running
// a generated module through references/models/run-trace.sh. The logic lives in the pure trace modules.
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { featureModules } from '../model/modelFiles.mjs';
import { readRegistry, registryPath, surfaceDir } from '../registry/readRegistry.mjs';

const TOOLS_DIR = resolve(fileURLToPath(new URL('../../../references/models', import.meta.url)));

// An error the CLIs report with exit 2 (usage or layout).
export const layoutError = message => Object.assign(new Error(message), { exitCode: 2 });

const exists = path => stat(path).then(() => true, () => false);

async function tlaFiles(modelDir) {
  const names = await readdir(modelDir).catch(() => { throw layoutError(`cannot read ${modelDir}`); });
  return Promise.all(names.filter(name => name.endsWith('.tla'))
    .map(async name => ({ name, text: await readFile(join(modelDir, name), 'utf8') })));
}

// The feature module (the one .tla in <dir>/model/ written on a registered base), its cfg, its Obs module and the
// base module file. dir may be the feature folder or its model/ folder.
export async function locateFeature(dir) {
  const modelDir = (await exists(join(dir, 'model'))) ? join(dir, 'model') : dir;
  const registry = await readRegistry().catch(error => { throw layoutError(error.message); });
  const specs = featureModules(await tlaFiles(modelDir), registry);
  if (specs.length !== 1) {
    throw layoutError(`${modelDir}: want one module written on a registered base, found ${specs.length}`);
  }
  const [{ name, surface }] = specs;
  const feature = name.replace(/\.tla$/, '');
  const paths = { spec: join(modelDir, name), cfg: join(modelDir, `${feature}.cfg`), obs: join(modelDir, `${feature}Obs.tla`) };
  for (const path of [paths.cfg, paths.obs]) {
    if (!(await exists(path))) throw layoutError(`${path} is missing`);
  }
  return { modelDir, feature, ...paths, baseFile: join(surfaceDir(registryPath(), surface), `${surface.module}.tla`) };
}

const runTraceArgs = (model, top, { consts = [], init, next, invariant, label }) => [
  join(TOOLS_DIR, 'run-trace.sh'), model.spec, model.cfg, top, ...consts.flatMap(c => ['--const', c]),
  ...(init ? ['--init', init] : []), ...(next ? ['--next', next] : []),
  ...(invariant ? ['--invariant', invariant] : []), ...(label ? ['--name', label] : []),
];

// Writes module ({ name, text }) to a temp file, runs run-trace.sh on it and reads its tlc.out.
// options.workers sets TLC_WORKERS unless the environment sets it ("1" when neither does).
// Returns { out, text, wallMs }. run-trace.sh exit 2 is a layout error; exit 1 (no verdict) still returns text.
export async function runModule(model, module, options) {
  const work = await mkdtemp(join(tmpdir(), 'trace-module-'));
  try {
    const top = join(work, `${module.name}.tla`);
    await writeFile(top, module.text);
    const started = Date.now();
    const env = { ...process.env, TLC_WORKERS: process.env.TLC_WORKERS || options.workers || '1' };
    const result = spawnSync('bash', runTraceArgs(model, top, options), { encoding: 'utf8', env });
    const wallMs = Date.now() - started;
    if (result.error) throw new Error(`cannot run run-trace.sh: ${result.error.message}`);
    if (result.status === 2) throw layoutError((result.stderr ?? '').trim() || 'run-trace.sh exited 2');
    const out = (result.stdout ?? '').trim().split('\n').pop();
    const text = out ? await readFile(join(out, 'tlc.out'), 'utf8').catch(() => null) : null;
    return { out, text, wallMs };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
