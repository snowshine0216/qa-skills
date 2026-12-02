// Pure: turn deployed-workload JSON into an image-name -> tag map.

export function parseImageRef(ref) {
  const text = String(ref ?? '')
  if (text.includes('@')) return null
  const lastSlash = text.lastIndexOf('/')
  const nameAndTag = text.slice(lastSlash + 1)
  const colon = nameAndTag.lastIndexOf(':')
  if (colon <= 0) return null
  return { name: nameAndTag.slice(0, colon), tag: nameAndTag.slice(colon + 1) }
}

const mainContainers = (item) => item?.spec?.template?.spec?.containers ?? []

// k3s `kubectl get deploy,sts -o json`. Init containers are utility images
// (mstr-utilbox) and never carry the product build, so only main containers count.
export function imagesFromK3sJson(json) {
  const refs = (json?.items ?? [])
    .flatMap(mainContainers)
    .map((container) => parseImageRef(container.image))
    .filter(Boolean)
  return refs.reduce(
    (acc, { name, tag }) => (name in acc ? acc : { ...acc, [name]: tag }),
    {},
  )
}

// EKS `kubectl get mstrenvironment -o json`.
export function imagesFromMstrEnvironment(json) {
  const items = json?.items ?? []
  if (items.length !== 1) {
    throw new Error(`expected exactly one MstrEnvironment, found ${items.length}`)
  }
  const spec = items[0].spec ?? {}
  return { images: { ...(spec.imageTags ?? {}) }, buildNumber: spec.buildNumber ?? null }
}

// 'm2021-.-11.6.1200.00680' -> '11.6.1200' (the release line the image was built on).
export function lineFromTag(tag) {
  const m = String(tag).match(/^m\d+-\.-(\d+\.\d+\.\d+)\.\d+$/)
  return m ? m[1] : null
}

export function branchFromTag(tag) {
  const m = String(tag).match(/^(m\d+)-\.-/)
  return m ? m[1] : null
}

// 'm2021-.-11.7.0100.00306' -> { branch: 'm2021', line: '11.7.0100', build: 306 }, or null.
export function parseBuildTag(tag) {
  const m = String(tag).match(/^(m\d+)-\.-(\d+\.\d+\.\d+)\.(\d+)$/)
  return m ? { branch: m[1], line: m[2], build: Number(m[3]) } : null
}

// A same-branch, same-line build strictly older than `deployed`: its newest such
// build is the nearest provable lower bound for what the env runs.
export function isBuildBelow(candidate, deployed) {
  const c = parseBuildTag(candidate)
  const d = parseBuildTag(deployed)
  return Boolean(c && d && c.branch === d.branch && c.line === d.line && c.build < d.build)
}

