// toPublic: the public (on-disk, shareable) form of any contract object. Pure.
//
// Choice: every object carrying `secret: true`, at any depth, is REPLACED by
// the frozen marker `{ redacted: true }` rather than omitted. The path stays
// visible (a reader can tell a password existed and was withheld) and the
// object keeps its shape. validateField() accepts the marker as a Field.

export const REDACTED = Object.freeze({ redacted: true });

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isSecretObject = (v) => isPlainObject(v) && v.secret === true;

export const toPublic = (value) => {
  if (Array.isArray(value)) return Object.freeze(value.map(toPublic));
  if (!isPlainObject(value)) return value;
  if (isSecretObject(value)) return REDACTED;
  return Object.freeze(
    Object.fromEntries(Object.entries(value).map(([key, child]) => [key, toPublic(child)])),
  );
};

const childPath = (path, key) => (path === '' ? key : `${path}.${key}`);

// Paths (`account.password`, `attempts[0].token`) of every secret object.
export const secretPaths = (value, path = '') => {
  if (Array.isArray(value)) return value.flatMap((child, i) => secretPaths(child, `${path}[${i}]`));
  if (!isPlainObject(value)) return [];
  if (isSecretObject(value)) return [path === '' ? '(root)' : path];
  return Object.entries(value).flatMap(([key, child]) => secretPaths(child, childPath(path, key)));
};

export const hasSecret = (value) => secretPaths(value).length > 0;
