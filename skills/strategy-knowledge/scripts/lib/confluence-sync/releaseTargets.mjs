const releasePattern = /(\d{2})[._](\d{1,2})/

const normalizePart = value => String(value).trim().replace(/^0+/, '') || '0'
const normalizeKeyFromMatch = match => `${normalizePart(match[1])}.${normalizePart(match[2]).padStart(2, '0')}`

export function normalizeReleaseKey(title) {
  const match = String(title ?? '').match(releasePattern)
  return match ? normalizeKeyFromMatch(match) : ''
}

const parsePattern = pattern => new RegExp(pattern, 'i')

const toReleaseFolder = folder => Object.freeze({
  page_id: String(folder.page_id ?? folder.id),
  title: String(folder.title),
  release_key: normalizeReleaseKey(folder.title),
})

const sortFolders = folders => [...folders].sort((left, right) => (
  left.release_key.localeCompare(right.release_key)
  || left.page_id.localeCompare(right.page_id)
  || left.title.localeCompare(right.title)
))

const collisionFor = (releaseKey, folders) => Object.freeze({
  code: 'RELEASE_KEY_COLLISION',
  release_key: releaseKey,
  page_ids: [...folders]
    .sort((left, right) => left.page_id.localeCompare(right.page_id) || left.title.localeCompare(right.title))
    .map(folder => folder.page_id),
  titles: [...folders]
    .sort((left, right) => left.page_id.localeCompare(right.page_id) || left.title.localeCompare(right.title))
    .map(folder => folder.title),
})

export function selectReleaseFolders(children, releaseFolderPattern) {
  const matcher = parsePattern(releaseFolderPattern)
  const matching = (children ?? [])
    .filter(child => matcher.test(String(child.title ?? '')))
    .map(toReleaseFolder)
    .filter(folder => folder.release_key)

  const byKey = matching.reduce((map, folder) => {
    const next = map.get(folder.release_key) ?? []
    return map.set(folder.release_key, [...next, folder])
  }, new Map())

  const collisions = [...byKey.entries()]
    .filter(([, folders]) => {
      const pageIds = new Set(folders.map(folder => folder.page_id))
      return pageIds.size > 1
    })
    .map(([releaseKey, folders]) => collisionFor(releaseKey, folders))
    .sort((left, right) => left.release_key.localeCompare(right.release_key))

  const folders = sortFolders([...byKey.entries()]
    .filter(([, folders]) => new Set(folders.map(folder => folder.page_id)).size === 1)
    .flatMap(([, folders]) => [folders[0]]))
  return Object.freeze({
    folders: Object.freeze(folders),
    diagnostics: Object.freeze(collisions),
  })
}

const explicitReleaseMatches = (source, target) => {
  const release = normalizeReleaseKey(source.release)
  return !release || release === target.release_key
}

const toTarget = ({ source_id, page_id, title, release_key }) => Object.freeze({
  source_id,
  release: release_key,
  page_id,
  title,
})

const compareTargets = (left, right) => (
  left.source_id.localeCompare(right.source_id)
  || left.release.localeCompare(right.release)
  || left.page_id.localeCompare(right.page_id)
)

export function expandAllReleaseTargets(sources, discoveredFolders) {
  const targets = (sources ?? []).flatMap(source => (
    (discoveredFolders ?? [])
      .filter(folder => folder.source_id === source.id)
      .filter(folder => explicitReleaseMatches(source, folder))
      .map(folder => toTarget(folder))
  ))
  return Object.freeze([...targets].sort(compareTargets))
}
