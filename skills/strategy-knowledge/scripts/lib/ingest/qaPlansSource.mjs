import { mkdir, mkdtemp, readFile, rename, rm, lstat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, isAbsolute, posix } from 'node:path';
import { readContext } from '../../../../../lib/qa-plans/readContext.mjs';
import { featureFolderKey } from '../../../../../lib/qa-plans/featureFolder.mjs';
import { hasSourceSecrets } from './sourceSecrets.mjs';

export const QA_PLANS_SOURCE = 'qa-plans';
export const QA_PLANS_PROMPT = 'qa-plans-source.md';
const FEATURE_KEY = '[A-Z][A-Z0-9]+-\\d+';
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

// A qa-plans feature folder: `BCIN-1140`, or a per-platform folder such as `BCIN-1140-web`.
// The folder name, not the base key, is the collect/compile identity, so platforms stay apart.
export const isQaPlansFeature = folder => featureFolderKey(folder, FEATURE_KEY) !== null;

// A qa-plans compile run: `<feature folder>/<run id>`.
export function isQaPlansRun(value) {
  const [feature, run, ...rest] = String(value).split('/');
  return rest.length === 0 && isQaPlansFeature(feature) && RUN_ID.test(run ?? '');
}

function within(root, path) {
  const local = relative(root, path);
  return local !== '..' && !local.startsWith('../') && !isAbsolute(local);
}

function stagedPath(context, document) {
  const runDocument = document.relativePath === 'test-results.md' || document.relativePath.startsWith('findings/');
  return runDocument ? posix.join('runs', context.runId, document.relativePath) : document.relativePath;
}

function linkedDocument(context, document, target) {
  const path = target.split('#')[0];
  const source = path ? resolve(dirname(document.filePath), path) : resolve(document.filePath);
  return context.documents.find(item => resolve(item.filePath) === source);
}

function stagedText(context, document, text = document.text) {
  return text.replace(/(!?)\[([^\]]*)\]\(([^)]+)\)/g, (link, image, label, target) => {
    if (/^https?:\/\//.test(target) || target.startsWith('#')) return link;
    const linked = linkedDocument(context, document, target);
    if (!linked) return link;
    const destination = posix.relative(posix.dirname(stagedPath(context, document)), stagedPath(context, linked));
    const anchor = target.includes('#') ? `#${target.split('#').slice(1).join('#')}` : '';
    return `${image}[${label}](${destination}${anchor})`;
  });
}

function snapshotDocuments(context) {
  return context.documents.map(document => {
    if (hasSourceSecrets(document.text)) throw new Error(`${document.relativePath}: secret-scan-failed`);
    const text = document.text.replace(/(!?)\[([^\]]*)\]\(([^)]+)\)/g, (link, image, label, target) => {
      if (/^https?:\/\//.test(target) || target.startsWith('#')) return link;
      const local = target.split('#')[0];
      const targetPath = resolve(dirname(document.filePath), local);
      if (/[\\%?]/.test(local) || isAbsolute(local)) {
        throw new Error(`${document.relativePath}: reference must stay confined to feature`);
      }
      const linked = context.documents.some(item => resolve(item.filePath) === targetPath);
      if (linked) return !image ? link : `${label} (attachment omitted)`;
      if (!within(context.featureDir, targetPath) && !within(context.runDir, targetPath)) {
        throw new Error(`${document.relativePath}: reference must stay confined to plan or run`);
      }
      return `${label} (attachment omitted)`;
    });
    return { ...document, text };
  });
}

function projectionText(context, document) {
  return document.text.replace(/(!?)\[([^\]]*)\]\(([^)]+)\)/g, (link, image, label, target) => {
    if (/^https?:\/\//.test(target)) return link;
    const linked = linkedDocument(context, document, target);
    if (linked) {
      const anchor = target.includes('#') ? `#${target.split('#').slice(1).join('#')}` : '';
      return `[${label}](${stagedPath(context, linked)}${anchor})`;
    }
    const path = target.split('#')[0];
    const rooted = path ? posix.normalize(posix.join(posix.dirname(stagedPath(context, document)), path)) : stagedPath(context, document);
    const anchor = target.includes('#') ? `#${target.split('#').slice(1).join('#')}` : '';
    return `[${label}](${rooted}${anchor})`;
  });
}

function snapshotFiles(context) {
  const documents = snapshotDocuments(context);
  const state = context.run.runState;
  const projection = [`# qa-plans: ${context.featureKey}/${context.runId}`,
    `Run state: ${state.status}${state.reason ? `: ${state.reason}` : ''}`,
    state.status === 'finished' ? 'Use the recorded exit criteria and remaining gaps.' : 'Run incomplete; retain pending work and provisional findings.',
    ...documents.map(document => `## Source: ${document.relativePath}\n\n${projectionText(context, document)}`)].join('\n\n');
  return [...documents.map(document => ({ path: stagedPath(context, document), text: stagedText(context, document) })),
    { path: QA_PLANS_PROMPT, text: projection }];
}

async function refuseSymlinks(path, root) {
  const parent = dirname(path);
  if (path !== root && parent !== path) await refuseSymlinks(parent, root);
  const entry = await lstat(path).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
  if (entry?.isSymbolicLink()) throw new Error('qa-plans staging destination must not contain symlinks');
}

async function writeSnapshot(files, destDir, rawDir) {
  await refuseSymlinks(destDir, rawDir);
  await mkdir(dirname(destDir), { recursive: true });
  const staging = await mkdtemp(join(dirname(destDir), '.collecting-'));
  try {
    for (const file of files) {
      const path = join(staging, 'snapshot', file.path);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, file.text);
    }
    const existing = await lstat(destDir).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
    if (existing) {
      const unchanged = await Promise.all(files.map(async file => {
        const path = join(destDir, file.path);
        await refuseSymlinks(path, rawDir);
        return readFile(path, 'utf8').then(text => text === file.text).catch(() => false);
      }));
      if (unchanged.every(Boolean)) return [];
      await rename(destDir, join(staging, 'previous'));
    }
    try {
      await rename(join(staging, 'snapshot'), destDir);
    } catch (error) {
      if (existing) await rename(join(staging, 'previous'), destDir);
      throw error;
    }
    return files.map(file => join(destDir, file.path));
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export async function collectQaPlans({ runDir, runKey, planDir, rawDir }) {
  const context = await readContext({ runDir, featureKey: runKey, planDir });
  const compileRun = `${runKey}/${context.runId}`;
  if (!isQaPlansRun(compileRun)) throw new Error('qa-plans run id must use letters, digits, dots, underscores or hyphens');
  const files = snapshotFiles(context);
  const collected = await writeSnapshot(files, join(rawDir, QA_PLANS_SOURCE, compileRun), rawDir);
  return { collected, warnings: [], compileRun };
}
