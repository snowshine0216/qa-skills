// The counts of one Bombadil run, from its run.log. Pure. Moved from the D6 helper
// (docs/plans/2026-11-24-formal-coverage-base-model/measure/triage-log.mjs): an onset is a violation of a property
// with no earlier violation of it, or one that comes more than 3 actions after the last one.
//
// Clocks: the log stamps events relative to the start (mm:ss.mmm) and runner warnings with a wall clock. The start
// is the first wall-clock line minus the relative stamp just before it; the end is the later of the last wall-clock
// line and the start plus the last relative stamp (runner warnings can all come early in a run). A log
// with no wall clock takes its end from the file time (fileEndedAtMs) when given, and its start from that end minus
// the last relative stamp; otherwise both are null.
const ACTION = /^(\d\d):(\d\d)\.(\d{3}) (Clicking|Typing|Scrolling|Pressing|Navigating|Going|Reloading)\b/;
const RELATIVE = /^(\d\d):(\d\d)\.(\d{3}) /;
const VIOLATION = /^(\w+) was violated:/;
const WALL = /^\[(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z) /;
const RUNNER_ERROR = /^\[[^\]]*ERROR [^\]]*\] (.+)$/;
const ERROR = /^Error: (.+)$/;
const STOPPED = /^Test (?:stopped|finished) after (.+?), finding/;
const ONSET_GAP = 3;
const STOP_MAX = 80;
// The stop keeps only the error class or the stopped phrase: everything from the first URL, "{", "(", ":" or ", "
// on is detail (payloads, addresses, messages) and is cut, then the rest is capped.
const STOP_CUT = /[a-z][\w+.-]*:\/\/|[{(:]|, /i;

export function stopText(raw) {
  if (raw === null || raw === undefined) return null;
  const cut = String(raw).split(STOP_CUT)[0].trim().slice(0, STOP_MAX).trim();
  return cut || null;
}

const relMs = m => (Number(m[1]) * 60 + Number(m[2])) * 1000 + Number(m[3]);

function scan(lines) {
  return lines.reduce((acc, line) => {
    const action = ACTION.exec(line);
    const rel = RELATIVE.exec(line);
    const violation = VIOLATION.exec(line);
    const wall = WALL.exec(line);
    return {
      clicks: acc.clicks + (action?.[4] === 'Clicking' ? 1 : 0),
      inputs: acc.inputs + (action?.[4] === 'Typing' ? 1 : 0),
      actions: acc.actions + (action ? 1 : 0),
      lastRel: rel ? relMs(rel) : acc.lastRel,
      violations: violation ? [...acc.violations, { property: violation[1], at: acc.actions }] : acc.violations,
      anchor: acc.anchor ?? (wall && acc.lastRel !== null ? Date.parse(wall[1]) - acc.lastRel : null),
      lastWall: wall ? Date.parse(wall[1]) : acc.lastWall,
    };
  }, { clicks: 0, inputs: 0, actions: 0, lastRel: null, violations: [], anchor: null, lastWall: null });
}

function byProperty(violations) {
  const seen = new Map();
  for (const { property, at } of violations) {
    const prev = seen.get(property);
    const onset = !prev || at - prev.lastAt > ONSET_GAP;
    seen.set(property, { property, count: (prev?.count ?? 0) + 1, onsets: (prev?.onsets ?? 0) + (onset ? 1 : 0), lastAt: at });
  }
  return [...seen.values()].map(({ property, count, onsets }) => ({ property, count, onsets }));
}

function stopOf(lines) {
  const pick = pattern => lines.map(line => pattern.exec(line)?.[1]).filter(Boolean).at(-1) ?? null;
  return stopText(pick(RUNNER_ERROR) ?? pick(ERROR) ?? pick(STOPPED));
}

function clocks({ anchor, lastWall, lastRel }, fileEndedAtMs) {
  if (anchor !== null) return { startedAtMs: anchor, endedAtMs: Math.max(lastWall, lastRel === null ? lastWall : anchor + lastRel) };
  if (Number.isFinite(fileEndedAtMs) && lastRel !== null) return { startedAtMs: fileEndedAtMs - lastRel, endedAtMs: fileEndedAtMs };
  return { startedAtMs: null, endedAtMs: null };
}

export function parsePbtLog(text, { fileEndedAtMs } = {}) {
  const lines = text.split('\n');
  const scanned = scan(lines);
  return {
    actions: { clicks: scanned.clicks, inputs: scanned.inputs },
    violations: byProperty(scanned.violations),
    stop: stopOf(lines),
    ...clocks(scanned, fileEndedAtMs),
    lastEventMs: scanned.lastRel,
  };
}
