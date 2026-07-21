import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const { isMainModule } = await import('../isMainModule.mjs');

describe('isMainModule', () => {
  it('is true when argv[1] is the module itself', async () => {
    const root = await mkdtemp(join(tmpdir(), 'is-main-'));
    try {
      const file = join(root, 'entry.mjs');
      await writeFile(file, '// entry\n', 'utf8');
      expect(isMainModule(pathToFileURL(file).href, file)).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('is true when argv[1] reaches the module through a symlinked directory', async () => {
    // The case a plain equality check gets wrong, and the reason this helper
    // exists: `.claude/skills/<name>` -> `skills/<name>`.
    const root = await mkdtemp(join(tmpdir(), 'is-main-link-'));
    try {
      const realDir = join(root, 'real');
      await mkdir(realDir, { recursive: true });
      const realFile = join(realDir, 'entry.mjs');
      await writeFile(realFile, '// entry\n', 'utf8');

      const linkDir = join(root, 'linked');
      await symlink(realDir, linkDir, 'dir');

      // import.meta.url is always the REAL path; argv[1] is the path as typed.
      expect(isMainModule(pathToFileURL(realFile).href, join(linkDir, 'entry.mjs'))).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('is true for a relative argv[1]', async () => {
    const root = await mkdtemp(join(tmpdir(), 'is-main-rel-'));
    const cwd = process.cwd();
    try {
      const file = join(root, 'entry.mjs');
      await writeFile(file, '// entry\n', 'utf8');
      process.chdir(root);
      expect(isMainModule(pathToFileURL(file).href, './entry.mjs')).toBe(true);
    } finally {
      process.chdir(cwd);
      await rm(root, { recursive: true, force: true });
    }
  });

  it('is false when a different module was executed', async () => {
    const root = await mkdtemp(join(tmpdir(), 'is-main-other-'));
    try {
      const a = join(root, 'a.mjs');
      const b = join(root, 'b.mjs');
      await writeFile(a, '// a\n', 'utf8');
      await writeFile(b, '// b\n', 'utf8');
      expect(isMainModule(pathToFileURL(a).href, b)).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('is false for a same-named file in another directory', async () => {
    // The failure mode a bare `argv[1].includes('entry.mjs')` check would have:
    // another skill's identically-named entry point must not fire this one.
    const root = await mkdtemp(join(tmpdir(), 'is-main-samename-'));
    try {
      const dirA = join(root, 'skill-a');
      const dirB = join(root, 'skill-b');
      await mkdir(dirA, { recursive: true });
      await mkdir(dirB, { recursive: true });
      const a = join(dirA, 'entry.mjs');
      const b = join(dirB, 'entry.mjs');
      await writeFile(a, '// a\n', 'utf8');
      await writeFile(b, '// b\n', 'utf8');
      expect(isMainModule(pathToFileURL(a).href, b)).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('is false when the module was imported rather than executed', () => {
    // argv[1] absent: node -e, a REPL, or a test runner importing the module.
    expect(isMainModule('file:///some/module.mjs', undefined)).toBe(false);
    expect(isMainModule('file:///some/module.mjs', '')).toBe(false);
  });

  it('falls back to path comparison when the entry path does not exist', () => {
    // realpath throws on a missing path; the helper must not.
    expect(isMainModule('file:///nope/gone.mjs', '/nope/gone.mjs')).toBe(true);
    expect(isMainModule('file:///nope/gone.mjs', '/nope/other.mjs')).toBe(false);
  });

  it('does not throw on a malformed module URL', () => {
    expect(() => isMainModule('not-a-url', '/some/path.mjs')).not.toThrow();
    expect(isMainModule('not-a-url', '/some/path.mjs')).toBe(false);
  });
});
