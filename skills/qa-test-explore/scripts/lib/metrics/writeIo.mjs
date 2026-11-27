// The I/O edge of the explore_run record (X7a): read the explore folder, build the record (record.mjs), validate it
// and write it with lib/task-metrics writeTaskMetrics (atomic, the previous file kept in metrics/versions/).
// Never throws: every problem is a { warning }.
//   summary.json: required and valid (qa-test-explore-run/v1), else no record. triage.json: optional; a bad one,
//   or one of another run, is ignored with a warning. sessions: the folder's own stamps (skill qa-test-explore)
//   with their clipped transcript usage (lib/task-metrics stampedSessionsIo.mjs). activity: the summary's
//   startedAt / endedAt and the `at` of every qa-test-explore effort entry.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { effortOf } from '../../../../../lib/task-metrics/effort.mjs';
import { readEffort } from '../../../../../lib/task-metrics/effortIo.mjs';
import { harnessVersionOf } from '../../../../../lib/task-metrics/harnessVersion.mjs';
import { stampedSessionsOf } from '../../../../../lib/task-metrics/stampedSessionsIo.mjs';
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs';
import { writeTaskMetrics } from '../../../../../lib/task-metrics/writeIo.mjs';
import { validateRecord } from '../record.mjs';
import { SKILL, buildExploreRunRecord } from './record.mjs';

export const SKILL_MD = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'SKILL.md');
const TRIAGE_SCHEMA = 'qa-test-explore-triage/v1';
const EVIDENCE = Object.freeze(['summary.json', 'triage.json', 'improve/proposals.md', 'metrics/human-effort.jsonl', 'receipts/']);

const readTextOr = (path, fallback) => (existsSync(path) ? readFileSync(path, 'utf8') : fallback);
const messageOf = err => (err instanceof Error ? err.message : String(err));

const parseJson = text => {
  try {
    return { value: JSON.parse(text) };
  } catch (err) {
    return { error: messageOf(err) };
  }
};

function readSummary(dir) {
  const path = join(dir, 'summary.json');
  if (!existsSync(path)) return { warning: `no summary.json in ${dir}; no record written` };
  const { value, error } = parseJson(readFileSync(path, 'utf8'));
  const problems = error ? [error] : validateRecord(value);
  return problems.length ? { warning: `summary.json is not valid; no record written: ${problems.join('; ')}` } : { summary: value };
}

function readTriage(dir, runId) {
  const path = join(dir, 'triage.json');
  if (!existsSync(path)) return { triage: null };
  const { value } = parseJson(readFileSync(path, 'utf8'));
  const good = value?.schema === TRIAGE_SCHEMA && value.runId === runId && Array.isArray(value.entries);
  return good ? { triage: value } : { triage: null, warning: `triage.json is not a ${TRIAGE_SCHEMA} file of run ${runId}; ignored` };
}

function effortFor(dir) {
  const { entries, errors } = readEffort(dir);
  const own = entries.filter(e => e.skill === SKILL);
  return { effort: effortOf(own), times: own.map(e => e.at), warning: errors.length ? `effort log lines skipped: ${errors.join('; ')}` : null };
}

/** → { record, warnings } | { warning } for the explore folder. */
export function gatherExploreRun({ exploreDir, now, projectsDir, skillMdPath = SKILL_MD }) {
  const { summary, warning } = readSummary(exploreDir);
  if (!summary) return { warning };
  const nowIso = now.toISOString();
  const triage = readTriage(exploreDir, summary.runId);
  const effort = effortFor(exploreDir);
  const record = buildExploreRunRecord({
    summary, triage: triage.triage, effort: effort.effort, recordedAt: nowIso,
    harnessVersion: harnessVersionOf(readTextOr(skillMdPath, '')),
    sessions: stampedSessionsOf({ runDir: exploreDir, skill: SKILL, nowIso, projectsDir }),
    activity: [summary.startedAt, summary.endedAt, ...effort.times],
    evidence: EVIDENCE.filter(rel => existsSync(join(exploreDir, rel))),
  });
  return { record, warnings: [triage.warning, effort.warning].filter(Boolean) };
}

/**
 * → { written, warnings } | { dryRun: true, record, warnings } | { warning }. Never throws.
 * opts: { exploreDir, dryRun, now: Date, projectsDir, skillMdPath }.
 */
export async function writeExploreRunMetrics(opts) {
  try {
    const { record, warnings, warning } = gatherExploreRun(opts);
    if (!record) return { warning };
    const errors = validateTaskMetrics(record, { runDir: opts.exploreDir });
    if (errors.length) return { warning: `explore_run record is invalid; no record written: ${errors.join('; ')}` };
    if (opts.dryRun) return { dryRun: true, record, warnings };
    return { written: writeTaskMetrics(opts.exploreDir, record, { now: opts.now }).path, warnings };
  } catch (err) {
    return { warning: `explore_run record not written: ${messageOf(err)}` };
  }
}
