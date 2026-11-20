// LaunchAgent plist + wrapper script for a per-user scheduled job. Pure. Used by harness-scorecard
// (twice-daily collect); moved here in T23. automation-review no longer installs a LaunchAgent
// (SPEC-scheduler F2: the Grok bot triggers it); it and lib/schedule/{settings,slots} use only parseClock.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const str = (s) => `<string>${esc(s)}</string>`

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/

export const formatTime = ({ hour, minute }) => `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`

/** 'HH:MM' → { hour, minute }, or null when it is not a 24 h clock time. */
export const parseClock = (text) => {
  const m = CLOCK.exec(typeof text === 'string' ? text : '')
  return m ? { hour: Number(m[1]), minute: Number(m[2]) } : null
}

const calendar = (times) =>
  times.map(({ hour, minute }) => `    <dict><key>Hour</key>\n      <integer>${hour}</integer>\n      <key>Minute</key>\n      <integer>${minute}</integer></dict>`).join('\n')

const environment = (env) =>
  Object.entries(env).filter(([, v]) => v !== undefined && v !== '').sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `    <key>${esc(k)}</key>${str(v)}`).join('\n')

// macOS privacy (TCC) stops launchd's /bin/bash from executing scripts under ~/Documents, so a job
// runs a small wrapper kept in Application Support; the wrapper execs its argv directly.
const BARE = /^[A-Za-z0-9_-]+$/
const shellQuote = (s) => (BARE.test(String(s)) ? String(s) : `'${String(s).replace(/'/g, "'\\''")}'`)

/** comment: one line saying what wrote it; argv: the absolute program and its arguments. */
export const buildWrapper = ({ comment, argv }) => `#!/bin/bash
# ${comment}
exec ${argv.map(shellQuote).join(' ')}
`

// label: the launchd label; wrapper: absolute path to the wrapper script; logFile: stdout (and stderr
// unless errLogFile is given); env: variables launchd passes; times: [{ hour, minute }] daily.
export const buildPlist = ({ label, wrapper, logFile, errLogFile = logFile, env, times }) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  ${str(label)}
  <key>ProgramArguments</key>
  <array>
    ${str('/bin/bash')}
    ${str(wrapper)}
  </array>
  <key>StartCalendarInterval</key>
  <array>
${calendar(times)}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
${environment(env)}
  </dict>
  <key>StandardOutPath</key>
  ${str(logFile)}
  <key>StandardErrorPath</key>
  ${str(errLogFile)}
</dict>
</plist>
`
