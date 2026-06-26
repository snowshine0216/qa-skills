// skills/library-language-users/scripts/lib/derive.mjs
//
// In the live env a base language has baseLanguageLcid === lcid (equivalently
// baseLangLcid === 0); a derived custom gets a fresh lcid pointing back at its base.
export function isBaseLanguage(lang) {
  return lang.baseLanguageLcid === lang.lcid
}

export function buildBaseIndex(languages) {
  const byLcid = new Map()
  const byName = new Map()
  for (const l of languages) {
    if (isBaseLanguage(l)) {
      byLcid.set(l.lcid, l)
      byName.set(l.name.toLowerCase(), l)
    }
  }
  return { byLcid, byName }
}

export function resolveBase(entry, baseIndex) {
  if (typeof entry === 'number') return baseIndex.byLcid.get(entry) ?? null
  const byName = baseIndex.byName.get(String(entry).toLowerCase())
  if (byName) return byName
  const asNum = Number(entry)
  if (!Number.isNaN(asNum) && String(entry).trim() !== '') {
    return baseIndex.byLcid.get(asNum) ?? null
  }
  return null
}

// Existing aexpm_<locale> users use the hyphenated locale code (aexpm_en-IN, aexpm_zh-CN),
// i.e. the MSTR abbreviation (en_IN) with underscores converted to hyphens.
export function deriveUsername(sourceUser, abbreviation) {
  return `${sourceUser}_${abbreviation.replace(/_/g, '-')}`
}
