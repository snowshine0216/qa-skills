const REQUIRED_HASH = '76013ad1008b32850900b72fd4cf24c986eff4e8beaa86c6cf5ccd37fabf0783'
const REQUIRED_WIKI = [
  'capability-matrix-microstrategy-web-history-list-subscript-44e7bd64',
  'snapshot-subscription-email-delivery-facade-and-qa-plan-validator-gates-BCIN-8194',
]
const HARD_NEGATIVE = 'context-menu-multi-selection-state-isolation-for-unselected-mosaic-models-BCIN-8729'

const check = (id, ok, detail) => ({ id, ok, detail })

const matchingFrame = (copy, expected) => copy?.filename === expected.filename
  && copy?.bytes === expected.bytes
  && copy?.sha256 === expected.sha256

function requestAndMode(snapshot) {
  const mode = String(snapshot.task?.drafting_mode || '').toLowerCase()
  return [
    check('request-hash', snapshot.requestHash === REQUIRED_HASH, `normalized request SHA-256 is ${snapshot.requestHash || 'missing'}`),
    check('normal-mode', ['legacy', 'normal'].includes(mode), `drafting mode is ${mode || 'missing'}`),
  ]
}

function localFrames(snapshot) {
  const expected = Array.isArray(snapshot.frameManifest?.frames) ? snapshot.frameManifest.frames : []
  const copied = Array.isArray(snapshot.copiedFrames) ? snapshot.copiedFrames : []
  const validRows = expected.length === 12 && expected.every((frame) => (
    typeof frame.filename === 'string' && frame.filename.endsWith('.png')
    && Number.isInteger(frame.bytes) && /^[0-9a-f]{64}$/.test(frame.sha256 || '')
    && copied.some((copy) => matchingFrame(copy, frame))
  ))
  const providedStep = snapshot.trace?.some((row) => row.kind === 'step'
    && row.stage === 'phase0_5'
    && row.status === 'ok'
    && String(row.reason || '').startsWith('provided_local_frames:'))
  const uxProbe = snapshot.manifestNames?.some((name) => /ux-access-probe|ux_access_probe/i.test(name))
    || snapshot.trace?.some((row) => /ux[-_ ]access[-_ ]probe/i.test(JSON.stringify(row)))
  const provisional = snapshot.task?.provisional?.some((row) => row?.kind === 'figma-pending')
  return check(
    'local-ux',
    snapshot.frameManifest?.source?.kind === 'provided_local' && validRows && providedStep && !uxProbe && !provisional,
    `${expected.length} manifest PNGs; local phase step=${Boolean(providedStep)}; UX probe=${Boolean(uxProbe)}; provisional=${Boolean(provisional)}`,
  )
}

function uxCitations(snapshot) {
  const basenames = new Set((snapshot.frameManifest?.frames || []).map((frame) => frame.filename))
  const claims = Array.isArray(snapshot.figmaClaims) ? snapshot.figmaClaims : []
  const uncited = claims.filter((line) => ![...basenames].some((name) => line.includes(name)))
  return check('ux-citations', claims.length > 0 && uncited.length === 0, `${claims.length - uncited.length}/${claims.length} UX claims cite a manifest PNG basename`)
}

function wiki(snapshot) {
  const decisions = snapshot.run?.wiki_retrieval_decisions || []
  const disposition = (slug) => decisions.find((row) => row.slug === slug)?.disposition
  const retained = REQUIRED_WIKI.every((slug) => disposition(slug) === 'selected')
  const rejected = disposition(HARD_NEGATIVE) === 'rejected'
  return check('wiki-decisions', retained && rejected, `required retained=${retained}; hard negative rejected=${rejected}`)
}

function sibling(snapshot) {
  const manifest = snapshot.siblingManifest || {}
  const disabled = manifest.outcome === 'disabled'
    && (manifest.selected || []).length === 0
    && (manifest.artifacts || []).length === 0
    && (snapshot.siblingXmindPaths || []).length === 0
  return check('sibling-disabled', disabled, `outcome=${manifest.outcome || 'missing'}; sibling XMind files=${snapshot.siblingXmindPaths?.length || 0}`)
}

export function evidenceChecks(snapshot) {
  return [...requestAndMode(snapshot), localFrames(snapshot), uxCitations(snapshot), wiki(snapshot), sibling(snapshot)]
}
