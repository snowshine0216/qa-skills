// Writes <out>/run.json (formal-tlc-run/v1) after a run-feature.sh run and, when the run belongs to a feature folder,
// appends a pointer to <feature-dir>/formal/runs.jsonl. Called by references/models/run-feature.sh after statechart,
// whatever statechart's exit. I/O only; the logic lives beside it in lib/formal/.
// Paths in a record are relative to the primary checkout (QA_SKILLS_MAIN_ROOT overrides), or null outside it.
import { mkdir, readFile } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs';
import { readRegistry, registryPath, surfaceDir } from '../registry/readRegistry.mjs';
import { cfgInvariants } from './baseRules.mjs';
import { writeNoFollow } from './noFollowWrite.mjs';
import { parseReport } from './parseReport.mjs';
import { parseTlcOut } from './parseTlcOut.mjs';
import { featureDirOf, insideDir, purposeOf } from './runContext.mjs';
import { recordPath, scrubText } from './scrub.mjs';
import { buildTlcRun, tlcRunPointer, validateTlcRun, validateTlcRunPointer } from './tlcRunRecord.mjs';

const OPTIONS = {
  out: { type: 'string' }, spec: { type: 'string' }, cfg: { type: 'string' }, surface: { type: 'string' },
  'base-module': { type: 'string' }, 'base-dir': { type: 'string' }, exit: { type: 'string' },
  'started-at': { type: 'string' }, 'ended-at': { type: 'string' }, purpose: { type: 'string' },
  'feature-dir': { type: 'string' },
};

const real = path => { try { return realpathSync(path); } catch { return resolve(path); } };
const readOptional = path => readFile(path, 'utf8').catch(() => null);
const clock = text => (text && /^\d+$/.test(text) ? Number(text) : null);

function mainRoot() {
  try {
    return real(resolveMainRepoRoot({ cwd: dirname(fileURLToPath(import.meta.url)) }));
  } catch {
    return null;
  }
}

// The base folder and module: --base-dir and --base-module (run-feature.sh resolved them through the registry), else
// the registry entry of --surface. Null when neither names a base.
async function baseOf(values) {
  if (values['base-dir'] && values['base-module']) return { dir: values['base-dir'], module: values['base-module'] };
  try {
    const path = registryPath();
    const surface = (await readRegistry(path)).surfaces.find(s => s.id === values.surface);
    return surface ? { dir: surfaceDir(path, surface), module: surface.module } : null;
  } catch {
    return null;
  }
}

// The base cfg's INVARIANT names (baseRules.mjs), or null when the base cfg cannot be read.
async function baseRulesOf(values) {
  const base = await baseOf(values);
  const cfg = base ? await readOptional(join(base.dir, `${base.module}.cfg`)) : null;
  return cfg === null ? null : cfgInvariants(cfg);
}

async function buildRecord(values, root) {
  const out = real(values.out);
  const module = basename(values.spec, '.tla');
  const featureDir = featureDirOf({ spec: real(values.spec), flag: values['feature-dir'] && real(values['feature-dir']) });
  const [tlcText, reportText, baseRules] = await Promise.all([
    readOptional(join(out, 'out/tlc.out')), readOptional(join(out, 'out/report.md')), baseRulesOf(values),
  ]);
  // Every free-text value copied into the record is scrubbed (home folder, credentials, query strings).
  const text = value => scrubText(value, { home: homedir() });
  const record = buildTlcRun({
    surface: text(values.surface), module: text(module), cfg: text(basename(values.cfg)), featureDir: recordPath(featureDir, root),
    purpose: purposeOf({ module, baseModule: values['base-module'], flag: values.purpose }),
    startedAtMs: clock(values['started-at']), endedAtMs: clock(values['ended-at']),
    exit: /^-?\d+$/.test(values.exit ?? '') ? Number(values.exit) : null,
    tlcOut: (({ reason, ...counts }) => ({ ...counts, reason: text(reason) }))(parseTlcOut(tlcText)),
    report: parseReport(reportText), baseRules,
  });
  return { out, featureDir, record };
}

async function appendPointer({ out, featureDir, record }, values, root) {
  if (!featureDir) return null;
  if (values['base-dir'] && insideDir(featureDir, real(values['base-dir']))) {
    process.stderr.write('run-feature: the feature folder is the base folder; no runs.jsonl pointer written\n');
    return null;
  }
  const pointer = tlcRunPointer(record, recordPath(join(out, 'run.json'), root));
  const problems = validateTlcRunPointer(pointer);
  if (problems.length > 0) throw new Error(`runs.jsonl pointer: ${problems.join('; ')}`);
  await mkdir(join(featureDir, 'formal'), { recursive: true });
  writeNoFollow(join(featureDir, 'formal/runs.jsonl'), `${JSON.stringify(pointer)}\n`, { append: true });
  return join(featureDir, 'formal/runs.jsonl');
}

async function main(args) {
  const { values } = parseArgs({ args, options: OPTIONS, strict: true });
  if (!values.out || !values.spec || !values.cfg || !values.surface) throw new Error('write-tlc-run: --out, --spec, --cfg and --surface are required');
  const root = mainRoot();
  const built = await buildRecord(values, root);
  const problems = validateTlcRun(built.record);
  if (problems.length > 0) throw new Error(`run.json: ${problems.join('; ')}`);
  writeNoFollow(join(built.out, 'run.json'), `${JSON.stringify(built.record, null, 2)}\n`);
  const index = await appendPointer(built, values, root);
  process.stderr.write(`run-feature: run record ${join(built.out, 'run.json')}${index ? `, pointer in ${index}` : ''}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    process.stderr.write(`write-tlc-run: ${error.message}\n`);
    process.exitCode = 2;
  });
}
