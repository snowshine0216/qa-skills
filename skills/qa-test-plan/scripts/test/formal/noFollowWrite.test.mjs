// writeNoFollow: the record writers never write through a symlink planted where a record goes (O_NOFOLLOW).
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeNoFollow } from '../../lib/formal/noFollowWrite.mjs';

describe('writeNoFollow', () => {
  let dir;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'no-follow-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('creates, then truncates and replaces a regular file', () => {
    writeNoFollow(join(dir, 'a.json'), 'first, longer\n');
    writeNoFollow(join(dir, 'a.json'), 'second\n');
    expect(readFileSync(join(dir, 'a.json'), 'utf8')).toBe('second\n');
  });

  it('appends with append: true', () => {
    writeNoFollow(join(dir, 'a.jsonl'), '1\n', { append: true });
    writeNoFollow(join(dir, 'a.jsonl'), '2\n', { append: true });
    expect(readFileSync(join(dir, 'a.jsonl'), 'utf8')).toBe('1\n2\n');
  });

  it.each([false, true])('refuses a planted symlink and leaves its target alone (append: %s)', (append) => {
    const target = join(dir, 'target.txt');
    writeFileSync(target, 'keep');
    symlinkSync(target, join(dir, 'record'));
    expect(() => writeNoFollow(join(dir, 'record'), 'evil', { append })).toThrow(/ELOOP|symbolic link/);
    expect(readFileSync(target, 'utf8')).toBe('keep');
  });
});
