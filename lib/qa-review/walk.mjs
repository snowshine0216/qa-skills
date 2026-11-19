// Deep walks over contract objects: placeholder strings and GUID values. Pure.
import { isResolved } from './field.mjs';

export const PLACEHOLDER_PATTERN = /<[a-z][\w-]*>/i;
export const GUID_PATTERN = /^[0-9A-F]{32}$/i;

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const childPath = (path, key) => (path === '' ? key : `${path}.${key}`);

// Every string leaf as { path, value }.
export const stringLeaves = (value, path = '') => {
  if (typeof value === 'string') return [{ path, value }];
  if (Array.isArray(value)) return value.flatMap((child, i) => stringLeaves(child, `${path}[${i}]`));
  if (!isPlainObject(value)) return [];
  return Object.entries(value).flatMap(([key, child]) => stringLeaves(child, childPath(path, key)));
};

export const placeholderErrors = (value) =>
  stringLeaves(value)
    .filter((leaf) => PLACEHOLDER_PATTERN.test(leaf.value))
    .map((leaf) => `${leaf.path}: contains an angle-bracket placeholder "${PLACEHOLDER_PATTERN.exec(leaf.value)[0]}"`);

// The value to check for a `guid` key: a resolved Field's value or a bare string.
const guidValue = (v) => {
  if (typeof v === 'string') return v;
  return isResolved(v) ? v.value : undefined;
};

const guidEntryErrors = (key, child, path) => {
  if (key !== 'guid') return [];
  const value = guidValue(child);
  if (value === undefined || (typeof value === 'string' && GUID_PATTERN.test(value))) return [];
  return [`${path}: GUID must be 32 hex characters, got ${JSON.stringify(value)}`];
};

// Every `guid` key at any depth must hold a 32-hex GUID (never coerced).
export const guidErrors = (value, path = '') => {
  if (Array.isArray(value)) return value.flatMap((child, i) => guidErrors(child, `${path}[${i}]`));
  if (!isPlainObject(value)) return [];
  return Object.entries(value).flatMap(([key, child]) => [
    ...guidEntryErrors(key, child, childPath(path, key)),
    ...guidErrors(child, childPath(path, key)),
  ]);
};
