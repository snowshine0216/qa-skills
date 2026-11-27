// The loop commands (I/O edge; logic in lib/triage.mjs, lib/tuning.mjs, lib/reach.mjs, lib/improveManifest.mjs,
// lib/canary.mjs):
//   triage <exploreDir> --class <id>=<real|noise|tool|lead>... [--new <id>]... [--found <id>]... [--ref <id>=<KEY>]...
//   improve <exploreDir> [--rollback]       loop B tuning (or undo the last change) + loop C spawn manifest
//   improve-resume <exploreDir>             exit 0 once the improver wrote improve/proposals.md
//   canary-check <trace.json>               exit 0 when the grid able-to-fail run broke both planted rules
// <exploreDir> must be <main root>/output/qa-test-explore/<KEY or env>/<runId> (absolute or relative to the main
// root); --new and --found for the same class is a usage error. QA_TEST_EXPLORE_PROFILE_DIR overrides the profile
// folder (tests). Exit 2 on usage errors.
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { classesOf } from '../lib/classes.mjs';
import { canaryVerdict } from '../lib/canary.mjs';
import { locate } from '../metrics/cli.mjs';
import { buildImproveManifest } from '../lib/improveManifest.mjs';
import { reachOf } from '../lib/reach.mjs';
import { mergeSignatures, parseVerdict, signatureFor, triageEntries } from '../lib/triage.mjs';
import { nextTuning, rollback } from '../lib/tuning.mjs';
import { SKILL_DIR, writeFile } from '../run/local.mjs';

const profileDir = () => process.env.QA_TEST_EXPLORE_PROFILE_DIR || join(SKILL_DIR, 'profiles/report-editor');
const readJson = (path, fallback) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback);
const writeJson = (path, value) => writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
const out = text => process.stdout.write(`${text}\n`);
const usage = text => { process.stderr.write(`${text}\n`); return 2; };
const pairs = list => Object.fromEntries((list ?? []).map(s => [s.slice(0, s.lastIndexOf('=')), s.slice(s.lastIndexOf('=') + 1)]));

async function slimStates(path) {
  const states = [];
  for await (const l of createInterface({ input: createReadStream(path), crlfDelay: Infinity })) {
    if (!l.trim()) continue;
    const s = JSON.parse(l);
    states.push({ index: s.index, metadata: { action: s.metadata?.action, snapshots: (s.metadata?.snapshots ?? []).filter(x => x?.name === 'featureTargets'), violations: s.metadata?.violations ?? [] } });
  }
  return states;
}

function triage(dir, values) {
  const record = readJson(join(dir, 'summary.json'), null);
  if (!record) return usage(`no summary.json in ${dir}`);
  const parsed = (values.class ?? []).map(parseVerdict);
  const bad = parsed.filter(p => p.error);
  if (bad.length || !parsed.length) return usage(bad.map(b => b.error).join('\n') || 'triage needs --class <id>=<verdict>');
  const both = (values.new ?? []).filter(id => (values.found ?? []).includes(id));
  if (both.length) return usage(`both --new and --found: ${both.join(', ')}`);
  const scripted = { ...Object.fromEntries((values.new ?? []).map(id => [id, 'new'])), ...Object.fromEntries((values.found ?? []).map(id => [id, 'found'])) };
  const entries = triageEntries(record, parsed, { scripted, ref: pairs(values.ref) });
  const previous = readJson(join(dir, 'triage.json'), { entries: [] }).entries.filter(e => !entries.some(x => x.classId === e.classId));
  writeJson(join(dir, 'triage.json'), { schema: 'qa-test-explore-triage/v1', runId: record.runId, entries: [...previous, ...entries] });
  const sigs = entries.map(e => signatureFor(e, { runId: record.runId, date: new Date().toISOString().slice(0, 10) })).filter(Boolean);
  for (const [scope, file] of [['any', 'known/any.json'], ['env', `known/${record.inputs.envId}.json`]]) {
    const add = sigs.filter(s => s.scope === scope).map(s => s.signature);
    if (add.length) writeJson(join(profileDir(), file), mergeSignatures(readJson(join(profileDir(), file), []), add));
  }
  out(`triaged ${entries.length}; known signatures added: ${sigs.length}`);
  return 0;
}

async function improve(dir, values) {
  const tuningFile = join(profileDir(), 'tuning.json');
  const current = readJson(tuningFile, { weights: {}, history: [] });
  if (values.rollback) {
    const back = rollback(current);
    if (!back) return usage('nothing to roll back');
    writeJson(tuningFile, back);
    out(`tuning rolled back to ${JSON.stringify(back.weights)}`);
    return 0;
  }
  const record = readJson(join(dir, 'summary.json'), null);
  if (!record) return usage(`no summary.json in ${dir}`);
  const traces = record.runs.map(r => join(dir, r.outDir.split('/').pop(), 'trace.json')).filter(existsSync);
  const reach = reachOf((await Promise.all(traces.map(slimStates))).flat());
  const { tuning, changes } = nextTuning(current, reach);
  writeJson(tuningFile, tuning);
  const manifest = buildImproveManifest({ runId: record.runId, exploreDir: dir });
  writeJson(manifest.requests[0].input, { runId: record.runId, record, reach, tuningChanges: changes, triage: readJson(join(dir, 'triage.json'), null),
    unreached: Object.entries(reach).filter(([, r]) => r.clicked === 0).map(([kind]) => kind) });
  writeJson(join(dir, 'improve/manifest.json'), manifest);
  changes.forEach(c => out(`tuning ${c.knob}: ${c.from} -> ${c.to} (${c.why})`));
  out(`SPAWN_MANIFEST: ${join(dir, 'improve/manifest.json')}`);
  out(`RESUME: ${manifest.resume}`);
  return 0;
}

function improveResume(dir) {
  const file = join(dir, 'improve/proposals.md');
  if (!existsSync(file)) { process.stderr.write(`waiting for ${file}\n`); return 1; }
  out(`proposals: ${file} (each needs the owner's approval, then a test-first change and the check of the checks)`);
  return 0;
}

async function canaryCheck(trace) {
  const verdict = canaryVerdict(classesOf(await slimStates(trace)));
  out(verdict.pass ? 'canary: PASS (both planted rules broke)' : `canary: FAIL (not broken: ${verdict.missing.join(', ')})`);
  return verdict.pass ? 0 : 1;
}

export async function loopCommand(argv) {
  const options = { class: { type: 'string', multiple: true }, new: { type: 'string', multiple: true }, found: { type: 'string', multiple: true },
    ref: { type: 'string', multiple: true }, rollback: { type: 'boolean' } };
  let parsed;
  try { parsed = parseArgs({ args: argv, options, allowPositionals: true, strict: true }); } catch (e) { return usage(e.message); }
  const [command, target] = parsed.positionals;
  if (!target) return usage(`${command} needs a path`);
  if (command === 'canary-check') return canaryCheck(target);
  // Only <main root>/output/qa-test-explore/<KEY or env>/<runId> (the metrics CLI's check), never any other path.
  const where = locate(target, process.env);
  if (where.error) return usage(where.error);
  if (command === 'triage') return triage(where.exploreDir, parsed.values);
  if (command === 'improve') return improve(where.exploreDir, parsed.values);
  return improveResume(where.exploreDir);
}
