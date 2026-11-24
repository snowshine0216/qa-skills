// Pure: which registered base a TLA+ module is written on, read from its EXTENDS clause. The base module itself
// resolves to its own surface, so the tools can run the base alone.

// (* *) block comments (they nest in TLA+; the innermost go first), then \* line comments.
const BLOCK = /\(\*(?:(?!\(\*|\*\))[\s\S])*\*\)/g;
export const stripComments = tla => {
  const once = tla.replace(BLOCK, ' ');
  return once === tla ? tla.replace(/\\\*[^\n]*/g, '') : stripComments(once);
};

// EXTENDS takes a comma-separated list of names that may wrap over lines; it ends at the first name with no comma
// after it, so the next keyword or definition is never read as a module.
const EXTENDS = /^\s*EXTENDS\s+(\w+(?:\s*,\s*\w+)*)/m;

export const extendsOf = tla => {
  const list = EXTENDS.exec(stripComments(tla))?.[1];
  return list ? list.split(',').map(name => name.trim()).filter(Boolean) : [];
};

export const moduleOf = tla => /^-{4,}\s*MODULE\s+(\w+)\s*-{4,}/m.exec(tla)?.[1] ?? null;

export const resolveBase = (tla, registry) => {
  const names = new Set([...extendsOf(tla), moduleOf(tla)]);
  const hits = registry.surfaces.filter(surface => names.has(surface.module));
  if (hits.length !== 1) return { error: hits.length ? 'EXTENDS_MANY_BASES' : 'EXTENDS_NO_BASE' };
  return { surface: hits[0] };
};
