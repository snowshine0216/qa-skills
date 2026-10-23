import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parseXMindMarkToXMindFile } from '@markxmind/markxmind-core';
import { readPlan } from '../../../../../lib/qa-plans/readPlan.mjs';
import { planToXmindmark } from './planToXmindmark.mjs';

function isMissing(error) {
  return error.code === 'ENOENT';
}

async function sourcePaths(featureDir, plan) {
  const caseDir = join(featureDir, 'cases');
  let entries = [];
  try {
    entries = await readdir(caseDir, { withFileTypes: true });
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
  return [plan.filePath, ...entries
    .filter(entry => entry.isFile() || entry.isSymbolicLink())
    .map(entry => join(caseDir, entry.name))];
}

async function assertXmindTarget(target, featureDir, plan) {
  if (!target.toLowerCase().endsWith('.xmind')) throw new Error('XMind output path must end in .xmind');
  let outputStat;
  try {
    outputStat = await stat(target);
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
  if (!outputStat) return;
  const paths = await sourcePaths(featureDir, plan);
  const sourceStats = await Promise.all(paths.map(path => stat(path)));
  if (sourceStats.some(source => source.dev === outputStat.dev && source.ino === outputStat.ino)) {
    throw new Error('XMind output aliases a source plan or case file');
  }
}

export async function exportPlanToXmind(featureDir, outputPath) {
  const plan = await readPlan(resolve(featureDir));
  const target = resolve(outputPath);
  await assertXmindTarget(target, resolve(featureDir), plan);
  const archive = await parseXMindMarkToXMindFile(planToXmindmark(plan));
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, Buffer.from(archive));
  return target;
}
