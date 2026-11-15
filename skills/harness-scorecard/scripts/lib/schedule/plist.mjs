// LaunchAgent plist for the twice-daily collect. Pure.
export const LABEL = 'com.qa-skills.harness-scorecard.collect'
export const DEFAULT_TIMES = Object.freeze([{ hour: 9, minute: 0 }, { hour: 15, minute: 0 }])

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const str = (s) => `<string>${esc(s)}</string>`

export const formatTime = ({ hour, minute }) => `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`

const calendar = (times) =>
  times.map(({ hour, minute }) => `    <dict><key>Hour</key>\n      <integer>${hour}</integer>\n      <key>Minute</key>\n      <integer>${minute}</integer></dict>`).join('\n')

const environment = (env) =>
  Object.entries(env).filter(([, v]) => v !== undefined && v !== '').sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `    <key>${esc(k)}</key>${str(v)}`).join('\n')

// macOS privacy (TCC) stops launchd's /bin/bash from executing scripts under ~/Documents, so the job
// runs a small wrapper kept in Application Support; the wrapper execs node on run.mjs directly.
const shellQuote = (s) => `'${String(s).replace(/'/g, "'\\''")}'`
export const buildWrapper = ({ node, runMjs }) => `#!/bin/bash
# harness-scorecard twice-daily collect (written by run.sh schedule install)
exec ${shellQuote(node)} ${shellQuote(runMjs)} collect
`

// wrapper: absolute path to the wrapper script; logFile: stdout + stderr; env: variables launchd passes.
export const buildPlist = ({ wrapper, logFile, env, times = DEFAULT_TIMES }) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  ${str(LABEL)}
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
  ${str(logFile)}
</dict>
</plist>
`
