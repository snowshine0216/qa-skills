// The replay gate for one unknown class (X5b): the replay-window.mjs command, the fresh copy's start URL, the replay
// sessions' login windows (for the connection sweep) and the label. Pure.
import { LABELS } from './record.mjs';

export const freshStartUrl = (start, id) => start.replace(/\/[0-9A-Fa-f]{32}(\/K53--K46)?\/edit/, `/${id}$1/edit`);

// Each session starts on a fresh copy of the original (a save in one session never reaches the next) and nothing
// sweeps the shared account's connections (--no-sweep; flow.mjs closes only ours).
export const replayCommand = ({ script, trace, property, at, start, out, allow, sourceId, folderId, prefix, profileRoot, projectId }) => [
  script, trace, property, '--start', start, '--out', out, '--at', String(at), '--reduce', '--allow-url', allow,
  '--profile-root', profileRoot, '--no-sweep', '--fresh-copy', sourceId, '--copy-folder', folderId, '--copy-prefix', prefix, '--project', projectId,
];

const parse = line => { try { return JSON.parse(line); } catch { return null; } };
export const sessionWindows = lines => lines.map(parse).filter(s => s?.login && Number.isFinite(s.login.start))
  .map(s => ({ start: s.login.start, end: s.login.end }));

export const labelOf = reduce => (LABELS.includes(reduce?.label) ? reduce.label : 'INCONCLUSIVE');

// A replay stopped at its time limit (the minutes left under the live cap) is INCONCLUSIVE whatever it wrote so far.
export function replayOutcome({ reduce, timedOut, timeoutMinutes }) {
  if (timedOut) return { label: 'INCONCLUSIVE', reason: `live cap: replay stopped at its ${timeoutMinutes} min limit` };
  const label = labelOf(reduce);
  return { label, reason: LABELS.includes(reduce?.label) ? null : 'no reduce.json label' };
}
