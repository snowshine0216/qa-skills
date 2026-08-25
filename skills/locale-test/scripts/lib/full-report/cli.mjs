import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { collectLocaleArtifacts } from './artifacts.mjs'
import { buildFullSummaryManifest } from './manifest.mjs'
import { parseFullSummaryOptions } from './options.mjs'

function prepareOutputDirectories(outputDir, locales) {
  mkdirSync(outputDir, { recursive: true })
  locales.forEach(locale => mkdirSync(join(outputDir, locale), { recursive: true }))
}

export function main(args = process.argv.slice(2)) {
  const options = parseFullSummaryOptions(args)
  const artifacts = collectLocaleArtifacts(options)
  prepareOutputDirectories(options.outputDir, artifacts.map(artifact => artifact.locale))
  const manifest = buildFullSummaryManifest({ artifacts, outputDir: options.outputDir })
  const manifestPath = join(options.outputDir, 'spawn_manifest.json')
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`[locale-test full-summary] Locales: ${artifacts.map(item => item.locale).join(', ')}`)
  console.log(`[locale-test full-summary] Requests: ${manifest.requests.length}`)
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
  return manifestPath
}
