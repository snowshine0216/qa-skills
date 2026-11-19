// Small shared helpers for the qa-review/v1 validators. Pure; never throw.

export const API_VERSION = 'qa-review/v1';
export const SHA8_PATTERN = /^[0-9a-f]{8}$/;

const ISO_UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

export const result = (errors) => Object.freeze({ ok: errors.length === 0, errors: Object.freeze([...errors]) });

export const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const isNonEmptyString = (v) => typeof v === 'string' && v.trim() !== '';
export const isSha8 = (v) => typeof v === 'string' && SHA8_PATTERN.test(v);

export const isIsoUtc = (v) => typeof v === 'string' && ISO_UTC_PATTERN.test(v) && !Number.isNaN(Date.parse(v));

export const join = (prefix, key) => (prefix === '' ? key : `${prefix}.${key}`);

// [] when `ok`, otherwise [`<path>: <message>`].
export const check = (ok, path, message) => (ok ? [] : [`${path}: ${message}`]);

export const checkEnum = (value, allowed, path) =>
  check(allowed.includes(value), path, `must be one of ${allowed.map(String).join(', ')}`);

export const checkHeader = (obj, kind) => [
  ...check(obj.apiVersion === API_VERSION, 'apiVersion', `must be "${API_VERSION}"`),
  ...check(obj.kind === kind, 'kind', `must be "${kind}"`),
];

export const notAnObject = (name) => result([`${name}: must be an object`]);
