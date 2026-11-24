// Pure: which registered base a TLA+ module is written on, read from its EXTENDS line. The base module itself
// resolves to its own surface, so the tools can run the base alone.

const stripComment = line => line.replace(/\\\*.*$/, '');

export const extendsOf = tla => {
  const line = /^\s*EXTENDS\s+([^\n]+)/m.exec(tla)?.[1];
  if (!line) return [];
  return stripComment(line).split(',').map(name => name.trim()).filter(Boolean);
};

export const moduleOf = tla => /^-{4,}\s*MODULE\s+(\w+)\s*-{4,}/m.exec(tla)?.[1] ?? null;

export const resolveBase = (tla, registry) => {
  const names = new Set([...extendsOf(tla), moduleOf(tla)]);
  const hits = registry.surfaces.filter(surface => names.has(surface.module));
  if (hits.length !== 1) return { error: hits.length ? 'EXTENDS_MANY_BASES' : 'EXTENDS_NO_BASE' };
  return { surface: hits[0] };
};
