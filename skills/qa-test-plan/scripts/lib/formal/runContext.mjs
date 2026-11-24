// Which feature folder and purpose a run-feature.sh run records. Pure.
import { basename, dirname, relative, isAbsolute } from 'node:path';

// --feature-dir wins; otherwise a module in <feature-dir>/model/ belongs to that feature folder.
export function featureDirOf({ spec, flag }) {
  if (flag) return flag;
  const dir = dirname(spec);
  return basename(dir) === 'model' ? dirname(dir) : null;
}

// --purpose wins; otherwise the base module itself is a base run and anything else a check.
export const purposeOf = ({ module, baseModule, flag }) => flag || (module === baseModule ? 'base' : 'check');

export function insideDir(path, dir) {
  const rel = relative(dir, path);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}
