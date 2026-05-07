export function globToRegex(glob) {
  // Tokenize on **, *, and literal chunks. Order matters: ** before *.
  let re = '^';
  let i = 0;
  while (i < glob.length) {
    if (glob.slice(i, i + 3) === '**/') {
      re += '(?:.*/)?';
      i += 3;
    } else if (glob.slice(i, i + 3) === '/**') {
      re += '(?:/.*)?';
      i += 3;
    } else if (glob[i] === '*') {
      re += '[^/]*';
      i += 1;
    } else {
      // Escape regex metachars in the literal char
      const c = glob[i];
      re += /[.+?^${}()|[\]\\]/.test(c) ? `\\${c}` : c;
      i += 1;
    }
  }
  re += '$';
  return new RegExp(re);
}

export function matchesAnyGlob(specFile, globs) {
  if (!specFile || !Array.isArray(globs) || globs.length === 0) return false;
  return globs.some((g) => globToRegex(g).test(specFile));
}
