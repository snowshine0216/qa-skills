// TLC cfg text for an assumption sweep: the switch defaults the feature cfg pins, the combinations to run, and the
// cfg of one run (switch CONSTANT lines replaced, broken invariants dropped, the deadlock check off). Pure.
// A cfg is read line by line: a line that starts with a keyword opens its section; other lines belong to the
// section above (a multi-line CONSTANTS or INVARIANTS block). One constant per line, as the feature cfgs write it.
import { cfgInvariants } from '../formal/baseRules.mjs';

const KEYWORD = /^\s*(SPECIFICATION|INIT|NEXT|CONSTANTS?|INVARIANTS?|PROPERTY|PROPERTIES|VIEW|SYMMETRY|CHECK_DEADLOCK|CONSTRAINTS?|ACTION_CONSTRAINTS?|ALIAS|POSTCONDITION)(?=\s|$)/;
const PIN = /^\s*(?:CONSTANTS?\s+)?([A-Za-z][A-Za-z0-9_]*)\s*(=\s*(.+?)|<-\s*.+?)\s*$/;

// [{ line, section }]: each line with the keyword of the section it belongs to (null before the first keyword).
function sectioned(cfg) {
  return cfg.replace(/\n+$/, '').split('\n').reduce((acc, line) => {
    const section = KEYWORD.exec(line)?.[1] ?? acc.section;
    return { section, lines: [...acc.lines, { line, section }] };
  }, { section: null, lines: [] }).lines;
}

const isConstant = section => /^CONSTANTS?$/.test(section ?? '');
const pinOf = ({ line, section }) => (isConstant(section) ? PIN.exec(line) : null);
const text = lines => `${lines.join('\n')}\n`;

export function cfgPins(cfg) {
  return Object.fromEntries(sectioned(cfg).flatMap(entry => {
    const pin = pinOf(entry);
    return pin ? [[pin[1], pin[3] ?? pin[2]]] : [];
  }));
}

const BOOL = { TRUE: true, FALSE: false };

export function switchDefaults(switches, cfg) {
  const pins = cfgPins(cfg);
  const problems = switches.filter(s => !(pins[s.name] in BOOL))
    .map(s => `the cfg must pin CONSTANT ${s.name} = TRUE or FALSE (SWITCH ${s.id})`);
  const defaults = Object.fromEntries(switches.filter(s => pins[s.name] in BOOL).map(s => [s.name, BOOL[pins[s.name]]]));
  return { defaults, problems };
}

// The default combination first; then bit j of k flips the j-th selected switch. only: switch ids, or null for all.
export function combinations(switches, defaults, only) {
  const varied = switches.filter(s => !only || only.includes(s.id)).map(s => s.name);
  return Array.from({ length: 2 ** varied.length }, (_, k) => ({
    ...defaults,
    ...Object.fromEntries(varied.map((name, j) => [name, ((k >> j) & 1) === 1 ? !defaults[name] : defaults[name]])),
  }));
}

export function withConstants(cfg, assignment) {
  const kept = sectioned(cfg).filter(entry => !(pinOf(entry)?.[1] in assignment)).map(entry => entry.line);
  const pins = Object.entries(assignment).map(([name, value]) => `CONSTANT ${name} = ${value ? 'TRUE' : 'FALSE'}`);
  return text([...kept, ...pins]);
}

const dropSection = (cfg, pattern) => sectioned(cfg).filter(e => !pattern.test(e.section ?? '')).map(e => e.line);

// The cfg with only the named invariants, in the given order.
export function withInvariants(cfg, keep) {
  return text([...dropSection(cfg, /^INVARIANTS?$/), ...keep.map(name => `INVARIANT ${name}`)]);
}

export function withDeadlockOff(cfg) {
  return text([...dropSection(cfg, /^CHECK_DEADLOCK$/), 'CHECK_DEADLOCK FALSE']);
}

// The INVARIANT names of a cfg (baseRules.mjs reads them for a base cfg the same way).
export const invariantsOf = cfgInvariants;
