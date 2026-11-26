// Reads model/ac-map.md and the texts it is checked against: the feature module (its AC mentions and its
// operators), the base module (operators a row may name), the feature cfg (checked rules), and briefing.md and
// test-plan.md in the feature folder (their AC mentions). Shared by check-ac-map.mjs and check-model-coverage.mjs.
// I/O only; the logic lives in acMap.mjs.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { acIdsIn, acMapProblems, cfgInvariants, definedOperators, parseAcMap } from './acMap.mjs';

export const AC_MAP = 'ac-map.md';
const SOURCES = ['briefing.md', 'test-plan.md'];

const readOptional = path => readFile(path, 'utf8').catch(() => null);

async function mentionedIds(model, moduleText) {
  const texts = await Promise.all(SOURCES.map(name => (model.featureDir ? readOptional(join(model.featureDir, name)) : null)));
  const sources = [{ file: model.spec, text: moduleText }, ...SOURCES.map((file, k) => ({ file, text: texts[k] }))];
  return sources.filter(({ text }) => text !== null).map(({ file, text }) => ({ file, ids: acIdsIn(text) }));
}

// null when the model folder has no ac-map.md; otherwise { rows, problems }. model is graphIo.locate() output.
export async function readAcMap(model, caseIds) {
  const text = await readOptional(join(model.modelDir, AC_MAP));
  if (text === null) return null;
  const [moduleText, baseText, cfgText] = await Promise.all([
    readFile(join(model.modelDir, model.spec), 'utf8'),
    readFile(join(model.baseDir, `${model.surface.module}.tla`), 'utf8'),
    readFile(join(model.modelDir, model.cfg), 'utf8'),
  ]);
  const map = parseAcMap(text);
  const defined = new Set([...definedOperators(baseText), ...definedOperators(moduleText)]);
  const problems = acMapProblems({
    map, mentioned: await mentionedIds(model, moduleText), defined, invariants: cfgInvariants(cfgText), caseIds,
  });
  return { rows: map.rows, problems };
}
