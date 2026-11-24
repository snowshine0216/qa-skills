// Pure: sha256 of each behavior-model file at freeze time, so a later change to the feature module or to the
// base it was written on is visible. Takes [{ name, content }] (string or Buffer) and the registry surface the
// module EXTENDS (null when none). Base hashes stay keyed by file name, so moving a base folder is not drift.
import { createHash } from 'node:crypto';

// The base files a feature module depends on: it EXTENDS the module and imports the view, and the base cfg's
// INVARIANTs decide which broken rule is a base rule and which a feature rule.
export const baseModelFiles = surface => [`${surface.module}.tla`, surface.view, `${surface.module}.cfg`];

const sha256 = content => createHash('sha256').update(content).digest('hex');

const byName = files => Object.fromEntries([...files]
  .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  .map(({ name, content }) => [name, sha256(content)]));

// surfaceReason: why no surface resolved although model/ holds .tla files (absent otherwise).
export function modelHashes({ surface, surfaceReason, feature, base }) {
  return {
    surface: surface?.id ?? null, contract: surface?.contract ?? null,
    ...(surfaceReason ? { surfaceReason } : {}),
    feature: byName(feature), base: byName(base),
  };
}
