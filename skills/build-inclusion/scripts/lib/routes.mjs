// Pure: PR URL parsing and the repository -> deployed-evidence route table.

export const MOJO_SOURCE_PREFIX = 'production/code/mojo/js/source/'

const PR_URL = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/(\d+)(?:[/?#].*)?$/

const ROUTES = Object.freeze({
  'mstr-kiai/server': { method: 'sha', kind: 'image', image: 'iserver', gitRepo: 'mstr-kiai/server' },
  'mstr-kiai/web-dossier': { method: 'sha', kind: 'image', image: 'web-dossier', gitRepo: 'mstr-kiai/web-dossier' },
  'mstr-kiai/biweb': { method: 'sha', kind: 'image', image: 'biweb', gitRepo: 'mstr-kiai/biweb' },
  'mstr-modules/react-report-editor': { method: 'sha', kind: 'rre', image: 'web-dossier', gitRepo: 'mstr-kiai/web-dossier' },
  'mstr-kiai/mojojs': { method: 'fingerprint', kind: 'mojo', image: 'web-dossier' },
  'mstr-kiai/dossier-mobile': { method: 'sha', kind: 'ios', mobile: true },
  // CNFGPROP.PDS and friends ship in the iserver image without a component
  // commit; devops tags the repo at each installation build.
  'mstr-kiai/binsource': { method: 'sha', kind: 'snapshot', image: 'iserver', snapshotRepo: 'mstr-kiai/binsource', metadata: true },
  // Built into the Library REST jar from the Nexus build web-dossier pins.
  'mstr-kiai/admin-rest': { method: 'pin', kind: 'pin', image: 'web-dossier', gitRepo: 'mstr-kiai/web-dossier', artifact: 'admin-rest' },
  // Workstation/WebStation app-settings plugin. admin-hub pins its Nexus build
  // (ci bumps "workstation-homescreen-admin: from A to B"), and the web-dossier
  // image records the admin-hub commit as its own component.
  'mstr-kiai/workstation-homescreen-admin': {
    method: 'pin', kind: 'pin', image: 'web-dossier', gitRepo: 'mstr-kiai/admin-hub', artifact: 'workstation-homescreen-admin',
  },
  // An npm package of react-report-editor: web-dossier pins RRE, RRE's tag pins it.
  'mstr-modules/react-qualification-panel': {
    method: 'sha', kind: 'rreDep', image: 'web-dossier', gitRepo: 'mstr-kiai/web-dossier',
    package: '@mstr/react-qualification-panel', packageJson: 'production/package.json',
  },
  'mstr-kiai/workstation-settings': {
    method: 'unknown',
    kind: 'client',
    reason: 'mstr-kiai/workstation-settings ships in the Workstation app, not in a server image or container; check the Workstation build',
  },
  // <APP>/Strings.fdb: consuming plugins pull the bundle at build time, so the
  // plugin-side PR is usually closed unmerged. Merges into next, which is not a
  // release branch, so next vs the target's branch is expected.
  'mstr-kiai/productstrings': {
    method: 'ui',
    kind: 'strings',
    expectedBase: 'next',
    reason: 'mstr-kiai/productstrings ships string bundles that each consuming plugin pulls at build time, and no deployed build records which bundle it holds; confirm the changed strings in the served UI (new text shown, old text gone)',
  },
})

const isSafeSegment = (segment) => !/^\.+$/.test(segment)

export function parsePrUrl(url) {
  const m = String(url).match(PR_URL)
  if (!m) return null
  const [, owner, repo, number] = m
  if (!isSafeSegment(owner) || !isSafeSegment(repo)) return null
  return { url, owner, repo, repoFull: `${owner}/${repo}`, number: Number(number) }
}

export function routeFor(repoFull) {
  const route = ROUTES[repoFull]
  return route ? { ...route } : { method: 'unknown', kind: 'none' }
}
