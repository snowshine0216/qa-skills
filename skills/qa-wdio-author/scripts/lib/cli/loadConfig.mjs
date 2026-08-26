import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseJsonNamed } from '../../../../../lib/json-io.mjs'
import { validateAuthorConfig } from './validateConfig.mjs'

const CONFIG_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../config')

function readNamedJson(filename) {
  const path = join(CONFIG_DIR, filename)
  return parseJsonNamed(readFileSync(path, 'utf8'), path)
}

export function loadAuthorConfig({
  environments = readNamedJson('environments.json'),
  defaults = readNamedJson('defaults.json'),
} = {}) {
  return validateAuthorConfig({ environments, defaults })
}
