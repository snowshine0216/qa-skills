// skills/library-language-users/scripts/lib/languages.mjs
import { buildBaseIndex, resolveBase } from './derive.mjs'

// Model A: the user's language IS the base language. `/api/languages` only lists
// languages already configured in the metadata, so a base like English (India) may be
// absent — in that case add it by LCID (POST {baseLanguageLcid, name} with a base LCID
// not yet present registers the base itself, not a derived custom). Idempotent: only
// creates when the base is not already present.
export async function ensureBaseLanguage(rest, { baseUrl, session, entry, languages }) {
  const idx = buildBaseIndex(languages)
  const existing =
    (entry.lcid != null ? resolveBase(entry.lcid, idx) : null) ?? (entry.name ? resolveBase(entry.name, idx) : null)
  if (existing) return { status: 'present', language: existing }

  if (entry.lcid == null) {
    throw new Error(`Base language "${entry.name}" not found in metadata and no LCID provided to add it`)
  }
  if (!entry.name) {
    throw new Error(`Adding base language LCID ${entry.lcid} requires a name`)
  }
  const created = await rest.createLanguage(baseUrl, session, { baseLanguageLcid: entry.lcid, name: entry.name })
  if (!created.languageAbbreviation) {
    throw new Error(`Created base "${entry.name}" has no languageAbbreviation to derive a username from`)
  }
  return { status: 'created', language: created }
}
