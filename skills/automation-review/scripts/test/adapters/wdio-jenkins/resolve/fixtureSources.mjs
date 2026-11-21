// Test helper: the saved spec-source fixture as { [repoPath]: text } (like evidence/_spec/<sha8>/).
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SHA8 = '7989aecb'
export const COMMIT = '7989aecb4670f49ea5afc42c7b54cf20c2dbc9d4'
export const SPEC_ROOT = 'tests/wdio'
export const FIXTURE_DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', SHA8)
// Custom-app shapes from web-dossier m2021 (F1, 2026-11-20): see fixtures/README.md.
export const CUSTOMAPP_DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'm2021-customapp')
// Library shapes from web-dossier m2021 at 7a3df0ed (F1h, 2026-11-21): see fixtures/README.md.
export const LIBRARY_DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'm2021-library')

const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name)
  return statSync(path).isDirectory() ? walk(path) : [path]
})

export const fixtureFiles = (dir = FIXTURE_DIR) =>
  Object.fromEntries(walk(dir).map((p) => [relative(dir, p).split(sep).join('/').replace(/\.txt$/, ''), readFileSync(p, 'utf8')]))

export const SPECS = Object.freeze({
  menubar: 'tests/wdio/specs/regression/reportEditor/ReportEditor_menubar.spec.js',
  dnd: 'tests/wdio/specs/regression/reportEditor/reportUICheck/ReportEditor_UICheck_authoring_dnd.spec.js',
  rendering: 'tests/wdio/specs/regression/reportEditor/reportUICheck/ReportEditor_rendering.spec.js',
  reset: 'tests/wdio/specs/regression/dossier/ResetFromInfoWindow.spec.js',
})

export const spec = (name, line) => `spec:${SPECS[name]}@${SHA8}:L${line}`

const sha256 = (text) => createHash('sha256').update(text).digest('hex')

/** raw.specSources as gather builds it, from the fixture files. */
export const fixtureSpecSources = (files = fixtureFiles()) => ({
  commit: COMMIT,
  sha8: SHA8,
  files: Object.fromEntries(Object.entries(files).map(([path, text]) => [path, { text, file: `evidence/_spec/${SHA8}/${path}`, sha256: sha256(text) }])),
  missing: {},
  error: null,
})
