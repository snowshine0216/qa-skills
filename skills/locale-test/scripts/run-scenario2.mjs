import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadDotenv, mergeConfig, resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { resolveAuthoritativeOutputPath } from '../../../lib/output.mjs'
import {
  applyScenario2LocaleOverrides,
  parseScenario2Options,
  selectScenario2Locales,
} from './lib/scenario2-options.mjs'
import { buildScenario2RunManifest } from './lib/scenario2/run-manifest.mjs'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const defaultConfigPath = resolve(scriptDir, '../locales.config.json')
const playwrightConfigPath = resolve(scriptDir, '../playwright.config.json')

function timestamp(date = new Date()) {
  const pad = value => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}-scenario2`
}

function outputBase(options) {
  if (options.outputRoot) {
    if (!isAbsolute(options.outputRoot)) throw new Error('--output-root must be an absolute path')
    return resolve(options.outputRoot, timestamp())
  }
  return resolveAuthoritativeOutputPath(resolveMainWorktreeRoot(), 'locale-test', timestamp())
}

function usage() {
  return `Usage: run-scenario2.sh [--locale CODE] [--config PATH] [--output-root PATH] [--headed|--headless]\n       [--user USER --pass PASS --url URL]`
}

function runtimeEnvironment(args, env) {
  const cliOptions = parseScenario2Options(args, env)
  if (cliOptions.help) return env
  try {
    return mergeConfig(env, loadDotenv())
  } catch (error) {
    const managedCheckout = String(error?.message || error).includes('MAIN_ROOT_MANAGED_CHECKOUT')
    if (managedCheckout && cliOptions.outputRoot) return env
    throw error
  }
}

function prepareOutputDirs(base, localeDirs) {
  mkdirSync(base, { recursive: true })
  localeDirs.forEach(dir => mkdirSync(resolve(dir, 'screenshots'), { recursive: true }))
}

export function main(args = process.argv.slice(2), env = process.env) {
  const options = parseScenario2Options(args, runtimeEnvironment(args, env))
  if (options.help) return console.log(usage())
  const config = JSON.parse(readFileSync(options.configPath ?? defaultConfigPath, 'utf8'))
  if (!config.scenario2?.expected) throw new Error('Missing scenario2.expected configuration')
  if (!config.scenario2?.libraryToolbar?.name) throw new Error('Missing scenario2.libraryToolbar.name configuration')
  const selected = selectScenario2Locales(config.locales, options.locale)
  const locales = applyScenario2LocaleOverrides(selected, options)
  const base = outputBase(options)
  const { manifest, outputDirs } = buildScenario2RunManifest({
    locales, objects: config.scenario2, base, headless: options.headless,
    runDate: new Date().toISOString(), playwrightConfigPath,
  })
  prepareOutputDirs(base, outputDirs)
  const manifestPath = resolve(base, 'spawn_manifest.json')
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  console.log(`[locale-test scenario2] Locales: ${locales.map(locale => locale.locale).join(', ')}`)
  console.log(`[locale-test scenario2] Browser mode: ${options.headless ? 'Headless On' : 'Headless Off'}`)
  console.log(`[locale-test scenario2] Output dir: ${base}`)
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main() } catch (error) {
    console.error(`[locale-test scenario2] Error: ${error.message}`)
    process.exitCode = 1
  }
}
