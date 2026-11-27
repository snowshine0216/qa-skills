// Pure planning for `cc-magpie desktop sync`: which shared items of ~/.claude
// Claude Magpie.app's config folder links to, and which settings keys it copies.

export const SHARED_ITEMS = Object.freeze([
  'skills',
  'agents',
  'rules',
  'CLAUDE.md',
  'plugins/installed_plugins.json',
  'plugins/known_marketplaces.json',
  'plugins/marketplaces',
  'plugins/cache',
  'plugins/blocklist.json',
])

export const SHARED_SETTINGS_KEYS = Object.freeze(['enabledPlugins', 'extraKnownMarketplaces'])

const KIND_NAMES = Object.freeze({ file: 'a real file', dir: 'a real directory' })

function linkAction({ sourceExists, target }, source) {
  if (!sourceExists) return { action: 'skipped', detail: 'no source' }
  if (target.kind === 'missing') return { action: 'link' }
  if (target.kind === 'link' && target.linkTo === source) return { action: 'ok' }
  if (target.kind === 'link') return { action: 'conflict', detail: `links to ${target.linkTo}` }
  return { action: 'conflict', detail: `is ${KIND_NAMES[target.kind] ?? target.kind}` }
}

// items: [{ name, sourceExists, target: { kind: 'missing'|'link'|'file'|'dir', linkTo? } }]
export function planLinks(items, sourceDir, targetDir) {
  return items.map((item) => {
    const source = `${sourceDir}/${item.name}`
    return { name: item.name, ...linkAction(item, source), source, target: `${targetDir}/${item.name}` }
  })
}

export function mergeSettings(target, source) {
  const shared = SHARED_SETTINGS_KEYS.filter((key) => key in source).map((key) => [key, source[key]])
  return { ...target, ...Object.fromEntries(shared) }
}

export function parseConfigDir(launcherText) {
  const match = /^\s*(?:export\s+)?CLAUDE_CONFIG_DIR=(?:'([^']*)'|"([^"]*)"|(\S+))/m.exec(launcherText)
  return match ? (match[1] ?? match[2] ?? match[3]) : null
}
