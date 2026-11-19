// The per-profile LaunchAgent (SPEC-scheduler "Trigger", "Install", "Owner change 2026-11-19"). Pure.
// One agent per profile, label com.qa-skills.automation-review.<profile>, fires daily at settings.at
// (launchd runs a missed time on wake). macOS privacy (TCC) stops launchd's /bin/bash from reading
// scripts under ~/Documents (pilot 2026-11-19: "Operation not permitted", exit 126), so the plist runs a
// wrapper in Application Support that execs node on scheduledEntry.mjs <profile>, which runs
// scheduled.sh (the gate, lock and sessions live there, T24). Logs go to the data root.
import { dirname, join } from 'node:path'
import { AREVIEW_OUTPUT_DIR } from '../../../../../lib/qa-review/dataRoot.mjs'
import { buildPlist, buildWrapper, parseClock } from '../../../../../lib/schedule/plist.mjs'

// Passed through so Jenkins, Jira and gh calls behave as in the owner's shell (no secrets here).
export const PASSED_ENV = Object.freeze(['PATH', 'HOME', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy', 'NVM_DIR'])

export const agentLabel = (profile) => `com.qa-skills.automation-review.${profile}`

export const agentFiles = (home, profile) => ({
  plist: join(home, 'Library', 'LaunchAgents', `${agentLabel(profile)}.plist`),
  wrapper: join(home, 'Library', 'Application Support', 'qa-skills', 'automation-review', `${profile}.sh`),
})

export const agentLogs = (dataRoot, profile) => ({
  out: join(dataRoot, AREVIEW_OUTPUT_DIR, 'logs', `${profile}.out.log`),
  err: join(dataRoot, AREVIEW_OUTPUT_DIR, 'logs', `${profile}.err.log`),
})

export const agentEnv = (env, dataRoot) => ({
  ...Object.fromEntries(PASSED_ENV.filter((k) => env[k] !== undefined && env[k] !== '').map((k) => [k, env[k]])),
  QA_SKILLS_MAIN_ROOT: dataRoot,
})

/** scheduledEntry.mjs next to scheduled.sh (`program`). */
export const entryOf = (program) => join(dirname(program), 'scheduledEntry.mjs')

/** { profile, at, home, dataRoot, env, program, node } → { label, files, logs, plistText, wrapperText }. */
export const agentDocuments = ({ profile, at, home, dataRoot, env, program, node }) => {
  const files = agentFiles(home, profile)
  const logs = agentLogs(dataRoot, profile)
  return {
    label: agentLabel(profile), files, logs,
    wrapperText: buildWrapper({ comment: `automation-review ${profile} trigger (written by run.sh schedule install)`, argv: [node, entryOf(program), profile] }),
    plistText: buildPlist({ label: agentLabel(profile), wrapper: files.wrapper, logFile: logs.out, errLogFile: logs.err, env: agentEnv(env, dataRoot), times: [parseClock(at)] }),
  }
}
