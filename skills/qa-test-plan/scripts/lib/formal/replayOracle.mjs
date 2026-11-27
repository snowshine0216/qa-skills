// The oracle a replay checks: the violated property's reading at the onset (spec.ts properties and the cells they
// read), and its evaluation against what one replay session observed. Pure.
// Observation (from the replay session): xClicked (chip names whose "x" took a click), removeAllClicked,
// roSamples [{ xSoFar, removeAllSoFar, ro }] (taken after each step), roAtEnd (REPORT OBJECTS names, or null when unreadable), undoEnabled, dialogs,
// consoleErrors, gridNotInReport / staleGrid (held readings), panelsGone (held), spinnerSeconds.
const GONE_STAYED_MS = 10000;
const RUN_GUARDS = new Set(['INV_SESSION_kept', 'INV_BUSY_clears']);

const snapshot = (state, name) => (state?.metadata?.snapshots ?? []).find(item => item?.name === name)?.value;
const firstLine = text => String(text ?? '').split('\n')[0].trim();
const unique = list => [...new Set(list)];
// A dialog's first line is often only its title ("Notification", "Application Error"): keep the message too.
const dialogText = text => String(text ?? '').split(/\n\s*Show Details/)[0].replace(/\s+/g, ' ').trim();

function goneOracle(state) {
  const objects = (snapshot(state, 'tracker')?.gone ?? []).map(entry => /^(.*) (stayed|back) \((.*)\)$/.exec(entry))
    .filter(Boolean).map(([, name, how, via]) => ({ name, how, via }));
  if (!objects.length) throw new Error('INV_GONE_STAYS_GONE: no readable tracker reading at the onset');
  const text = objects.map(o => `${o.name} ${o.how === 'stayed' ? 'still in' : 'back in'} REPORT OBJECTS after ${o.via}`).join('; ');
  return { kind: 'goneStaysGone', objects, text, holdMs: GONE_STAYED_MS + 2000 };
}

function undoOracle(state) {
  const reading = (snapshot(state, 'tracker')?.undoArmed ?? [])[0] ?? '';
  const objects = unique(reading.replace(/^Undo enabled after removing\s*/, '').split(',').map(s => s.trim()).filter(Boolean));
  return { kind: 'undoArmed', objects, text: `Undo enabled after removing ${objects.join(', ')}`, holdMs: 3000 };
}

// CLICK_DROPPED's reading names the chip: "x on <name>: no request, ...". The hold covers the 10 s drop window.
function dropOracle(state) {
  const text = (snapshot(state, 'dropReading')?.dropped ?? [])[0] ?? '';
  const name = /^x on (.*): no request/.exec(text)?.[1] ?? null;
  if (!name) throw new Error('CLICK_DROPPED: no readable dropReading at the onset');
  return { kind: 'clickDropped', name, text, holdMs: 11000 };
}

const listCell = (cell, kind, key, holdMs) => state => {
  const items = snapshot(state, cell) ?? [];
  return { kind, [key]: items, text: items.join('; '), holdMs };
};
const consoleCell = cell => state => ({ kind: 'consoleError', text: firstLine((snapshot(state, cell) ?? [])[0]), holdMs: 3000 });

const BUILDERS = {
  INV_GONE_STAYS_GONE: goneOracle,
  INV_RFR_RESETS_UNDO: undoOracle,
  INV_ERR_noServerErrorDialog: state => ({ kind: 'errorDialog', text: dialogText(snapshot(state, 'errorDialog')), holdMs: 5000 }),
  noConsoleErrors: consoleCell('consoleErrors'),
  noUncaughtExceptions: consoleCell('uncaughtExceptions'),
  noUnhandledPromiseRejections: consoleCell('uncaughtExceptions'),
  INV_GRID_IN_REPORT: listCell('gridNotInReport', 'gridNotInReport', 'objects', 11000),
  INV_STALE_GRID: listCell('staleGrid', 'staleGrid', 'readings', 16000),
  INV_PANELS_STAY: () => ({ kind: 'panelsGone', text: 'the editor panels vanish and stay gone', holdMs: 16000 }),
  // Round 2 (report-editor spec/ask.ts, report-editor spec/dropped.ts).
  INV_ASK: state => ({ kind: 'askMissing', text: snapshot(state, 'askReading')?.violation ?? 'Close left the editor with no save question', holdMs: 3000 }),
  CLICK_DROPPED: dropOracle,
  INV_LOAD_spinnerClears: () => ({ kind: 'spinner', text: 'the spinner does not clear in 60 s', holdMs: 61000 }),
};

export function oracleFor(states, property, onset) {
  if (RUN_GUARDS.has(property)) throw new Error(`${property} is a run guard (session or busy), not a product finding: nothing to replay`);
  const build = BUILDERS[property];
  if (!build) throw new Error(`no replay oracle for ${property}`);
  return { property, ...build(states[onset]) };
}

// Digits and spacing aside, so an error code or a timestamp does not decide.
const norm = text => String(text ?? '').toLowerCase().replace(/https?:\/\/\S+/g, '').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
const sameText = (want, seen) => {
  const key = norm(want).slice(0, 40);
  return key !== '' && norm(seen).includes(key);
};
const result = (reproduced, note) => ({ reproduced, note });

function removedBy(o, obs) {
  return o.via === 'removeAll' ? obs.removeAllClicked > 0 : obs.xClicked.includes(o.name);
}
function goneOne(o, obs) {
  if (!removedBy(o, obs)) return result(false, `no "${o.via === 'removeAll' ? 'Remove All' : 'x'}" on ${o.name} in the replay`);
  const after = s => (o.via === 'removeAll' ? (s.removeAllSoFar ?? 0) > 0 : (s.xSoFar ?? []).includes(o.name));
  const later = obs.roSamples.filter(s => after(s) && Array.isArray(s.ro));
  const leftAt = later.findIndex(s => !s.ro.includes(o.name));
  if (leftAt >= 0 && later.slice(leftAt + 1).some(s => s.ro.includes(o.name))) return result(true, `${o.name} back in REPORT OBJECTS`);
  if (obs.roAtEnd === null) return result(false, `REPORT OBJECTS unreadable at the end`);
  return obs.roAtEnd.includes(o.name) ? result(true, `${o.name} stayed in REPORT OBJECTS`) : result(false, `${o.name} left REPORT OBJECTS`);
}

function textResult(want, seen, what) {
  const hit = seen.find(text => sameText(want, text));
  if (hit) return result(true, `same ${what}: ${firstLine(hit).slice(0, 120)}`);
  return result(false, seen.length ? `other ${what}: ${firstLine(seen[0]).slice(0, 120)}` : `no ${what}`);
}

// obs.ask (replay session): closePressed, saveQuestionSeen, leftEditor, changes (2xx edit requests before the Close).
function askResult(a) {
  if (!a || !a.closePressed) return result(false, 'no Close in the replay');
  if (!a.changes) return result(false, 'no change before the Close');
  if (a.saveQuestionSeen) return result(false, 'the save question came up');
  return result(a.leftEditor === true, a.leftEditor ? 'left the editor with no save question' : 'still on the editor, no save question');
}
// obs.drops: one entry per replayed "x" press: sent (its request within the drop window), stillThere (chip after it).
function dropResult(name, drops) {
  const mine = drops.filter(d => d.name === name);
  if (!mine.length) return result(false, `no "x" on ${name} in the replay`);
  const lost = mine.find(d => !d.sent && d.stillThere);
  return result(Boolean(lost), lost ? `x on ${name}: no request, still in the grid` : `x on ${name}: ${mine.map(d => (d.sent ? 'sent' : 'gone')).join(', ')}`);
}

const EVALUATORS = {
  goneStaysGone: (o, obs) => {
    const each = o.objects.map(object => goneOne(object, obs));
    return result(each.some(r => r.reproduced), each.map(r => r.note).join('; '));
  },
  undoArmed: (o, obs) => {
    const removed = o.objects.filter(name => obs.xClicked.includes(name));
    if (!removed.length && !obs.removeAllClicked) return result(false, `no removal of ${o.objects.join(', ')} in the replay`);
    return result(obs.undoEnabled === true, `Undo ${obs.undoEnabled === true ? 'enabled' : obs.undoEnabled === false ? 'disabled' : 'not found'} after the removal`);
  },
  errorDialog: (o, obs) => textResult(o.text, obs.dialogs, 'error dialog'),
  consoleError: (o, obs) => textResult(o.text, obs.consoleErrors, 'console error'),
  gridNotInReport: (o, obs) => result(o.objects.some(n => obs.gridNotInReport.includes(n)), `grid not in REPORT OBJECTS: ${obs.gridNotInReport.join(', ') || 'none'}`),
  staleGrid: (o, obs) => result(o.readings.some(r => obs.staleGrid.includes(r)), `stale grid: ${obs.staleGrid.join('; ') || 'none'}`),
  panelsGone: (o, obs) => result(obs.panelsGone === true, obs.panelsGone ? 'panels gone' : 'panels shown'),
  spinner: (o, obs) => result(obs.spinnerSeconds >= 60, `spinner ${obs.spinnerSeconds} s`),
  askMissing: (o, obs) => askResult(obs.ask),
  clickDropped: (o, obs) => dropResult(o.name, obs.drops ?? []),
};

export function evaluateOracle(oracle, observation) {
  const evaluate = EVALUATORS[oracle.kind];
  if (!evaluate) throw new Error(`unknown oracle kind ${oracle.kind}`);
  return evaluate(oracle, observation);
}
