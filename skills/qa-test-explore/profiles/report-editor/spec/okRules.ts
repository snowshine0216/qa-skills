// Pure rules for the error dialog's OK (round 2, owner decision a, 2026-11-26): the spec may press a server or engine
// error dialog's OK while the page stays inside --allow-url (it did in the T3.6 backtest; in R6 it went to Library
// home). Guards: the session-timeout dialog stays blocked, and so does every OK after one that left the boundary.
// After an OK, a reading window keeps Reload back so INV_PANELS_STAY (BCIN-10869: panels gone after OK) is read.
// No imports, no DOM: errorOk.ts runs these in the page; vitest tests them (skills/qa-test-explore/scripts/test/pbtOkRules.test.mjs).

export type OkPress = { at: number; path: string; left: boolean };
export type OkDecision = { allow: boolean; reason: string };
export type AfterOk = "none" | "reading" | "done";

// The session-timeout dialog's OK goes to the login page (D6 run guard).
export const SESSION_TIMEOUT = /session (has )?(timed out|expired)|log ?in again/i;
// A state on another path this soon after an OK means the OK navigated away.
export const LEFT_WITHIN_MS = 10000;

export const errorOkAllowed = (dialog: string | null, presses: OkPress[]): OkDecision => {
  if (dialog === null) return { allow: false, reason: "no error dialog" };
  if (SESSION_TIMEOUT.test(dialog)) return { allow: false, reason: "session timeout dialog" };
  if (presses.some((p) => p.left)) return { allow: false, reason: "an earlier OK left the boundary" };
  return { allow: true, reason: "stays inside" };
};

export const pressedOk = (presses: OkPress[], at: number, path: string): OkPress[] => [...presses, { at, path, left: false }];

// Marks the last press as "left" when `left(press)` holds for it within LEFT_WITHIN_MS of `at`.
const markLast = (presses: OkPress[], at: number, left: (p: OkPress) => boolean): OkPress[] =>
  presses.map((p, i) => (i === presses.length - 1 && !p.left && at - p.at <= LEFT_WITHIN_MS && left(p) ? { ...p, left: true } : p));

// A state on another path soon after the OK (an in-app route change such as the Library home included). A reload of
// the same path is not leaving, and neither is a route change after a title-bar Close pressed after the OK
// (closedAt; run r2-F4-10888 blamed the OK for a Close -> Library home 4 s later and blocked every later OK).
export const markPath = (presses: OkPress[], path: string, now: number, closedAt = 0): OkPress[] =>
  markLast(presses, now, (p) => p.path !== path && closedAt <= p.at);

export const afterOkPhase = (presses: OkPress[], now: number, readingMs: number): AfterOk => {
  const last = presses[presses.length - 1];
  if (!last) return "none";
  return now - last.at < readingMs ? "reading" : "done";
};
