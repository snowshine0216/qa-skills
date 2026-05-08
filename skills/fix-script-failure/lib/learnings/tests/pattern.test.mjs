import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readPattern, writePattern, listPatternFiles } from '../pattern.mjs';

let root;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'learnings-test-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('readPattern', () => {
  it('reads a pattern file with frontmatter and body', () => {
    const file = join(root, 'p.md');
    writeFileSync(file, `---\nid: foo/bar\nhits: 0\n---\n\n# Body\n`);
    const { data, body } = readPattern(file);
    expect(data.id).toBe('foo/bar');
    expect(data.hits).toBe(0);
    expect(body.trim()).toBe('# Body');
  });
});

describe('writePattern', () => {
  it('writes valid frontmatter that parses back identically', () => {
    const file = join(root, 'p.md');
    const data = { id: 'foo/bar', hits: 1, error_signatures: ['x', 'y'] };
    writePattern(file, data, '# Body\n');
    const reread = readPattern(file);
    expect(reread.data).toEqual(data);
    expect(reread.body.trim()).toBe('# Body');
  });
});

describe('listPatternFiles', () => {
  it('returns *.md files recursively under patterns/', () => {
    mkdirSync(join(root, 'patterns', 'cat-a'), { recursive: true });
    mkdirSync(join(root, 'patterns', 'cat-b'), { recursive: true });
    writeFileSync(join(root, 'patterns', 'cat-a', 'one.md'), '---\nid: a/one\n---\n');
    writeFileSync(join(root, 'patterns', 'cat-b', 'two.md'), '---\nid: b/two\n---\n');
    writeFileSync(join(root, 'patterns', 'cat-a', 'note.txt'), 'ignored');

    const files = listPatternFiles(root).sort();
    expect(files).toEqual([
      join(root, 'patterns', 'cat-a', 'one.md'),
      join(root, 'patterns', 'cat-b', 'two.md'),
    ]);
  });

  it('returns empty list when patterns/ does not exist', () => {
    expect(listPatternFiles(root)).toEqual([]);
  });
});
