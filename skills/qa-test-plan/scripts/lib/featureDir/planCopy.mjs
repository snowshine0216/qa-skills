// The frozen AI draft is write-once (freeze-draft.mjs); a copy must never replace a different one.
const FROZEN_FILES = new Set(['draft.frozen.md', 'draft.frozen.json']);

const MODES = {
  // clone -> canonical: the clone holds the newer work, except for the write-once freeze.
  sync: path => FROZEN_FILES.has(path),
  // canonical -> clone: never clobber work already in the clone.
  seed: () => true,
};

/**
 * Decide which files to copy between two feature folders.
 * `source` and `dest` map a feature-relative path to a content digest.
 * Returns sorted { copy, unchanged, conflicts }; any conflict means the caller copies nothing.
 */
export function planCopy({ source, dest, mode }) {
  const isProtected = MODES[mode];
  if (!isProtected) throw new Error(`unknown copy mode ${JSON.stringify(mode)}: use sync or seed`);
  const paths = [...source.keys()].sort();
  const differs = path => dest.has(path) && dest.get(path) !== source.get(path);
  return {
    copy: paths.filter(path => !dest.has(path) || (differs(path) && !isProtected(path))),
    unchanged: paths.filter(path => dest.get(path) === source.get(path)),
    conflicts: paths.filter(path => differs(path) && isProtected(path)),
  };
}
