import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function jiraRuntimeProbeEnv(directory) {
  const script = join(directory, 'jira-runtime-probe.sh')
  writeFileSync(script, '#!/bin/sh\n[ "$#" -eq 1 ] && [ "$1" = me ] || exit 2\nexit 0\n', { mode: 0o700 })
  return { JIRA_CLI_SCRIPT: script }
}
