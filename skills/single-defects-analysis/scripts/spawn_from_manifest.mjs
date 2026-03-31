#!/usr/bin/env node
import { buildSpawnTask, parseCliArgs, stubContentFor, runFromManifest, runCli } from '../../../lib/spawn-from-manifest.mjs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

export { buildSpawnTask, parseCliArgs, stubContentFor, runFromManifest }

const currentPath = fileURLToPath(import.meta.url)
const executedPath = process.argv[1] ? resolve(process.argv[1]) : ''
if (currentPath === executedPath) {
  runCli(process.argv.slice(2)).catch(err => { console.error(err.message); process.exit(1) })
}
