// The ref page's <style> block, verbatim (styles.css, snapshot-tested against the ref).
// Read once at import: a static asset shipped beside this module.
import { readFileSync } from 'node:fs'

export const STYLES = readFileSync(new URL('./styles.css', import.meta.url), 'utf8')
