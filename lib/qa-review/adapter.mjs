// assertAdapter: interface check for a report-type adapter. Pure; returns
// { ok, errors } like every validator (the name follows the spec; it never throws).
import { ADAPTER_ID_PATTERN } from './ids.mjs';
import { check, isNonEmptyString, isObject, notAnObject, result } from './validate.mjs';

export const ADAPTER_FUNCTIONS = Object.freeze(['snapshot', 'gather', 'extract', 'judgeContext']);

export const assertAdapter = (adapter) => {
  if (!isObject(adapter)) return notAnObject('adapter');
  return result([
    ...check(typeof adapter.id === 'string' && ADAPTER_ID_PATTERN.test(adapter.id), 'id', 'must match ^[a-z0-9-]+$'),
    ...ADAPTER_FUNCTIONS.flatMap((key) => check(typeof adapter[key] === 'function', key, 'must be a function')),
    ...check(isNonEmptyString(adapter.rulePack), 'rulePack', 'must be a non-empty string'),
  ]);
};
