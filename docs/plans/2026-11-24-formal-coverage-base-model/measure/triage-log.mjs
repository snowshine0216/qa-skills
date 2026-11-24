// D6 triage helper: splits a Bombadil run.log into error episodes and prints the actions before each.
// An episode starts at the first violation of a property after that property held. Usage:
//   node triage-log.mjs <run.log> [actionsBefore=12]
import fs from 'node:fs';

const ACTION = /^(\d\d:\d\d\.\d{3}) (Clicking|Typing|Scrolling|Pressing|Navigating|Going|Reloading)(.*)$/;
const VIOL = /^(\w+) was violated:/;
const AT = /at (\d\d:\d\d\.\d{3}), (\w+) = "(.{0,240})/;
const EXC = /(Uncaught[^"\n]{0,240}|Invariant Violation[^"\n]{0,200}|Minified React error #\d+)/;

const parse = (lines) => lines.reduce((acc, line, i) => {
  const a = line.match(ACTION);
  if (a) return { ...acc, actions: [...acc.actions, { t: a[1], text: (a[2] + a[3]).slice(0, 160) }] };
  const v = line.match(VIOL);
  if (!v) return acc;
  const window = lines.slice(i + 1, i + 12).join('\n');
  const at = window.match(AT);
  const exc = window.match(EXC);
  return { ...acc, viols: [...acc.viols, { prop: v[1], t: at?.[1] ?? '?', value: at?.[3] ?? '', exc: exc?.[1] ?? '', nActions: acc.actions.length }] };
}, { actions: [], viols: [] });

const episodes = (viols) => viols.filter((v, i) => {
  const prev = viols.slice(0, i).reverse().find((p) => p.prop === v.prop);
  return !prev || v.nActions - prev.nActions > 3;
});

const main = () => {
  const [file, nArg] = process.argv.slice(2);
  const n = Number(nArg ?? 12);
  const { actions, viols } = parse(fs.readFileSync(file, 'utf8').split('\n'));
  const eps = episodes(viols);
  console.log(`actions=${actions.length} violations=${viols.length} episodes=${eps.length}`);
  for (const e of eps) {
    console.log(`\n== ${e.prop} at ${e.t}${e.value ? ' value=' + JSON.stringify(e.value.slice(0, 120)) : ''}${e.exc ? ' exc=' + e.exc : ''}`);
    for (const a of actions.slice(Math.max(0, e.nActions - n), e.nActions)) console.log('   ' + a.t + ' ' + a.text);
  }
};
main();
