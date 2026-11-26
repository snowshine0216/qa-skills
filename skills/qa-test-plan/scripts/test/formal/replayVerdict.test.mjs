// replayVerdict: invalid sessions, when to stop, and the 2-of-3 verdict.
import { describe, expect, it } from 'vitest';
import { blockedLabel, invalidReason, needAnotherSession, replayVerdict } from '../../lib/formal/replayVerdict.mjs';

const s = (valid, reproduced = false) => ({ valid, reproduced });

describe('invalidReason', () => {
  it('names the infrastructure failures that make a session not count', () => {
    expect(invalidReason({ onAuth: true, editor: false, text: 'Login' })).toBe('login failed');
    expect(invalidReason({ onAuth: false, editor: false, text: 'Resource not found' })).toBe('app or object missing');
    expect(invalidReason({ onAuth: false, editor: false, text: 'Maximum number of interactive session per user for project exceeded' })).toBe('session cap');
    expect(invalidReason({ onAuth: false, editor: false, text: 'Session Timed Out' })).toBe('session timed out');
    expect(invalidReason({ onAuth: false, editor: false, text: '' })).toBe('editor did not load');
    expect(invalidReason({ onAuth: false, editor: true, text: '' })).toBeNull();
  });
});

describe('needAnotherSession', () => {
  it('runs until `runs` sessions are valid, with at most 3 extra attempts for invalid ones', () => {
    expect(needAnotherSession([], 3)).toBe(true);
    expect(needAnotherSession([s(true), s(true), s(true)], 3)).toBe(false);
    expect(needAnotherSession([s(false), s(true), s(true)], 3)).toBe(true);
    expect(needAnotherSession([s(false), s(false), s(false), s(true), s(true), s(false)], 3)).toBe(false);
  });
});

describe('replayVerdict', () => {
  it('CONFIRMED when at least 2 valid sessions reproduce', () => {
    expect(replayVerdict([s(true, true), s(false), s(true, true), s(true)], 3)).toBe('CONFIRMED');
  });
  it('NOT_CONFIRMED when 2 reproductions can no longer be reached', () => {
    expect(replayVerdict([s(true), s(true), s(true, true)], 3)).toBe('NOT_CONFIRMED');
    expect(replayVerdict([s(true), s(true)], 3)).toBe('NOT_CONFIRMED');
  });
  it('INCONCLUSIVE when too few sessions were valid to decide', () => {
    expect(replayVerdict([s(true, true), s(false), s(false)], 3)).toBe('INCONCLUSIVE');
    expect(replayVerdict([s(false), s(false)], 3)).toBe('INCONCLUSIVE');
  });
  it('only the first `runs` valid sessions count', () => {
    expect(replayVerdict([s(true), s(true), s(true), s(true, true), s(true, true)], 3)).toBe('NOT_CONFIRMED');
  });
});

describe('blockedLabel', () => {
  it('blocks what the D6 safety rules block (Save, Save As, Delete, Share ...) and allows Remove / Remove All / Don\'t Save', () => {
    expect(blockedLabel('Save')).toBe(true);
    expect(blockedLabel('Save As...')).toBe(true);
    expect(blockedLabel('Delete')).toBe(true);
    expect(blockedLabel('Log Out')).toBe(true);
    expect(blockedLabel('Remove All')).toBe(false);
    expect(blockedLabel("Don't Save")).toBe(false);
    expect(blockedLabel('Undo')).toBe(false);
    expect(blockedLabel('')).toBe(false);
  });
});
