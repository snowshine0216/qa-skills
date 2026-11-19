#!/usr/bin/env node
// LaunchAgent entry point (pilot 2026-11-19, macOS TCC): launchd's /bin/bash may not read a script under
// ~/Documents ("Operation not permitted", exit 126), but node, exec'd by the wrapper, may spawn /bin/bash
// on it (probe 2026-11-19). So the wrapper execs `node scheduledEntry.mjs <profile> [--force]`, and this
// runs scheduled.sh with the same arguments, inherits stdio and exits with its code (128 + n on a signal).
// It starts no agent CLI itself: scheduled.sh stays the only launcher (agentLauncherPin.test.mjs).
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCHEDULED_SH = join(dirname(fileURLToPath(import.meta.url)), 'scheduled.sh')
const SIGNALS = Object.freeze({ SIGHUP: 1, SIGINT: 2, SIGKILL: 9, SIGTERM: 15 })
// Outer safety net only: scheduled.sh times its sessions out itself (A 90 min + B 120 min by default).
const ENTRY_TIMEOUT_MS = 4 * 60 * 60 * 1000

const r = spawnSync('/bin/bash', [SCHEDULED_SH, ...process.argv.slice(2)], { stdio: 'inherit', timeout: ENTRY_TIMEOUT_MS, killSignal: 'SIGTERM' })
process.exit(r.status ?? 128 + (SIGNALS[r.signal] ?? 1))
