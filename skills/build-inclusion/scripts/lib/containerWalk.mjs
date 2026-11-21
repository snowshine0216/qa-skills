// Pure: plan the container-version walk and read devops docker/tags entries.

const IMAGE_LISTS = ['images', 'cgr_images', 'ubi_images']

// '11.6.1200.0093' -> ['11.6.1200.0093', '11.6.1200.0092', ...], at most
// `steps` entries, never below zero, zero padding kept.
export function candidateVersions(latest, steps) {
  const m = String(latest).match(/^(.*\.)(\d+)$/)
  if (!m) return []
  const [, prefix, last] = m
  const start = Number(last)
  const count = Math.min(steps, start + 1)
  return Array.from({ length: count }, (_, i) =>
    `${prefix}${String(start - i).padStart(last.length, '0')}`)
}

// '11.6.1200.0146' -> '11.6.1200' (the release line), or null.
export function versionLine(version) {
  const m = String(version).match(/^(\d+(?:\.\d+)*)\.\d+$/)
  return m ? m[1] : null
}

// Numeric, segment by segment: '11.6.1200.0146' < '11.7.0100.0001'.
export function compareVersions(a, b) {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  const i = pa.findIndex((n, k) => n !== pb[k])
  return i < 0 ? pa.length - pb.length : pa[i] - (pb[i] ?? 0)
}

// Where to start counting down. A known build number (EKS spec.buildNumber)
// is the only seed. Otherwise devops names two: the newest container and the
// newest official build. After a release-line rollover the newest container
// (11.7.0100.0001) is on a line an older env (11.6.1200.*) can never reach by
// counting down, so seeds on the image tags' line go first.
export function walkSeeds({ walkStart, latest, line }) {
  if (walkStart) return [walkStart]
  const seeds = [...new Set([latest?.latest_container_version, latest?.latest_official_build_number].filter(Boolean))]
  return [...seeds.filter((s) => versionLine(s) === line), ...seeds.filter((s) => versionLine(s) !== line)]
}

export function walkVersions(seeds, steps) {
  return [...new Set(seeds.flatMap((seed) => candidateVersions(seed, steps)))]
}

const allEntries = (tags) => IMAGE_LISTS.flatMap((list) => tags?.[list] ?? [])

export function findImageEntry(tags, name, tag) {
  return allEntries(tags).find((e) => e.name === name && e.tag === tag) ?? null
}

export function entryByName(tags, name) {
  return (tags?.images ?? []).find((e) => e.name === name) ?? null
}

// The component built from `gitRepo`. Several components may come from one
// repository (biweb ships two wars); they must agree on one commit.
export function componentCommit(entry, gitRepo) {
  const matches = Object.entries(entry?.components ?? {})
    .filter(([, c]) => c.git_repo === gitRepo && c.commit_hash)
  if (matches.length === 0) return null
  const commits = new Set(matches.map(([, c]) => c.commit_hash))
  if (commits.size !== 1) return null
  const [component, c] = matches[0]
  return { component, commit: c.commit_hash }
}
