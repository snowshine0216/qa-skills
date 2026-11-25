// Observed values as TLA+ text, for trace modules. Pure. (Reading TLC-printed values: lib/model/tlaValue.mjs.)
// renderValue: a string (escaped), a boolean, or a string list as a sorted set; renderRecord: an observation.

const escape = text => text.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

export function renderValue(value) {
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (Array.isArray(value)) return `{${[...new Set(value)].sort().map(renderValue).join(', ')}}`;
  return `"${escape(String(value))}"`;
}

export function renderRecord(obs) {
  const fields = Object.entries(obs);
  if (fields.length === 0) return '[f \\in {} |-> TRUE]';
  return `[${fields.map(([name, value]) => `${name} |-> ${renderValue(value)}`).join(', ')}]`;
}
