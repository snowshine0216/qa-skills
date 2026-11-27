// exploreAttemptsOf (X7a; SPEC-nft-tab-layout L5): a session attempt carries thinking_effort when the clipped
// session usage knows it, and has no such key otherwise. Pure: real values, no mocks.
import { describe, expect, it } from 'vitest';
import { exploreAttemptsOf } from '../../lib/metrics/attempts.mjs';
import { T, entry } from './fixtures.mjs';

const session = (usage) => ({ sessionId: 's1', runtime: 'claude', startedAt: T('10:15:00'), endedAt: T('10:45:00'), usage });
const usageOf = (patch = {}) => ({ main: [entry('10:20:00', 1000, 100)], active: null, subagents: [], ...patch });
const attemptsOf = (sessions) => exploreAttemptsOf({ sessions, status: 'ok', activity: [] });

describe('exploreAttemptsOf: thinking effort', () => {
  it('a session whose usage carries thinkingEffort → the attempt has thinking_effort', () => {
    const [attempt] = attemptsOf([session(usageOf({ thinkingEffort: 'high/xhigh' }))]);
    expect(attempt.thinking_effort).toBe('high/xhigh');
  });
  it('a session with no known effort, or no usage at all → no thinking_effort key', () => {
    const attempts = attemptsOf([session(usageOf()), session(null)]);
    expect(attempts).toHaveLength(2);
    attempts.forEach((a) => expect(a).not.toHaveProperty('thinking_effort'));
  });
});
