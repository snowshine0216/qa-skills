// Pure: semantic parsing + comparison of test_progress STATIC headers for the
// progress migrator (Task 18 — run-artifacts/migrateProgressArtifact.mjs, its
// only consumer). The migration contract (plan Task 18 Step 1): "Parse the
// legacy static header into its semantic fields and table rows, render the
// canonical header from the frozen manifest/environment/object inputs, and
// compare semantic values before promotion. Canonical formatting may
// normalize header whitespace only when semantics are equal."
//
// Comparison model: a section ABSENT from the legacy header is tolerated —
// every canonical header block is derived from a separately verified source
// (Prerequisites from the objects artifact, Environment Pool from
// environment.json, Unsupported rows from the frozen manifest), so an older
// legacy format that simply never rendered a block makes no semantic claim to
// contradict. A section PRESENT with different semantic values, or a section
// heading this model cannot map at all, is a hard difference — the caller
// fails with PROGRESS_HEADER_MISMATCH and never silently rewrites the source.
//
// No fs/path imports — text in, structured semantics out.

import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'

const TITLE_RE = /^#\s+Test Progress\s+—\s+(.+?)\s*$/
const MARKER_RE = /coverage_contract_version:\s*(\d+)/
const SECTION_RE = /^##\s+(.+?)\s*$/
// Runtime-derived (Status Summary — normalized deterministically at assembly,
// never compared as static-header semantics) and structural (Scenarios — the
// unit blocks follow it) sections carry no static-header claim.
const IGNORED_SECTIONS = new Set(['Status Summary', 'Scenarios'])
const COMPARED_KEYS = ['title', 'contract_version', 'prerequisites', 'environment_pool', 'unsupported_units']

// Pure: `| a | b | c |` -> ['a', 'b', 'c']; null for non-row lines and the
// `| --- |` separator row.
function parseTableRow(line) {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return null
  const cells = trimmed.slice(1, -1).split('|').map((c) => c.trim())
  return cells.every((c) => /^-{3,}$/.test(c)) ? null : cells
}

// Pure: the value of a `**Label:** value` line inside a section body.
function boldFieldValue(lines, label) {
  const prefix = `**${label}:**`
  const line = lines.find((l) => l.trim().startsWith(prefix))
  return line ? line.trim().slice(prefix.length).trim() : null
}

function parsePrerequisites(lines) {
  const body = lines.map((l) => l.trim()).filter(Boolean)
  if (body.length === 0 || (body.length === 1 && /^\(none\)$/i.test(body[0]))) return { kind: 'none' }
  const dashboard = boldFieldValue(lines, 'Dashboard')
  if (dashboard !== null) {
    return { kind: 'matrix', dashboard, objects: boldFieldValue(lines, 'Objects') }
  }
  return {
    kind: 'flat',
    standalone_files: boldFieldValue(lines, 'Standalone files'),
    strategy_objects: boldFieldValue(lines, 'Strategy objects'),
  }
}

// Pure: data rows only — the `| Role | URL slots | User slots |` header row is
// presentation, not a claim; each data row is { role, url_slots, user_slots }.
function parseEnvironmentPool(lines) {
  const rows = lines.map(parseTableRow).filter((cells) => cells !== null && cells[0] !== 'Role')
  return rows.map(([role, urlSlots, userSlots]) => ({ role, url_slots: urlSlots ?? '', user_slots: userSlots ?? '' }))
}

function parseUnsupportedUnits(lines) {
  if (lines.some((l) => /^\(none\)$/i.test(l.trim()))) return []
  const rows = lines.map(parseTableRow).filter((cells) => cells !== null && cells[0] !== 'Scenario')
  return rows.map(([scenario, surface, mode, execution]) => ({ scenario, surface, mode, execution }))
}

const SECTION_PARSERS = {
  Prerequisites: ['prerequisites', parsePrerequisites],
  'Environment Pool': ['environment_pool', parseEnvironmentPool],
  'Unsupported Execution Units': ['unsupported_units', parseUnsupportedUnits],
}

// Pure: bucket the header's lines by `## ` section heading; lines before the
// first heading form the preamble (title + version marker).
function splitSections(lines) {
  const preamble = []
  const sections = []
  let current = null
  for (const line of lines) {
    const heading = SECTION_RE.exec(line)
    if (heading) {
      current = { name: heading[1], lines: [] }
      sections.push(current)
    } else if (current) {
      current.lines.push(line)
    } else {
      preamble.push(line)
    }
  }
  return { preamble, sections }
}

/**
 * Pure: parse one static header region (CRLF tolerated) into its semantic
 * fields and table rows. Fields a header does not render are null; any `## `
 * section this model cannot map that carries non-blank content is collected
 * in `unknown_sections` (an unmappable row for the caller to refuse on).
 *
 * @returns {{ title: string|null, contract_version: number|null,
 *   prerequisites: object|null, environment_pool: object[]|null,
 *   unsupported_units: object[]|null, unknown_sections: string[] }}
 */
export function parseHeaderSemantics(headerText) {
  const lines = String(headerText ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  const { preamble, sections } = splitSections(lines)

  const titleLine = preamble.map((l) => TITLE_RE.exec(l)).find(Boolean)
  const marker = MARKER_RE.exec(preamble.join('\n'))
  const semantics = {
    title: titleLine ? titleLine[1] : null,
    contract_version: marker ? Number(marker[1]) : null,
    prerequisites: null,
    environment_pool: null,
    unsupported_units: null,
    unknown_sections: [],
  }
  for (const section of sections) {
    const parser = SECTION_PARSERS[section.name]
    if (parser) {
      const [key, parse] = parser
      semantics[key] = parse(section.lines)
    } else if (!IGNORED_SECTIONS.has(section.name) && section.lines.some((l) => l.trim() !== '')) {
      semantics.unknown_sections = [...semantics.unknown_sections, section.name]
    }
  }
  return semantics
}

/**
 * Pure: compare a LEGACY header's semantics against the freshly rendered
 * CANONICAL header's. Absent-in-legacy fields are tolerated (see module
 * header); present-but-different values and unmappable legacy sections each
 * yield one difference entry. `{ equal: true }` means canonical formatting
 * may replace the legacy formatting losslessly.
 *
 * @returns {{ equal: boolean, differences: Array<{ section: string, legacy: unknown, canonical: unknown }> }}
 */
export function compareHeaderSemantics(legacy, canonical) {
  const differences = []
  for (const key of COMPARED_KEYS) {
    if (legacy[key] === null || legacy[key] === undefined) continue
    if (canonicalLeanJson(legacy[key]) !== canonicalLeanJson(canonical[key] ?? null)) {
      differences.push({ section: key, legacy: legacy[key], canonical: canonical[key] ?? null })
    }
  }
  for (const name of legacy.unknown_sections) {
    differences.push({ section: `unknown:${name}`, legacy: name, canonical: null })
  }
  return { equal: differences.length === 0, differences }
}
