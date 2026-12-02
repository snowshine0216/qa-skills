// Pure: the envs defect-verify can verify on, and per-ticket resolution of a repro host to a QA_ENV_<SLOT>.
// The slot keys match build-inclusion's (skills/build-inclusion/scripts/lib/slot.mjs): KIND k3s needs
// HOST, SSH_USER, SSH_PASS; KIND eks needs EKS_ALIAS (resolved by skills/eks-env/scripts/resolve-ns.sh).
// references/environments.md is the human-readable copy of this list (a test keeps them in step).

const supported = (label, kind, extra = {}) => Object.freeze({ label, support: 'supported', kind, ...extra })
const unsupported = (label, note) => Object.freeze({ label, support: 'unsupported', kind: null, note })
const eks = (alias) => supported(`mci-${alias}-dev`, 'eks', { eksAlias: alias, host: `mci-${alias}-dev.hypernow.microstrategy.com` })

export const ENV_REGISTRY = Object.freeze([
  supported('tec-l-1183620', 'k3s', { ip: '10.23.39.175', host: 'tec-l-1183620.labs.microstrategy.com' }),
  supported('tec-l-1219758', 'k3s', { ip: '10.23.36.129', host: 'tec-l-1219758.labs.microstrategy.com', note: 'Data Mask env; repro user dm2 (blank password) passes the account gate' }),
  supported('tec-l-1430177', 'k3s', { ip: '10.23.36.177', host: 'tec-l-1430177.labs.microstrategy.com', note: 'repro user tqmsuser holds bypass privileges; needs a non-bypass account for browser checks' }),
  supported('tec-l-1265449', 'k3s', { ip: '10.23.34.157', host: 'tec-l-1265449.labs.microstrategy.com' }),
  supported('tec-l-1191974', 'k3s', { ip: '10.23.38.154', host: 'tec-l-1191974.labs.microstrategy.com', note: '26.11 reference env' }),
  supported('tec-l-1301917', 'k3s', { ip: '10.23.39.162', host: 'tec-l-1301917.labs.microstrategy.com' }),
  eks('osk33'),
  eks('o2fz9'),
  eks('pq2sm'),
  eks('u6btx'),
  unsupported('tec-l-1249631', 'no slot or credentials yet'),
  unsupported('hanw16111-test', 'named customer lab; no slot or credentials'),
  unsupported('aqueduct', 'production (AQDT); not a verification target'),
  unsupported('testanalysis', 'ABA automated-test lab; verify by rerunning the ABA suite, not in a browser'),
])

const BY_LABEL = new Map(ENV_REGISTRY.map((e) => [e.label, e]))
// Every tec-w-* host is a Windows lab: out of scope, so its tickets are skipped rather than looked up.
const WINDOWS_LAB = /^tec-w-\d+$/
const WINDOWS_NOTE = 'Windows lab (tec-w-*); out of scope, skip the ticket'
const lookup = (host) => (WINDOWS_LAB.test(host) ? unsupported(host, WINDOWS_NOTE) : BY_LABEL.get(host))
const REQUIRED = Object.freeze({ k3s: ['HOST', 'SSH_USER', 'SSH_PASS'], eks: ['EKS_ALIAS'] })

export const slotOf = (label) => label.toUpperCase().replace(/-/g, '_')

// Env hosts in free text: first label of *.labs / *.hypernow / *.microstrategy.com URLs, plus bare tec-l-NNN names.
const URL_HOST = /https?:\/\/([a-z0-9-]+)\.(?:labs\.microstrategy\.com|hypernow\.microstrategy\.com|microstrategy\.com)\b/gi
const BARE = /\b(tec-[lw]-\d{6,8}|mci-[a-z0-9]{5}-dev)\b/gi
const NOT_ENVS = new Set(['www', 'community', 'docs', 'www2', 'help', 'licensing', 'download', 'downloads'])

export const extractHosts = (text) => {
  if (typeof text !== 'string' || text === '') return []
  const hits = [...text.matchAll(URL_HOST), ...text.matchAll(BARE)]
    .sort((a, b) => a.index - b.index)
    .map((m) => m[1].toLowerCase())
  return [...new Set(hits)].filter((h) => !NOT_ENVS.has(h))
}

export const slotConfigured = (config, slot) => {
  const get = (key) => config?.[`QA_ENV_${slot}_${key}`] || undefined
  const required = REQUIRED[get('KIND')]
  if (!required) return { configured: false, missing: [`QA_ENV_${slot}_KIND`] }
  const missing = required.filter((k) => !get(k)).map((k) => `QA_ENV_${slot}_${k}`)
  return { configured: missing.length === 0, missing }
}

// status: ready (slot set) | slot-missing (supported, keys absent) | unsupported (listed, out of scope) | unknown.
export const resolveHost = (host, config) => {
  const entry = lookup(host)
  if (!entry) return { host, status: 'unknown', slot: null, kind: null, missing: [], note: 'not in the env registry' }
  if (entry.support === 'unsupported') return { host, status: 'unsupported', slot: null, kind: null, missing: [], note: entry.note }
  const slot = slotOf(entry.label)
  const { configured, missing } = slotConfigured(config, slot)
  return { host, status: configured ? 'ready' : 'slot-missing', slot, kind: entry.kind, missing, note: entry.note ?? '' }
}

// Text of an ADF node (or a plain string): text runs plus link and card URLs.
const adfText = (node) => {
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(adfText).join(' ')
  if (!node || typeof node !== 'object') return ''
  const urls = [node.attrs?.url, ...(node.marks ?? []).map((m) => m?.attrs?.href)].filter(Boolean)
  return [node.text ?? '', ...urls, adfText(node.content ?? [])].join(' ')
}

const commentsOf = (fields) => {
  const c = fields?.comment
  return Array.isArray(c) ? c : (c?.comments ?? [])
}

export const ticketText = (issue) => {
  const fields = issue?.fields ?? {}
  return [fields.description, fields.environment, ...commentsOf(fields).map((c) => c?.body)].map(adfText).join('\n')
}

export const resolveTicketEnvs = (issue, config) => extractHosts(ticketText(issue)).map((h) => resolveHost(h, config))
