// `cc-magpie desktop sync`: Claude Magpie.app's Code tab runs Claude Code in a
// config folder of its own, so it sees none of ~/.claude's skills or plugins.
// This links the shared items to ~/.claude and copies the plugin settings keys.
// It never writes inside ~/.claude and never deletes anything at a target.

import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, renameSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'

import { mergeSettings, planLinks, parseConfigDir, SHARED_ITEMS } from '../../desktop-sync.mjs'

export const LAUNCHER_PATH = 'Applications/Claude Magpie.app/Contents/MacOS/claude-magpie'
const DEFAULT_TARGET = '.claude-magpie-desktop'
const RESTART = 'Restart Claude Magpie.app so its Code tab picks this up.\n'

function readText(path) {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return null
  }
}

export function desktopConfigDir(home) {
  const launcher = readText(join(home, LAUNCHER_PATH))
  return (launcher && parseConfigDir(launcher)) || join(home, DEFAULT_TARGET)
}

function targetState(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (!stat) return { kind: 'missing' }
  if (stat.isSymbolicLink()) return { kind: 'link', linkTo: readlinkSync(path) }
  return { kind: stat.isDirectory() ? 'dir' : 'file' }
}

const observe = (sourceDir, targetDir) =>
  SHARED_ITEMS.map((name) => ({ name, sourceExists: existsSync(join(sourceDir, name)), target: targetState(join(targetDir, name)) }))

function applyLink({ action, source, target }) {
  if (action !== 'link') return
  mkdirSync(dirname(target), { recursive: true })
  symlinkSync(source, target)
}

function writeAtomic(path, text) {
  const temp = `${path}.${process.pid}.tmp`
  writeFileSync(temp, text, { mode: 0o600 })
  renameSync(temp, path)
}

function syncSettings(sourceDir, targetDir) {
  const sourceText = readText(join(sourceDir, 'settings.json'))
  if (sourceText === null) return { action: 'skipped', detail: 'no source' }
  const path = join(targetDir, 'settings.json')
  const current = JSON.parse(readText(path) ?? '{}')
  const merged = mergeSettings(current, JSON.parse(sourceText))
  if (JSON.stringify(merged) === JSON.stringify(current)) return { action: 'ok' }
  writeAtomic(path, `${JSON.stringify(merged, null, 2)}\n`)
  return { action: 'updated', detail: 'enabledPlugins, extraKnownMarketplaces' }
}

const LABELS = Object.freeze({ link: 'linked', ok: 'ok', skipped: 'skipped', conflict: 'conflict' })
const line = (action, name, detail) => `${action.padEnd(9)}${name}${detail ? `  ${detail}` : ''}\n`
const linkLine = ({ action, name, target, detail }) =>
  line(LABELS[action], name, action === 'conflict' ? `${target} ${detail}; not touched` : detail)

function assertOutside(sourceDir, targetDir) {
  const rel = relative(resolve(sourceDir), resolve(targetDir))
  if (!rel.startsWith('..')) throw new Error(`Not syncing: ${targetDir} is inside ${sourceDir}`)
}

export function runDesktopSync({ home = homedir(), writeImpl = (text) => process.stdout.write(text) } = {}) {
  const sourceDir = join(home, '.claude')
  const targetDir = desktopConfigDir(home)
  assertOutside(sourceDir, targetDir)
  const plan = planLinks(observe(sourceDir, targetDir), sourceDir, targetDir)
  plan.forEach(applyLink)
  const settings = syncSettings(sourceDir, targetDir)
  writeImpl([...plan.map(linkLine), line(settings.action, 'settings.json', settings.detail), RESTART].join(''))
  const conflicts = plan.filter(({ action }) => action === 'conflict')
  return { status: conflicts.length ? 1 : 0, signal: null }
}
