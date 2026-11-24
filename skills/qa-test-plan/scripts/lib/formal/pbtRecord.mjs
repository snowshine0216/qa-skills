// formal-pbt-run/v1: one Bombadil run. Pure. Counts come from the parsed run.log (pbtLog.mjs); triage, replay and the
// run's verdict are human verdicts passed in, never guessed: a violation with none is `untriaged`, a run with no
// replay has `replay: null`.
//
// userVisible: Bombadil's default properties watch the page's JavaScript (console errors, uncaught exceptions,
// unhandled rejections, HTTP error codes), which the user does not see; a property the spec writes is about the
// page, so it is user-visible unless an override says otherwise (D6 M1: spinner checks that matched a static icon).
import { PBT_RUN, TRIAGE, countOrNull, isCount, isRuleName, isoOrNull, problemsOf } from './schemas.mjs';
import { scrubText } from './scrub.mjs';
import { stopText } from './pbtLog.mjs';

export const JS_LEVEL = Object.freeze(['noConsoleErrors', 'noUncaughtExceptions', 'noUnhandledPromiseRejections', 'noHttpErrorCodes']);

const iso = ms => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);

function violationOf({ property, onsets }, { triage, userVisible }) {
  const visible = userVisible[property] ?? !JS_LEVEL.includes(property);
  return { property, userVisible: visible, onsets, triage: triage[property] ?? 'untriaged' };
}

// log: parsePbtLog's result; triage and userVisible: { [property]: value }; replay: { attempts, reproduced } or null.
export function buildPbtRun({ surface, target, featureKey, log, triage = {}, userVisible = {}, replay = null, verdict = 'untriaged', home }) {
  const known = Number.isFinite(log.startedAtMs) && Number.isFinite(log.endedAtMs);
  return Object.freeze({
    schema: PBT_RUN,
    surface: scrubText(surface, { home }), target: scrubText(target, { home }), featureKey: scrubText(featureKey ?? null, { home }),
    startedAt: iso(log.startedAtMs), endedAt: iso(log.endedAtMs), wallMs: known ? log.endedAtMs - log.startedAtMs : null,
    stop: scrubText(stopText(log.stop), { home }),
    actions: { ...log.actions },
    violations: log.violations.map(v => violationOf(v, { triage, userVisible })),
    replay: replay ? { ...replay } : null,
    verdict,
  });
}

const text = value => typeof value === 'string' && value.trim() !== '';
const goodViolation = v => isRuleName(v?.property) && typeof v.userVisible === 'boolean' && isCount(v.onsets) && TRIAGE.includes(v.triage);
const goodReplay = r => r === null || (isCount(r?.attempts) && isCount(r?.reproduced) && r.reproduced <= r.attempts);

export function validatePbtRun(record) {
  return problemsOf([
    [record?.schema === PBT_RUN, `schema must be ${PBT_RUN}`],
    [text(record.surface) && text(record.target), 'surface and target must be named'],
    [record.featureKey === null || text(record.featureKey), 'featureKey must be a key or null'],
    [isoOrNull(record.startedAt) && isoOrNull(record.endedAt) && countOrNull(record.wallMs), 'startedAt, endedAt and wallMs must be ISO times and a count, or null'],
    [record.stop === null || typeof record.stop === 'string', 'stop must be text or null'],
    [isCount(record.actions?.clicks) && isCount(record.actions?.inputs), 'actions must be { clicks, inputs } counts'],
    [Array.isArray(record.violations) && record.violations.every(goodViolation), 'violations has a bad entry'],
    [goodReplay(record.replay), 'replay must be { attempts, reproduced <= attempts } or null'],
    [TRIAGE.includes(record.verdict), 'verdict must be real, noise, tool, lead or untriaged'],
  ]);
}
