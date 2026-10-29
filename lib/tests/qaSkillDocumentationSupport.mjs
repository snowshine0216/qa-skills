import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const fromRoot = (...parts) => resolve(repoRoot, ...parts)
export const read = (...parts) => readFileSync(fromRoot(...parts), 'utf8')
export const parseHtml = (...parts) => new JSDOM(read(...parts)).window.document
