import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveAuthoritativeOutputPath } from '../../../lib/output.mjs'
import { resolveMainRepoRoot } from '../../../lib/run-trace/paths.mjs'
import { buildScenario1RunManifest } from './lib/scenario1/run-manifest.mjs'
import { parseScenario1Options, selectScenario1Locales } from './lib/scenario1/options.mjs'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const defaultConfigPath = resolve(scriptDir, '../locales.config.json')
const playwrightConfigPath = resolve(scriptDir, '../playwright.config.json')

function timestamp(date = new Date()) {
  const pad = (value, width = 2) => String(value).padStart(width, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}-scenario1`
}

function outputBase(options, env) {
  const runTimestamp = timestamp()
  if (options.outputRoot) return resolve(options.outputRoot, runTimestamp)
  return resolveAuthoritativeOutputPath(resolveMainRepoRoot({ env }), 'locale-test', runTimestamp)
}

function usage() {
  return 'Usage: run.sh [--locale CODE] [--config ABS] [--output-root ABS] [--help]'
}

function prepareOutputDirs(base, localeDirs) {
  mkdirSync(base, { recursive: true })
  localeDirs.forEach(dir => mkdirSync(resolve(dir, 'screenshots'), { recursive: true }))
}

export function main(args = process.argv.slice(2), env = process.env) {
  const options = parseScenario1Options(args, env)
  if (options.help) return console.log(usage())
  const config = JSON.parse(readFileSync(options.configPath ?? defaultConfigPath, 'utf8'))
  const locales = selectScenario1Locales(config.locales, options.locale)
  const base = outputBase(options, env)
  const { manifest, outputDirs } = buildScenario1RunManifest({
    locales,
    dashboard: config.dashboard,
    outputBase: base,
    runDate: new Date().toISOString(),
    playwrightConfigPath,
  })
  prepareOutputDirs(base, outputDirs)
  const manifestPath = resolve(base, 'spawn_manifest.json')
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  console.log(`[locale-test] Config loaded: ${locales.length} locales`)
  console.log(`[locale-test] Output dir: ${base}`)
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main() } catch (error) {
    console.error(`[locale-test] Error: ${error.message}`)
    process.exitCode = 1
  }
}
