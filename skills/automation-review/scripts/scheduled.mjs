#!/usr/bin/env node
// The scheduled.sh helper entry (T24): `session`, `log`, `field` (lib/cli/scheduled.mjs). Internal to
// scheduled.sh; not a run.sh verb, so a scheduled session's run.sh allow-list cannot reach the log writer.
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { scheduledMain } from './lib/cli/scheduled.mjs'

if (isMainModule(import.meta.url)) {
  process.exitCode = await scheduledMain(process.argv.slice(2))
}
