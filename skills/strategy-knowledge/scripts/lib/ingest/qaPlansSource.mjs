import { mkdir, mkdtemp, readFile, rename, rm, lstat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, isAbsolute, posix } from 'node:path';
import { readContext } from '../../../../../lib/qa-plans/readContext.mjs';
import { hasSourceSecrets } from './sourceSecrets.mjs';

export const QA_PLANS_SOURCE = 'qa-plans';
export const QA_PLANS_PROMPT = 'qa-plans-source.md';
export const QA_PLANS_RUN = /^[A-Z][A-Z0-9]+-\d+\/[A-Za-z0-9][A-Za-z0-9_.-]*$/;

function snapshotDocuments(context) {
  return context.documents.map(document => {
    if (hasSourceSecrets(document.text)) throw new Error(`${document.relativePath}: secret-scan-failed`);
    const text = document.text.replace(/(!?)\[([^\]]*)\]\(([^)]+)\)/g, (link, image, label, target) => {
      if (/^https?:\/\//.test(target) || target.startsWith('#')) return link;
      const local = target.split('#')[0];
      const path = relative(context.featureDir, resolve(dirname(document.filePath), local));
      if (path === '..' || path.startsWith('../') || isAbsolute(path) || /[\\%?]/.test(local)) {
        throw new Error(`${document.relativePath}: reference must stay confined to feature`);
      }
      return !image && context.documents.some(item => item.relativePath === path) ? link : `${label} (attachment omitted)`;
    });
    return { ...document, text };
  });
}

function projectionText(document) {
  return document.text.replace(/(!?)\[([^\]]*)\]\(([^)]+)\)/g, (link, image, label, target) => {
    if (/^https?:\/\//.test(target)) return link;
    const [path, anchor] = target.split('#');
    const rooted = path ? posix.normalize(posix.join(posix.dirname(document.relativePath), path)) : document.relativePath;
    return `[${label}](${rooted}${anchor ? `#${anchor}` : ''})`;
  });
}

function snapshotFiles(context) {
  const documents = snapshotDocuments(context);
  const state = context.run.runState;
  const projection = [`# qa-plans: ${context.featureKey}/${context.runId}`,
    `Run state: ${state.status}${state.reason ? `: ${state.reason}` : ''}`,
    state.status === 'finished' ? 'Use the recorded exit criteria and remaining gaps.' : 'Run incomplete; retain pending work and provisional findings.',
    ...documents.map(document => `## Source: ${document.relativePath}\n\n${projectionText(document)}`)].join('\n\n');
  return [...documents.map(document => ({ path: document.relativePath, text: document.text })),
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

export async function collectQaPlans({ runDir, runKey, rawDir }) {
  const context = await readContext({ runDir, featureKey: runKey });
  const compileRun = `${runKey}/${context.runId}`;
  if (!QA_PLANS_RUN.test(compileRun)) throw new Error('qa-plans run id must use letters, digits, dots, underscores or hyphens');
  const files = snapshotFiles(context);
  const collected = await writeSnapshot(files, join(rawDir, QA_PLANS_SOURCE, compileRun), rawDir);
  return { collected, warnings: [], compileRun };
}
