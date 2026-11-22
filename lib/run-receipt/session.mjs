// Pure builders for the per-session run receipt (stage 2 spec §4.1).
// No I/O here: stamp.mjs is the only module that touches the filesystem.
// Only plain values reach a stamp: a session id of 1-128 safe characters, and times in strict
// ISO-8601 UTC (a prior time in any other form is dropped). The stamp carries no cwd.

const SCHEMA = 1;
const SAFE_ID = /^[A-Za-z0-9._-]{1,128}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const SKILL_NAME = /^[a-z0-9-]+$/;
const PHASES = Object.freeze(['start', 'end']);

// Ordered: the first non-empty variable wins.
const RUNTIME_SOURCES = Object.freeze([
  Object.freeze({ runtime: 'claude', key: 'CLAUDE_CODE_SESSION_ID' }),
  Object.freeze({ runtime: 'codex', key: 'CODEX_THREAD_ID' }),
  Object.freeze({ runtime: 'codex', key: 'CODEX_SESSION_ID' }),
  Object.freeze({ runtime: 'grok', key: 'GROK_SESSION_ID' }),
]);

const trimmed = (value) => (typeof value === 'string' ? value.trim() : '');

export const runtimeOf = (env) => {
  const source = env ?? {};
  const hit = RUNTIME_SOURCES.find(({ key }) => trimmed(source[key]) !== '');
  if (!hit) return { runtime: 'unknown', sessionId: null };
  return { runtime: hit.runtime, sessionId: trimmed(source[hit.key]) };
};

const isSafeId = (value) => typeof value === 'string' && SAFE_ID.test(value);

export const isSkillName = (value) => typeof value === 'string' && SKILL_NAME.test(value);

const isSafeSkill = (value) => isSkillName(value) && isSafeId(value);

// session-<runtime>-<id>.json, or session-<runtime>-<id>-<skill>.json when a skill is given (a second
// skill of the same session in the same run folder). Returns null when any part could escape the
// receipts folder.
export const stampFileName = ({ runtime, sessionId, skill }) => {
  const id = sessionId ?? 'unknown';
  if (!isSafeId(runtime) || !isSafeId(id)) return null;
  if (skill === undefined) return `session-${runtime}-${id}.json`;
  return isSafeSkill(skill) ? `session-${runtime}-${id}-${skill}.json` : null;
};

// The session's default file already holds another skill's stamp: the new skill gets its own file.
export const holdsOtherSkill = (prior, skill) => typeof prior?.skill === 'string' && prior.skill !== skill;

export const isPhase = (value) => PHASES.includes(value);

const isIsoUtc = (value) => typeof value === 'string' && ISO_UTC.test(value) && !Number.isNaN(Date.parse(value));

const priorTime = (prior, key) => {
  const value = prior?.[key];
  return isIsoUtc(value) ? value : null;
};

const timesFor = (phase, now, prior) => {
  const priorStart = priorTime(prior, 'startedAt');
  if (phase === 'end') return { startedAt: priorStart, endedAt: now };
  return { startedAt: priorStart ?? now, endedAt: priorTime(prior, 'endedAt') };
};

// Returns a new stamp, or null for an invalid phase. Never mutates inputs.
export const buildStamp = ({ skill, env, now, phase, prior }) => {
  if (!isPhase(phase)) return null;
  const { runtime, sessionId } = runtimeOf(env);
  return { schema: SCHEMA, skill, runtime, sessionId, ...timesFor(phase, now, prior) };
};
