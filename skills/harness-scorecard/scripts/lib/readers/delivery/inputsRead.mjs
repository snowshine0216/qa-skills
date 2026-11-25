// I/O edge of the delivery source: the committed config (skills/harness-scorecard/config/
// feature-delivery.json) and the tracked-release log <data dir>/delivery-releases.jsonl
// (SPEC-feature-delivery §3.1). Validation and the replay are pure (lib/delivery/).
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseDeliveryConfig } from '../../delivery/config.mjs'
import { trackedReleases } from '../../delivery/releases.mjs'

export const DEFAULT_CONFIG_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'config', 'feature-delivery.json')
export const RELEASES_FILE = 'delivery-releases.jsonl'

const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

const parseLine = (line) => {
  try {
    return [JSON.parse(line)]
  } catch {
    return []
  }
}

// A missing file is no lines; a line that is not JSON is skipped.
export const readReleaseLines = (dataDir) => {
  const path = join(dataDir, RELEASES_FILE)
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter((line) => line.trim() !== '').flatMap(parseLine)
}

// The committed config, parsed: { ok: true, config } | { ok: false, errors }.
export const readDeliveryConfig = (configPath = DEFAULT_CONFIG_PATH) => parseDeliveryConfig(readJson(configPath))

// → { config | null, configErrors: [field], tracked: [release] }
export const loadDeliveryInputs = ({ configPath = DEFAULT_CONFIG_PATH, dataDir }) => {
  const parsed = readDeliveryConfig(configPath)
  if (!parsed.ok) return { config: null, configErrors: parsed.errors, tracked: [] }
  return { config: parsed.config, configErrors: [], tracked: trackedReleases(parsed.config.defaultReleases, readReleaseLines(dataDir)) }
}
