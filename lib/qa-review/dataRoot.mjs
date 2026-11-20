// The automation-review data-root layout (SPEC-review-run "Data-root registries"). Pure path
// arithmetic, no I/O. automation-review writes these files; harness-scorecard reads them. Both import
// the layout from here, so the writer and the reader cannot drift apart.
//   <dataRoot>/output/automation-review/<profile>/<run>/     run folders
//   <dataRoot>/output/automation-review/registry/             known-issues.json, outcomes.jsonl,
//                                                              approvals.jsonl, schedule-log.jsonl,
//                                                              schedule-settings.jsonl
//   <dataRoot>/output/automation-review/logs/sessions/        scheduled-session output and each profile's
//                                                              quiet fire log (<profile>-fires.jsonl: the
//                                                              hourly not-due fires, SPEC-scheduler F2)
import { join } from 'node:path';

export const AREVIEW_OUTPUT_DIR = join('output', 'automation-review');
export const REGISTRY_DIR_NAME = 'registry';

export const registryDir = (dataRoot) => join(dataRoot, AREVIEW_OUTPUT_DIR, REGISTRY_DIR_NAME);
export const knownIssuesPath = (dataRoot) => join(registryDir(dataRoot), 'known-issues.json');
export const outcomesPath = (dataRoot) => join(registryDir(dataRoot), 'outcomes.jsonl');
export const approvalsPath = (dataRoot) => join(registryDir(dataRoot), 'approvals.jsonl');
export const scheduleLogPath = (dataRoot) => join(registryDir(dataRoot), 'schedule-log.jsonl');
export const scheduleSettingsPath = (dataRoot) => join(registryDir(dataRoot), 'schedule-settings.jsonl');
export const sessionLogsDir = (dataRoot) => join(dataRoot, AREVIEW_OUTPUT_DIR, 'logs', 'sessions');
export const scheduleFiresPath = (dataRoot, profile) => join(sessionLogsDir(dataRoot), `${profile}-fires.jsonl`);

/** The one folder of a run: <dataRoot>/output/automation-review/<profile>/<runId without "<profile>:">, or null. */
export const runFolderOf = (dataRoot, runId) => {
  const at = typeof runId === 'string' ? runId.indexOf(':') : -1;
  return at > 0 ? join(dataRoot, AREVIEW_OUTPUT_DIR, runId.slice(0, at), runId.slice(at + 1)) : null;
};
