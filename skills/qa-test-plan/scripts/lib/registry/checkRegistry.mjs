// Pure: check each registered surface against its files. files maps a path relative to the registry folder to
// its text (absent = missing). Returns a list of problems; empty means the registry holds.
import { parseBacklog } from './parseBacklog.mjs';
import { moduleOf, resolveBase } from './resolveBase.mjs';
import { declaredConstants } from './tlaConstants.mjs';

const CONTRACT_VERSION = /Contract version \*\*([^*\s]+)\*\*/;
const compact = text => text.replace(/\s+/g, '');

export const surfaceFiles = surface => ({
  module: `${surface.dir}/${surface.module}.tla`,
  view: `${surface.dir}/${surface.view}`,
  probes: `${surface.dir}/${surface.probes}`,
  backlog: `${surface.dir}/${surface.backlog}`,
  readme: `${surface.dir}/README.md`,
});

function moduleProblems(surface, path, tla, hooks) {
  const name = moduleOf(tla);
  if (name !== surface.module) return [`${path} declares MODULE ${name ?? '(none)'}, not ${surface.module}`];
  const declared = new Set(declaredConstants(tla));
  return hooks.filter(hook => !declared.has(compact(hook)))
    .map(hook => `${surface.module} does not declare hook ${hook} of contract ${surface.contract}`);
}

function readmeProblems(surface, text) {
  const version = CONTRACT_VERSION.exec(text)?.[1];
  if (!version) return ['README states no contract version (Contract version **<id>**)'];
  return version === surface.contract ? [] : [`README contract version ${version} differs from the registry (${surface.contract})`];
}

function surfaceProblems(surface, files, contracts) {
  const paths = surfaceFiles(surface);
  const missing = Object.values(paths).filter(path => files[path] === undefined).map(path => `${path} is missing`);
  const has = key => files[paths[key]] !== undefined;
  const hooks = contracts[surface.contract]?.hooks ?? [];
  return [
    ...missing,
    ...(has('module') ? moduleProblems(surface, paths.module, files[paths.module], hooks) : []),
    ...(has('readme') ? readmeProblems(surface, files[paths.readme]) : []),
    ...(has('backlog') ? parseBacklog(files[paths.backlog]).problems : []),
  ].map(problem => `${surface.id}: ${problem}`);
}

export function checkRegistry({ registry, files }) {
  return registry.surfaces.flatMap(surface => surfaceProblems(surface, files, registry.contracts ?? {}));
}

const RESOLVE_ERRORS = {
  EXTENDS_NO_BASE: registry => `EXTENDS names no registered base (${registry.surfaces.map(s => s.module).join(', ')})`,
  EXTENDS_MANY_BASES: () => 'EXTENDS names more than one registered base',
};

// Feature modules ([{ path, text }]) must each resolve to one registered base; a candidate base is a warning.
export function checkFeatures({ registry, features }) {
  const results = features.map(({ path, text }) => ({ path, ...resolveBase(text, registry) }));
  return {
    problems: results.filter(r => r.error).map(r => `${r.path}: ${RESOLVE_ERRORS[r.error](registry)}`),
    warnings: results.filter(r => r.surface?.status === 'candidate')
      .map(r => `${r.path}: base ${r.surface.id} is a candidate; plans use active bases only`),
  };
}
