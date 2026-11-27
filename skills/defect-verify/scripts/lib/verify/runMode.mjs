// A run's mode (SPEC auto-mode A1): `start` writes <RUN_DIR>/mode.json { mode, at }, every later verb reads it.
// auto (the default) needs no approve-cases / approve-verdict gate and applies without --confirmed.
// A run folder without the file (or with anything unreadable) is interactive, so older runs keep their gates.
// Pure, except readRunMode, whose only I/O is the injected deps.readJson.
import { join } from 'node:path'

export const MODES = Object.freeze(['auto', 'interactive'])
export const DEFAULT_MODE = 'auto'
export const LEGACY_MODE = 'interactive'
export const MODE_FILE = 'mode.json'

const MODE_ERROR = '--mode needs auto|interactive'

/** start args → { mode } (default auto) or { error }. */
export const parseModeFlag = (args) => {
  const i = args.indexOf('--mode')
  if (i < 0) return { mode: DEFAULT_MODE }
  const value = args[i + 1]
  return MODES.includes(value) ? { mode: value } : { error: `${MODE_ERROR}, got ${JSON.stringify(value ?? '')}` }
}

export const buildModeRecord = (mode, now) => ({ mode, at: now.toISOString() })

/** A parsed mode.json → its mode; anything else is interactive. */
export const modeOf = (value) => (MODES.includes(value?.mode) ? value.mode : LEGACY_MODE)

/** The mode of a run folder; no folder, no reader or no readable file is interactive. Never throws. */
export const readRunMode = (runDir, deps) => {
  if (typeof runDir !== 'string' || typeof deps?.readJson !== 'function') return LEGACY_MODE
  try {
    return modeOf(deps.readJson(join(runDir, MODE_FILE)))
  } catch {
    return LEGACY_MODE
  }
}
