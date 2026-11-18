// The ref page's <style> block, verbatim (styles.css, snapshot-tested against the ref), plus
// the owner-approved overrides (styles-overrides.css, 2026-11-18). Static assets read once at import.
import { readFileSync } from 'node:fs'

const asset = (name) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

export const STYLES = asset('styles.css')
export const PAGE_STYLES = `${STYLES}${asset('styles-overrides.css')}`
