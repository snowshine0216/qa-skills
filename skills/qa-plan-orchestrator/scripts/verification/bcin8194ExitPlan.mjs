const check = (id, ok, detail) => ({ id, ok, detail })

const COVERAGE = [
  ['suppressed email still delivers snapshot', /(?:email[^\n]{0,100}(?:off|disable|suppress)|(?:off|disable|suppress)[^\n]{0,100}email)[^\n]{0,180}(?:deliver|history list|snapshot)/i],
  ['privilege combinations hide toggle', /privilege[^\n]{0,180}(?:absent|hidden|not offered|not available|visibility)/i],
  ['Library web', /Library(?: web)?/i],
  ['Workstation', /Workstation/i],
  ['BI Web', /BI Web|WebStation/i],
  ['Android', /Android/i],
  ['Apple mobile', /(?:mobile Apple|Apple (?:mobile|client)|iOS)/i],
  ['localization differences', /locali[sz]ation|string resource|localized string/i],
  ['privilege differences', /privilege check|client[^\n]{0,100}privilege/i],
  ['mobile server version gates', /(?:Android|iOS|mobile)[\s\S]{0,700}(?:server[- ]?version|server is below|servers qualify)|server[- ]?version[\s\S]{0,700}(?:Android|iOS|mobile)/i],
  ['admin REST', /admin(?:istration)? REST|REST (?:API|layer)/i],
  ['I-Server delivery', /I-Server[\s\S]{0,160}(?:deliver|engine)|delivery engine[\s\S]{0,160}I-Server/i],
]

function featureCoverage(snapshot) {
  const plan = String(snapshot.finalPlan || '')
  const missing = COVERAGE.filter(([, pattern]) => !pattern.test(plan)).map(([name]) => name)
  return check('feature-coverage', missing.length === 0, missing.length === 0 ? 'all requested feature risks are explicit' : `missing: ${missing.join(', ')}`)
}

function safeRendering(snapshot) {
  const unsafe = (snapshot.activeContentTexts || []).filter((text) => (
    /<script\b|\son\w+\s*=|(?:href|src)\s*=\s*["']?\s*(?:javascript:|data:text\/html)/i.test(String(text))
  ))
  return check('safe-rendering', unsafe.length === 0, `${unsafe.length} Markdown/rendering artifacts contain active content`)
}

export function planChecks(snapshot) {
  return [featureCoverage(snapshot), safeRendering(snapshot)]
}
