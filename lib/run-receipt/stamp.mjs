#!/usr/bin/env node
// CLI: node lib/run-receipt/stamp.mjs --skill <name> --run-dir <dir> [--phase start|end]
// Writes <run-dir>/receipts/session-<runtime>-<id>.json. The only I/O in lib/run-receipt.
// When that file already holds another skill's stamp (one session, two skills, one run folder), the
// stamp goes to session-<runtime>-<id>-<skill>.json instead, so each skill keeps its own window.
// A `receipts` folder or stamp file that is a symlink is refused (exit 2), and the prior stamp is
// read without following links, capped at 64 KB; anything larger or odd counts as no prior. Every
// failure is one JSON line on stderr with exit 2, never a stack trace.
import { parseArgs } from 'node:util';
import {
  closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { buildStamp, holdsOtherSkill, isPhase, isSkillName, runtimeOf, stampFileName } from './session.mjs';

const OPTIONS = Object.freeze({
  skill: { type: 'string' },
  'run-dir': { type: 'string' },
  phase: { type: 'string', default: 'start' },
});
const MAX_PRIOR_BYTES = 64 * 1024;

const failure = (error) => ({ code: 2, stdout: '', stderr: JSON.stringify({ error }) });

const parse = (argv) => {
  try {
    return { values: parseArgs({ args: argv, options: OPTIONS, strict: true }).values };
  } catch (err) {
    return { error: `invalid arguments: ${err.message}` };
  }
};

const isDirectory = (path) => existsSync(path) && statSync(path).isDirectory();

const validate = (values, cwd, env) => {
  if (!isSkillName(values.skill)) return { error: 'skill must match ^[a-z0-9-]+$' };
  if (!isPhase(values.phase)) return { error: 'phase must be start or end' };
  const runDir = typeof values['run-dir'] === 'string' ? resolve(cwd, values['run-dir']) : null;
  if (!runDir || !isDirectory(runDir)) return { error: 'run-dir must be an existing directory' };
  const fileName = stampFileName(runtimeOf(env));
  const skillFileName = stampFileName({ ...runtimeOf(env), skill: values.skill });
  if (!fileName || !skillFileName) return { error: 'session id must be 1-128 characters of [A-Za-z0-9._-]' };
  return { request: { skill: values.skill, phase: values.phase, runDir, fileName, skillFileName } };
};

const isSymlink = (path) => {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
};

const parsePrior = (text) => {
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const openNoFollow = (path) => {
  try {
    return openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch {
    return null;
  }
};

// A regular file of at most 64 KB, opened without following a symlink; otherwise null. Shared: any
// reader of a stamp or small JSON record in a run folder reads it this way.
export const readPrior = (path) => {
  const fd = openNoFollow(path);
  if (fd === null) return null;
  try {
    const stat = fstatSync(fd);
    return stat.isFile() && stat.size <= MAX_PRIOR_BYTES ? parsePrior(readFileSync(fd, 'utf8')) : null;
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
};

const writeAtomic = (path, text) => {
  const tmp = `${path}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    writeFileSync(tmp, text, { flag: 'wx' });
    renameSync(tmp, path);
  } finally {
    rmSync(tmp, { force: true });
  }
};

// The default file and its prior, or the skill's own file when the default holds another skill.
const chooseTarget = (receiptsDir, { skill, fileName, skillFileName }) => {
  const defaultTarget = join(receiptsDir, fileName);
  if (isSymlink(defaultTarget)) return { error: 'stamp path is a symlink' };
  const defaultPrior = readPrior(defaultTarget);
  if (!holdsOtherSkill(defaultPrior, skill)) return { target: defaultTarget, prior: defaultPrior };
  const target = join(receiptsDir, skillFileName);
  return isSymlink(target) ? { error: 'stamp path is a symlink' } : { target, prior: readPrior(target) };
};

const writeStamp = (request, { env, now }) => {
  const receiptsDir = join(request.runDir, 'receipts');
  if (isSymlink(receiptsDir)) return { error: 'receipts path is a symlink' };
  mkdirSync(receiptsDir, { recursive: true });
  const chosen = chooseTarget(receiptsDir, request);
  if (chosen.error) return chosen;
  const stamp = buildStamp({ skill: request.skill, env, now, phase: request.phase, prior: chosen.prior });
  writeAtomic(chosen.target, `${JSON.stringify(stamp, null, 2)}\n`);
  return { target: chosen.target };
};

// The error code only (e.g. EACCES): no path, no message text, no stack.
const writeFailure = (err) => failure(`could not write the stamp: ${typeof err?.code === 'string' ? err.code : 'ERROR'}`);

export const main = (argv, deps = {}) => {
  const env = deps.env ?? process.env;
  const now = deps.now ?? new Date().toISOString();
  const cwd = deps.cwd ?? process.cwd();
  const parsed = parse(argv);
  if (parsed.error) return failure(parsed.error);
  const checked = validate(parsed.values, cwd, env);
  if (checked.error) return failure(checked.error);
  try {
    const written = writeStamp(checked.request, { env, now });
    return written.error ? failure(written.error) : { code: 0, stdout: written.target, stderr: '' };
  } catch (err) {
    return writeFailure(err);
  }
};

const isEntry = () => Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntry()) {
  const result = main(process.argv.slice(2));
  if (result.stdout) process.stdout.write(`${result.stdout}\n`);
  if (result.stderr) process.stderr.write(`${result.stderr}\n`);
  process.exitCode = result.code;
}
