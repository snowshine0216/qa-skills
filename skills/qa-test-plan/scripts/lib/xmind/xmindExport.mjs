import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseXMindMarkToXMindFile } from '@markxmind/markxmind-core';
import { readPlan } from '../../../../../lib/qa-plans/readPlan.mjs';
import { planToXmindmark } from './planToXmindmark.mjs';

export async function exportPlanToXmind(featureDir, outputPath) {
  const plan = await readPlan(resolve(featureDir));
  const archive = await parseXMindMarkToXMindFile(planToXmindmark(plan));
  const target = resolve(outputPath);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, Buffer.from(archive));
  return target;
}
