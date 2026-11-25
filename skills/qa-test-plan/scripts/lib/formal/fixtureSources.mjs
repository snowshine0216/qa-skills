// The sources a formal-fixture-catalog/v1 names, and whether each resolves to one strategy-object-inventory row.
// Pure: the caller reads the rows through the inventory's query verb. A source resolves when a row has the same
// (folder_path, name), case-insensitive like the inventory merge key, and the same object_id. Builtin sources
// (Create New > Blank Report) have no inventory object and are listed apart.

const key = ref => `${String(ref.folder_path ?? '').toLowerCase()}\u0000${String(ref.name ?? '').toLowerCase()}`;
const strip = ({ role, ...ref }) => ref;

function collect(sources, fixture) {
  const all = [fixture.source, ...(fixture.extraSources ?? [])].filter(Boolean);
  return all.reduce((acc, source) => {
    const ref = strip(source);
    const id = source.kind === 'builtin' ? `builtin\u0000${source.name}` : key(source);
    const seen = acc.get(id);
    const fixtures = seen && !seen.fixtures.includes(fixture.id) ? [...seen.fixtures, fixture.id] : seen?.fixtures ?? [fixture.id];
    return new Map(acc).set(id, { ...ref, fixtures });
  }, sources);
}

export function sourceRefs(catalog) {
  const refs = [...(catalog.fixtures ?? []).reduce(collect, new Map()).values()];
  return {
    inventory: refs.filter(ref => ref.kind === 'inventory'),
    builtin: refs.filter(ref => ref.kind === 'builtin'),
  };
}

function resolveOne(ref, rowsByKey) {
  const row = rowsByKey.get(key(ref));
  if (!row) return { ...ref, reason: 'not in the inventory' };
  if (row.object_id !== ref.object_id) return { ...ref, reason: `object_id differs (inventory ${row.object_id})` };
  return null;
}

export function resolveSources(refs, rows) {
  const rowsByKey = new Map(rows.map(row => [key(row), row]));
  const results = refs.map(ref => [ref, resolveOne(ref, rowsByKey)]);
  return {
    resolved: results.filter(([, miss]) => miss === null).map(([ref]) => ref),
    unresolved: results.filter(([, miss]) => miss !== null).map(([, miss]) => miss),
  };
}
