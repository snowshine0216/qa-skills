import { describe, it, expect } from 'vitest';
import {
  runtimeOf,
  stampFileName,
  holdsOtherSkill,
  buildStamp,
  isSkillName,
  isPhase,
} from '../session.mjs';

describe('runtimeOf', () => {
  it('detects Claude Code from CLAUDE_CODE_SESSION_ID', () => {
    expect(runtimeOf({ CLAUDE_CODE_SESSION_ID: 'abc-123' })).toEqual({ runtime: 'claude', sessionId: 'abc-123' });
  });

  it('prefers Claude over Codex when both are set', () => {
    const env = { CLAUDE_CODE_SESSION_ID: 'c1', CODEX_THREAD_ID: 't1' };
    expect(runtimeOf(env)).toEqual({ runtime: 'claude', sessionId: 'c1' });
  });

  it('detects Codex from CODEX_THREAD_ID before CODEX_SESSION_ID', () => {
    const env = { CODEX_THREAD_ID: 't1', CODEX_SESSION_ID: 's1' };
    expect(runtimeOf(env)).toEqual({ runtime: 'codex', sessionId: 't1' });
  });

  it('falls back to CODEX_SESSION_ID', () => {
    expect(runtimeOf({ CODEX_SESSION_ID: 's1' })).toEqual({ runtime: 'codex', sessionId: 's1' });
  });

  it('detects Grok from GROK_SESSION_ID', () => {
    expect(runtimeOf({ GROK_SESSION_ID: 'g-1' })).toEqual({ runtime: 'grok', sessionId: 'g-1' });
  });

  it('ranks Grok after Claude and Codex', () => {
    expect(runtimeOf({ GROK_SESSION_ID: 'g1', CLAUDE_CODE_SESSION_ID: 'c1' })).toEqual({ runtime: 'claude', sessionId: 'c1' });
    expect(runtimeOf({ GROK_SESSION_ID: 'g1', CODEX_SESSION_ID: 's1' })).toEqual({ runtime: 'codex', sessionId: 's1' });
  });

  it('trims values', () => {
    expect(runtimeOf({ CLAUDE_CODE_SESSION_ID: '  abc \n' })).toEqual({ runtime: 'claude', sessionId: 'abc' });
  });

  it('ignores empty and whitespace-only values', () => {
    const env = { CLAUDE_CODE_SESSION_ID: '   ', CODEX_THREAD_ID: '', CODEX_SESSION_ID: 's2' };
    expect(runtimeOf(env)).toEqual({ runtime: 'codex', sessionId: 's2' });
  });

  it('returns unknown with a null session id when nothing is set', () => {
    expect(runtimeOf({})).toEqual({ runtime: 'unknown', sessionId: null });
  });

  it('tolerates a missing env', () => {
    expect(runtimeOf(undefined)).toEqual({ runtime: 'unknown', sessionId: null });
  });
});

describe('stampFileName', () => {
  it('names the file after runtime and session id', () => {
    expect(stampFileName({ runtime: 'claude', sessionId: 'abc-123' })).toBe('session-claude-abc-123.json');
  });

  it('uses "unknown" when there is no session id', () => {
    expect(stampFileName({ runtime: 'unknown', sessionId: null })).toBe('session-unknown-unknown.json');
  });

  it('allows dots and underscores', () => {
    expect(stampFileName({ runtime: 'codex', sessionId: 'a.b_C-9' })).toBe('session-codex-a.b_C-9.json');
  });

  it.each(['../x', 'a/b', 'a\\b', 'a b', 'a\0b', 'é', ''])(
    'returns null for unsafe session id %j',
    (sessionId) => {
      expect(stampFileName({ runtime: 'claude', sessionId })).toBeNull();
    },
  );

  it('caps the session id at 128 characters', () => {
    expect(stampFileName({ runtime: 'claude', sessionId: 'a'.repeat(128) })).toBe(`session-claude-${'a'.repeat(128)}.json`);
    expect(stampFileName({ runtime: 'claude', sessionId: 'a'.repeat(129) })).toBeNull();
  });

  it('returns null for an unsafe runtime', () => {
    expect(stampFileName({ runtime: '../claude', sessionId: 'x' })).toBeNull();
  });

  it('adds the skill for a second skill of the same session', () => {
    expect(stampFileName({ runtime: 'claude', sessionId: 'abc-123', skill: 'automation-review-file' }))
      .toBe('session-claude-abc-123-automation-review-file.json');
  });

  it.each(['../x', 'a/b', 'A_B', 'a b', '', 'é', 42, null])('returns null for unsafe skill %j', (skill) => {
    expect(stampFileName({ runtime: 'claude', sessionId: 'abc-123', skill })).toBeNull();
  });

  it('checks runtime and session id with a skill too', () => {
    expect(stampFileName({ runtime: '../claude', sessionId: 'x', skill: 'rca' })).toBeNull();
    expect(stampFileName({ runtime: 'claude', sessionId: 'a/b', skill: 'rca' })).toBeNull();
  });
});

describe('holdsOtherSkill', () => {
  it('is true only when the prior stamp names a different skill', () => {
    expect(holdsOtherSkill({ skill: 'automation-review' }, 'automation-review-file')).toBe(true);
    expect(holdsOtherSkill({ skill: 'automation-review' }, 'automation-review')).toBe(false);
    expect(holdsOtherSkill(null, 'automation-review')).toBe(false);
    expect(holdsOtherSkill({}, 'automation-review')).toBe(false);
    expect(holdsOtherSkill({ skill: 42 }, 'automation-review')).toBe(false);
  });
});

describe('isSkillName / isPhase', () => {
  it.each(['qa-wdio-author', 'rca', 'a1-b2'])('accepts skill name %j', (s) => {
    expect(isSkillName(s)).toBe(true);
  });

  it.each(['', 'QA', 'a_b', 'a/b', '../x', 'a b', undefined, 42])('rejects skill name %j', (s) => {
    expect(isSkillName(s)).toBe(false);
  });

  it('accepts only start and end phases', () => {
    expect(isPhase('start')).toBe(true);
    expect(isPhase('end')).toBe(true);
    expect(isPhase('middle')).toBe(false);
    expect(isPhase(undefined)).toBe(false);
  });
});

describe('buildStamp', () => {
  const env = { CLAUDE_CODE_SESSION_ID: 'abc-123' };
  const base = { skill: 'qa-test-run', env };
  const T0 = '2026-11-16T01:00:00.000Z';
  const T0B = '2026-11-16T01:30:00.000Z';
  const T1 = '2026-11-16T02:00:00.000Z';
  const T2 = '2026-11-16T03:00:00Z';
  const T3 = '2026-11-16T04:00:00.000Z';

  it('start with no prior sets startedAt and a null endedAt, and records no cwd', () => {
    expect(buildStamp({ ...base, cwd: '/Users/someone/work', now: T1, phase: 'start', prior: null })).toEqual({
      schema: 1,
      skill: 'qa-test-run',
      runtime: 'claude',
      sessionId: 'abc-123',
      startedAt: T1,
      endedAt: null,
    });
  });

  it('start on an existing stamp keeps prior startedAt and endedAt', () => {
    const prior = { startedAt: T0, endedAt: T0B };
    const stamp = buildStamp({ ...base, now: T2, phase: 'start', prior });
    expect(stamp.startedAt).toBe(T0);
    expect(stamp.endedAt).toBe(T0B);
  });

  it('end keeps prior startedAt and sets endedAt', () => {
    const prior = { startedAt: T1, endedAt: null };
    const stamp = buildStamp({ ...base, now: T3, phase: 'end', prior });
    expect(stamp.startedAt).toBe(T1);
    expect(stamp.endedAt).toBe(T3);
  });

  it('end with no prior leaves startedAt null', () => {
    const stamp = buildStamp({ ...base, now: T3, phase: 'end', prior: null });
    expect(stamp.startedAt).toBeNull();
    expect(stamp.endedAt).toBe(T3);
  });

  it('records an unknown runtime with a null session id', () => {
    const stamp = buildStamp({ ...base, env: {}, now: T1, phase: 'start', prior: null });
    expect(stamp.runtime).toBe('unknown');
    expect(stamp.sessionId).toBeNull();
  });

  it('returns null for an invalid phase', () => {
    expect(buildStamp({ ...base, now: T1, phase: 'middle', prior: null })).toBeNull();
  });

  it('ignores prior timestamps that are not strings', () => {
    const stamp = buildStamp({ ...base, now: T1, phase: 'start', prior: { startedAt: 7, endedAt: {} } });
    expect(stamp.startedAt).toBe(T1);
    expect(stamp.endedAt).toBeNull();
  });

  it.each(['secret note T 2026-01-01', '2026-11-16T01:00:00+08:00', '2026-11-16 01:00:00Z', 'T0'])(
    'ignores a prior timestamp that is not strict ISO UTC: %j',
    (bad) => {
      const stamp = buildStamp({ ...base, now: T1, phase: 'start', prior: { startedAt: bad, endedAt: bad } });
      expect(stamp.startedAt).toBe(T1);
      expect(stamp.endedAt).toBeNull();
    },
  );

  it('never mutates its inputs and returns a new object', () => {
    const prior = Object.freeze({ startedAt: T0, endedAt: null, extra: 1 });
    const frozenEnv = Object.freeze({ ...env });
    const stamp = buildStamp({ ...base, env: frozenEnv, now: T3, phase: 'end', prior });
    expect(stamp).not.toBe(prior);
    expect(prior).toEqual({ startedAt: T0, endedAt: null, extra: 1 });
    expect(stamp).not.toHaveProperty('extra');
  });
});
