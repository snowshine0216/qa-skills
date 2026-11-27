// The launchd agent that keeps the pilot gateway running from login.
// It runs the guarded serve launcher (proxy preflight, Code Mode, pilot
// profile, 127.0.0.1:3445) in the foreground; launchd restarts it when it
// stops, at most once per ThrottleInterval so a failing preflight cannot
// respawn in a tight loop. Its environment is HOME and PATH only, so no host
// Claude session variables reach Magpie's subscription bridge.

import { LAUNCH_AGENT_LABEL, gatewayLogPath } from './paths.mjs'

const THROTTLE_SECONDS = 30

const escapeXml = (value) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const string = (value) => `<string>${escapeXml(value)}</string>`
const entry = (key, valueXml, indent = '  ') => [`${indent}<key>${key}</key>`, `${indent}${valueXml}`]

export function renderLaunchAgentPlist({ node, serveCli, home, path }) {
  const log = gatewayLogPath(home)
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    ...entry('Label', string(LAUNCH_AGENT_LABEL)),
    '  <key>ProgramArguments</key>',
    '  <array>',
    `    ${string(node)}`,
    `    ${string(serveCli)}`,
    '  </array>',
    '  <key>EnvironmentVariables</key>',
    '  <dict>',
    ...entry('HOME', string(home), '    '),
    ...entry('PATH', string(path), '    '),
    '  </dict>',
    ...entry('RunAtLoad', '<true/>'),
    ...entry('KeepAlive', '<true/>'),
    ...entry('ThrottleInterval', `<integer>${THROTTLE_SECONDS}</integer>`),
    ...entry('StandardOutPath', string(log)),
    ...entry('StandardErrorPath', string(log)),
    '</dict>',
    '</plist>',
    '',
  ].join('\n')
}
