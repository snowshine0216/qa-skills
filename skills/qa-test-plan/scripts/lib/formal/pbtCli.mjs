// Pure helpers for pbt-summary.mjs: the human-verdict flags and where a summary goes.
import { join } from 'node:path';
import { insideDir } from './runContext.mjs';
import { slug } from './scrub.mjs';

const PAIR = /^(\w+)=(.+)$/;
const REPLAY = /^(\d+)\/(\d+)$/;
const or = values => `${values.slice(0, -1).join(', ')} or ${values.at(-1)}`;

// Repeated <property>=<value> flags; `convert` maps an accepted value (--user-visible true|false to a boolean).
export function parsePairs(list = [], allowed, flag, convert = value => value) {
  return list.reduce(({ map, problems }, item) => {
    const pair = PAIR.exec(item);
    if (!pair) return { map, problems: [...problems, `${flag} ${item}: expected <property>=<value>`] };
    if (!allowed.includes(pair[2])) return { map, problems: [...problems, `${flag} ${item}: the value must be ${or(allowed)}`] };
    return { map: { ...map, [pair[1]]: convert(pair[2]) }, problems };
  }, { map: {}, problems: [] });
}

export function parseReplay(text) {
  if (text === undefined || text === null) return { replay: null, problem: null };
  const match = REPLAY.exec(text);
  if (!match) return { replay: null, problem: `--replay ${text}: expected <attempts>/<reproduced>, such as 3/0` };
  const [attempts, reproduced] = [Number(match[1]), Number(match[2])];
  if (reproduced > attempts) return { replay: null, problem: `--replay ${text}: reproduced cannot exceed attempts` };
  return { replay: { attempts, reproduced }, problem: null };
}

// A verdict flag for a property the run never violated is a typo or the wrong run.
export function unknownProperties({ triage, userVisible }, violated) {
  const known = new Set(violated);
  const unknown = (flag, map) => Object.keys(map).filter(p => !known.has(p)).map(p => `${flag} ${p}: the run has no violation of ${p}`);
  return [...unknown('--triage', triage), ...unknown('--user-visible', userVisible)];
}

const stamp = iso => iso.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

// --out wins; a run folder already under <main>/output/qa-formal/pbt/ holds its own summary; otherwise a new
// <main>/output/qa-formal/pbt/<UTC stamp>-<target>/.
export function summaryDir({ mainRoot, runDir, out, startedAt, target }) {
  if (out) return out;
  const pbt = join(mainRoot, 'output/qa-formal/pbt');
  if (insideDir(runDir, pbt) && runDir !== pbt) return runDir;
  return join(pbt, `${startedAt ? stamp(startedAt) : 'unknown-time'}-${slug(target)}`);
}
