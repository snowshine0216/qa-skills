// The replay gate's bookkeeping: why a session does not count, when to start another, the 2-of-N verdict, and the
// click safety rule the replay shares with the spec (skills/qa-test-explore/profiles/report-editor/spec/safety.ts). Pure.
const MAX_EXTRA = 3;
const NEEDED = 2;

// Infrastructure failures: the session says nothing about the product, so it does not count.
const INVALID = [
  [/resource not found/i, 'app or object missing'],
  [/maximum number of interactive session/i, 'session cap'],
  [/session timed out/i, 'session timed out'],
];
export function invalidReason({ onAuth, editor, text }) {
  if (onAuth) return 'login failed';
  const hit = INVALID.find(([re]) => re.test(text ?? ''));
  if (hit) return hit[1];
  return editor ? null : 'editor did not load';
}

export function needAnotherSession(sessions, runs, maxExtra = MAX_EXTRA) {
  const valid = sessions.filter(s => s.valid).length;
  return valid < runs && sessions.length < runs + maxExtra;
}

// Only the first `runs` valid sessions count. CONFIRMED needs 2 reproductions; NOT_CONFIRMED when the sessions
// still missing could not reach 2; otherwise too few sessions were valid to decide.
export function replayVerdict(sessions, runs) {
  const valid = sessions.filter(s => s.valid).slice(0, runs);
  const reproduced = valid.filter(s => s.reproduced).length;
  if (reproduced >= NEEDED) return 'CONFIRMED';
  if (reproduced + (runs - valid.length) < NEEDED) return 'NOT_CONFIRMED';
  return 'INCONCLUSIVE';
}

// D6 BLOCK list (safety.ts), with Remove / Remove All / Clear and the save question's Don't Save allowed.
const BLOCK = /(delete|remove|share|save|duplicate|add to library|log ?out|sign ?out|subscri|export|send|email|account|preferences|reset|clear|microstrategy tutorial|my reports|favorite|run in background|library home|new report|datamart|bookmark|help|edit drill map)/i;
const ALLOW = /^\s*(remove all|remove|clear|clear all|don['’]?t save)\s*$/i;
export function blockedLabel(label) {
  const text = String(label ?? '');
  return BLOCK.test(text) && !ALLOW.test(text);
}
