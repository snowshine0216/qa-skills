// Pure: sha256 of each behavior-model file at freeze time, so a later change to the feature module or to the
// base it was written on is visible. Takes [{ name, content }] (string or Buffer).
import { createHash } from 'node:crypto';

// The base files a feature module depends on (it EXTENDS the module and imports the view).
export const BASE_MODEL_FILES = Object.freeze(['ReportWorkingInstance.tla', 'view.ts']);

const sha256 = content => createHash('sha256').update(content).digest('hex');

const byName = files => Object.fromEntries([...files]
  .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  .map(({ name, content }) => [name, sha256(content)]));

export function modelHashes({ feature, base }) {
  return { feature: byName(feature), base: byName(base) };
}
