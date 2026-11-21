// Field<T>: a value with its source, or an explicit unresolved reason.
// Either form may carry `secret: true`. Pure.

const secretFlag = (opts) => (opts?.secret === true ? { secret: true } : {});

export const resolved = (value, source, opts) => Object.freeze({ value, source, ...secretFlag(opts) });
export const unresolved = (reason, opts) => Object.freeze({ unresolved: reason, ...secretFlag(opts) });
export const isResolved = (f) => f != null && Object.hasOwn(f, 'value');
export const display = (f) => (isResolved(f) ? f.value : `UNRESOLVED — ${f.unresolved}`);
export const isSecret = (f) => f != null && f.secret === true;

// The form toPublic() leaves where a secret field was (see redact.mjs).
export const isRedacted = (f) => f != null && f.redacted === true;

// Resolved only when every named input is resolved; `compute` receives the
// input values keyed by name and is not called otherwise.
export const derived = (inputs, compute) => {
  const names = Object.keys(inputs);
  const missing = names.filter((name) => !isResolved(inputs[name]));
  if (missing.length > 0) return unresolved(`need ${missing.join(', ')}`);
  const values = Object.fromEntries(names.map((name) => [name, inputs[name].value]));
  return resolved(compute(values), `derived:${names.join(',')}`);
};

const SOURCE_PATTERNS = Object.freeze([
  /^console:L\d+$/,
  /^spec:[^@\s]+@[0-9a-f]{8}(?::L\d+)?$/,
  /^constant:[\w$-]+(?:\.[\w$-]+)+$/,
  /^jenkins-api$/,
  /^spectre$/,
  /^derived:[\w.-]+(?:,[\w.-]+)*$/,
  // SPEC-hand-check F1h: the Library home the script opens an object from by name (decision 3), or
  // stays on without opening an object (decision b).
  /^library-home \((?:script opens "[^\n]*" by name|script stays on the Library home)\)$/,
]);

export const isKnownSource = (source) =>
  typeof source === 'string' && SOURCE_PATTERNS.some((pattern) => pattern.test(source));

const isObject = (f) => f !== null && typeof f === 'object' && !Array.isArray(f);

const resolvedErrors = (f, path) => {
  if (typeof f.source !== 'string') return [`${path}.source: must be a string`];
  return isKnownSource(f.source) ? [] : [`${path}.source: unknown source "${f.source}"`];
};

const unresolvedErrors = (f, path) =>
  typeof f.unresolved === 'string' && f.unresolved.trim() !== ''
    ? []
    : [`${path}.unresolved: must be a non-empty reason`];

// Errors for one Field at `path`; [] when valid. A redacted secret is valid.
export const validateField = (f, path) => {
  if (!isObject(f)) return [`${path}: must be a Field`];
  if (isRedacted(f)) return [];
  const hasValue = Object.hasOwn(f, 'value');
  const hasReason = Object.hasOwn(f, 'unresolved');
  if (hasValue && hasReason) return [`${path}: must be either resolved or unresolved`];
  if (hasValue) return resolvedErrors(f, path);
  if (hasReason) return unresolvedErrors(f, path);
  return [`${path}: must be a Field`];
};

export const isField = (f) => validateField(f, '').length === 0;
