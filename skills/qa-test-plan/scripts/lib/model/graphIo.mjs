// Graph and view I/O shared by check-model-coverage.mjs and model-walks.mjs: find the feature module in a folder,
// dump its full TLC state graph, read the dump, load the reader views and list the base x feature arrows.
// I/O only; the logic lives in dotGraph.mjs, modelFiles.mjs and modelArrows.mjs.
import { spawnSync } from 'node:child_process';
import { copyFile, readdir, readFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseStateLabel, readDotLine } from './dotGraph.mjs';
import { modelFiles } from './modelFiles.mjs';
import { baseActionNames, modelArrows } from './modelArrows.mjs';
import { readRegistry, registryPath, surfaceDir } from '../registry/readRegistry.mjs';

const TOOLS_DIR = fileURLToPath(new URL('../../../references/models/', import.meta.url));

// A folder that does not hold a feature module the tools can use; the CLIs exit 2 on it.
export class LayoutError extends Error {}

export const exists = path => stat(path).then(() => true, () => false);

// A feature folder holds model/; a model folder is used as it is, and a folder named model belongs to the
// feature folder above it.
function featureDirOf(dir, modelDir) {
  if (modelDir !== dir) return dir;
  return basename(dir) === 'model' ? dirname(dir) : null;
}

export async function locate(dir) {
  const modelDir = (await exists(join(dir, 'model'))) ? join(dir, 'model') : dir;
  const names = await readdir(modelDir).catch(() => { throw new LayoutError(`cannot read ${modelDir}`); });
  const files = await Promise.all(names.map(async name =>
    (name.endsWith('.tla') ? { name, text: await readFile(join(modelDir, name), 'utf8') } : { name })));
  const registry = await readRegistry().catch(error => { throw new LayoutError(error.message); });
  try {
    const found = modelFiles(files, registry);
    return { featureDir: featureDirOf(dir, modelDir), modelDir, ...found, baseDir: surfaceDir(registryPath(), found.surface) };
  } catch (error) {
    throw new LayoutError(`${modelDir}: ${error.message}`);
  }
}

export function dumpGraph(model, work) {
  const out = join(work, 'graph');
  const result = spawnSync('bash', [join(TOOLS_DIR, 'dump-graph.sh'), join(model.modelDir, model.spec),
    join(model.modelDir, model.cfg), out], { encoding: 'utf8' });
  if (result.error) throw new Error(`cannot run dump-graph.sh: ${result.error.message}`);
  if (result.status !== 0) throw new Error((result.stderr ?? '').trim() || `dump-graph.sh exited ${result.status ?? result.signal}`);
  return join(out, 'graph.dot');
}

// nodes: id -> { vars, start } (start: TLC drew the state filled, an initial state); edges in file order.
export async function readGraph(dotFile) {
  const nodes = new Map();
  const edges = [];
  const cache = new Map();
  for await (const line of createInterface({ input: createReadStream(dotFile), crlfDelay: Infinity })) {
    const item = readDotLine(line);
    if (item?.node) nodes.set(item.node.id, { vars: parseStateLabel(item.node.label, cache), start: item.node.start });
    if (item?.edge) edges.push(item.edge);
  }
  return { nodes, edges };
}

// The views are TypeScript; Node strips the types (22.18+). The feature view imports the base view (./view.ts
// on report-editor), so both are copied side by side.
export async function loadViews(model, work) {
  const baseView = model.surface.view;
  await copyFile(join(model.baseDir, baseView), join(work, baseView));
  await copyFile(join(model.modelDir, model.view), join(work, model.view));
  const load = name => import(pathToFileURL(join(work, name)).href).catch(error => {
    throw new Error(`cannot load ${name} (${error.message}); the views need Node 22.18 or later`);
  });
  const [base, feature] = await Promise.all([load(baseView), load(model.view)]);
  return { base, feature };
}

// The graph, the views and the arrow rule's inputs (modelArrows.mjs arrowOf takes `views`).
export async function loadModel(model, work) {
  const [graph, loaded, baseTla] = await Promise.all([
    readGraph(dumpGraph(model, work)), loadViews(model, work), readFile(join(model.baseDir, `${model.surface.module}.tla`), 'utf8'),
  ]);
  const baseActions = new Set(baseActionNames(baseTla));
  const views = {
    varsOf: id => graph.nodes.get(id).vars,
    featureState: loaded.feature.state,
    baseState: loaded.base.state,
    featureStep: loaded.feature.step,
    isBaseAction: action => baseActions.has(action),
  };
  return { graph, views };
}

export async function arrowsOf(model, work) {
  const { graph, views } = await loadModel(model, work);
  return { arrows: modelArrows({ edges: graph.edges, ...views }), graphStates: graph.nodes.size };
}
