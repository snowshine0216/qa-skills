// Local I/O for a run (no server): the spec run copy, Bombadil, its trace, Chrome cleanup, the password scan, files.
// Paths given here are absolute.
import { execFile, spawn } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { scanHits } from '../lib/runHelpers.mjs';

const run = promisify(execFile);
export const SKILL_DIR = fileURLToPath(new URL('../..', import.meta.url));
export const SPEC_DIR = join(SKILL_DIR, 'profiles/report-editor/spec');
const sleep = ms => new Promise(done => setTimeout(done, ms));

// variant.sh make_run_copy with the save switches; arguments go as positionals, never through a shell string.
export async function makeSpec({ dir, save, copies, folder, prefix, tuning = {} }) {
  const script = 'source "$1"; shift; make_run_copy "$@"';
  await run('bash', ['-c', script, '_', join(SPEC_DIR, 'variant.sh'), SPEC_DIR, dir, 'false', 'false', 'false', '', String(save), copies.join(','), folder, prefix, JSON.stringify(tuning)], { timeout: 60000 });
  return dir;
}

// Bombadil attached to the logged-in Chrome; its output goes to <outDir>/run.log. Killed past its limit + 5 min.
export function bombadil({ args, cwd, outDir, minutes }) {
  mkdirSync(outDir, { recursive: true });
  const log = createWriteStream(join(outDir, 'run.log'));
  return new Promise(resolve => {
    const child = spawn('bombadil', args, { cwd });
    const timer = setTimeout(() => child.kill('SIGTERM'), (minutes + 5) * 60000);
    child.stdout.pipe(log); child.stderr.pipe(log);
    child.on('close', code => { clearTimeout(timer); log.end(); resolve({ exit: code ?? -1 }); });
  });
}

export function trace({ outDir }) {
  const out = join(outDir, 'trace.json');
  return new Promise((resolve, reject) => {
    const child = spawn('bombadil', ['trace', '--json', join(outDir, 'run.bin')]);
    const file = createWriteStream(out);
    child.stdout.pipe(file);
    child.on('close', code => file.end(() => (code === 0 ? resolve(out) : reject(new Error(`bombadil trace exit ${code}`)))));
  });
}

// Only what the classes and the objects-touched check read, so a large trace does not stay in memory.
const slim = s => ({ index: s.index, metadata: { timestamp: s.metadata?.timestamp, state: { url: s.metadata?.state?.url },
  snapshots: (s.metadata?.snapshots ?? []).filter(x => x?.name === 'abstractLocation'), violations: s.metadata?.violations ?? [] } });
export async function readStates(path) {
  const states = [];
  for await (const line of createInterface({ input: createReadStream(path), crlfDelay: Infinity })) if (line.trim()) states.push(slim(JSON.parse(line)));
  return states;
}

// Stops Chrome left on the run's profile root (and only there), then reports whether any is still running.
export async function chromeLeft(profileRoot) {
  await run('pkill', ['-f', '--', `--user-data-dir=${profileRoot}`], { timeout: 10000 }).catch(() => null);
  await sleep(2000);
  const left = await run('pgrep', ['-f', '--', `--user-data-dir=${profileRoot}`], { timeout: 10000 }).then(r => r.stdout.trim(), () => '');
  return left !== '';
}

// Regular files only, found through real folders: a symlink (Chrome's dangling SingletonLock), a socket or a FIFO is
// never followed or read (lstat).
const files = dir => (existsSync(dir) ? readdirSync(dir).flatMap(f => {
  const p = join(dir, f);
  const st = lstatSync(p);
  if (st.isDirectory()) return files(p);
  return st.isFile() ? [p] : [];
}) : []);
export const passwordHits = (dir, secrets) => files(dir).reduce((n, f) => n + scanHits(readFileSync(f).toString('latin1'), secrets), 0);

export function writeFile(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

export const profileVersion = () => run('git', ['log', '-1', '--format=%h', '--', 'profiles/report-editor'], { cwd: SKILL_DIR, timeout: 10000 })
  .then(r => r.stdout.trim() || 'uncommitted', () => 'unknown');
