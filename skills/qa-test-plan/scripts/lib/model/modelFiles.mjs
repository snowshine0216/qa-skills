// Which files in a model folder make up the feature module, and which registered base it EXTENDS.
// Pure: takes [{ name, text? }] (text for .tla) and the base registry.
import { moduleOf, resolveBase } from '../registry/resolveBase.mjs';

// The .tla files written on a registered base, with their surface; a copy of a base module itself is not one.
export function featureModules(files, registry) {
  const bases = new Set(registry.surfaces.map(s => s.module));
  return files.filter(f => f.name.endsWith('.tla') && !bases.has(moduleOf(f.text ?? '')))
    .map(f => ({ name: f.name, surface: resolveBase(f.text ?? '', registry).surface }))
    .filter(f => f.surface);
}

export function modelFiles(files, registry) {
  const names = new Set(files.map(f => f.name));
  const specs = featureModules(files, registry);
  const bases = registry.surfaces.map(s => s.module).join(', ');
  if (specs.length === 0) throw new Error(`no .tla module that EXTENDS a registered base (${bases})`);
  if (specs.length > 1) throw new Error(`more than one module extends a registered base: ${specs.map(s => s.name).join(', ')}`);
  const [{ name: spec, surface }] = specs;
  const cfg = spec.replace(/\.tla$/, '.cfg');
  if (!names.has(cfg)) throw new Error(`${cfg} is missing`);
  const views = files.map(f => f.name).filter(name => /^view.+\.ts$/.test(name) && name !== surface.view);
  if (views.length !== 1) throw new Error(views.length ? `more than one feature view: ${views.join(', ')}` : 'no feature view (view-*.ts)');
  return { spec, cfg, view: views[0], surface };
}
