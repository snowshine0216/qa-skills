/**
 * Warn-only validator that checks the Pre-Requisites section.
 *
 * Pure function. No I/O. Returns { warnings: string[] }.
 *
 *  - WARN if `## Pre-Requisites` heading is missing entirely.
 *  - WARN per fixture-style identifier referenced in scenarios but not declared in the section.
 *  - WARN per fixture declared in the section that is never referenced by any scenario.
 *
 * Task 5 (typed prerequisite kinds + physical_base normalization, ADDITIVE):
 * a fixture table whose header carries a `Kind` column is parsed typed —
 *  - WARN on an unknown prerequisite kind;
 *  - WARN when a strategy_object row leaves a present `Physical Base` column blank
 *    (aliases such as "Flat structure" must resolve to ONE physical object);
 *  - account/environment/build/locale/manual_tool rows are environment
 *    prerequisites, never fixtures — excluded from dead-fixture warnings;
 *  - alias rows sharing a physical_base count as one object for cross-referencing.
 * Tables without a `Kind` column keep the exact legacy behavior.
 *
 * Fixture-style identifier is matched as `[A-Z][A-Za-z0-9]+_[A-Za-z0-9_]+`
 * (e.g. DSH_BasicGrid, PV_RemoveViz, USR_Owner).
 */
import { PREREQUISITE_KINDS } from '../execution/fixtureFeasibilityContract.mjs'

const PRE_REQUISITES_SECTION_RE = /(^|\n)##\s+Pre-Requisites\s*\n([\s\S]*?)(?=\n##\s|\n-\s+[A-Z]|$)/
const FIXTURE_TABLE_ROW_RE = /^\|\s*([A-Z][A-Za-z0-9]+_[A-Za-z0-9_]+)\s*\|/
const FIXTURE_REF_RE = /\b([A-Z][A-Za-z0-9]+_[A-Za-z0-9_]+)\b/g
const SEPARATOR_ROW_RE = /^\|[\s:|-]+\|$/

// '| a | b |' -> ['a', 'b']; null for non-table lines.
function parseCells(line) {
  const m = String(line ?? '').trim().match(/^\|(.*)\|$/)
  return m ? m[1].split('|').map((c) => c.trim()) : null
}

// Typed rows from tables whose header names a `Kind` column.
function parseTypedRows(sectionBody) {
  const lines = sectionBody.split('\n')
  const rows = []
  lines.forEach((line, i) => {
    const header = parseCells(line)
    if (!header || !SEPARATOR_ROW_RE.test(String(lines[i + 1] ?? '').trim())) return
    const lower = header.map((h) => h.toLowerCase())
    const kindIdx = lower.indexOf('kind')
    if (kindIdx === -1) return
    const baseIdx = lower.findIndex((h) => h === 'physical base' || h === 'physical_base')
    for (let j = i + 2; j < lines.length; j += 1) {
      const cells = parseCells(lines[j])
      if (!cells) break
      rows.push({ name: cells[0], kind: cells[kindIdx] ?? '', physical_base: baseIdx === -1 ? '' : (cells[baseIdx] ?? ''), hasBaseColumn: baseIdx !== -1 })
    }
  })
  return rows
}

function typedRowWarnings(typedRows) {
  return typedRows.flatMap((row) => {
    const warnings = []
    if (row.kind && !PREREQUISITE_KINDS.includes(row.kind)) {
      warnings.push(`Pre-Requisites row \`${row.name}\` declares unknown prerequisite kind \`${row.kind}\` (allowed: ${PREREQUISITE_KINDS.join('/')}).`)
    }
    if (row.kind === 'strategy_object' && row.hasBaseColumn && row.physical_base.trim() === '') {
      warnings.push(`Pre-Requisites row \`${row.name}\` is a strategy_object without a \`physical_base\` — alias names cannot resolve to one physical object.`)
    }
    return warnings
  })
}

// Form A: declared fixture names from table rows in the Pre-Requisites section body.
function collectDeclaredFixtures(sectionBody) {
  const declared = new Set()
  for (const line of sectionBody.split('\n')) {
    const m = line.match(FIXTURE_TABLE_ROW_RE)
    if (m) declared.add(m[1])
  }
  return declared
}

// Referenced fixture-style identifiers from the rest of the plan (post-section body).
// A fresh RegExp copy per call — FIXTURE_REF_RE carries the `g` flag's stateful
// lastIndex, so reusing the module-level instance across calls would silently
// skip matches on every call after the first.
function collectReferencedFixtures(planBody) {
  const referenced = new Set()
  const re = new RegExp(FIXTURE_REF_RE)
  let m
  while ((m = re.exec(planBody)) !== null) {
    referenced.add(m[1])
  }
  return referenced
}

function crossReferenceWarnings(declared, referenced, { nonObjectNames = new Set(), baseByName = new Map() } = {}) {
  const warnings = []
  for (const ref of referenced) {
    if (!declared.has(ref)) {
      warnings.push(`Scenario references fixture \`${ref}\` but it is not declared in the Pre-Requisites section.`)
    }
  }
  // An alias group (rows sharing a physical_base) counts as referenced when the
  // base or ANY member is referenced — one physical object, one liveness check.
  const referencedBases = new Set([...referenced].map((name) => baseByName.get(name) ?? name))
  for (const dec of declared) {
    if (nonObjectNames.has(dec)) continue // environment prerequisites are not fixtures
    const base = baseByName.get(dec) ?? dec
    if (!referenced.has(dec) && !referencedBases.has(base)) {
      warnings.push(`Pre-Requisites declares fixture \`${dec}\` but it is never referenced by any scenario (dead fixture).`)
    }
  }
  return warnings
}

export function validatePreRequisites(markdown) {
  if (typeof markdown !== 'string' || markdown.length === 0) {
    return { warnings: ['Plan markdown is empty — Pre-Requisites validator skipped'] }
  }

  const sectionMatch = markdown.match(PRE_REQUISITES_SECTION_RE)
  if (!sectionMatch) {
    return { warnings: ['Plan is missing the `## Pre-Requisites` section. Add Form A (fixture tables) or Form B ("No additional fixtures required").'] }
  }

  const sectionBody = sectionMatch[2]
  // Form B = single-line "No additional fixtures required" — skip cross-ref checks.
  if (/no additional fixtures required/i.test(sectionBody)) {
    return { warnings: [] }
  }

  const planBody = markdown.slice(sectionMatch.index + sectionMatch[0].length)
  const typedRows = parseTypedRows(sectionBody)
  const declared = collectDeclaredFixtures(sectionBody)
  const baseByName = new Map()
  for (const row of typedRows) {
    if (row.name) declared.add(row.name)
    const base = row.physical_base.trim()
    if (base) { declared.add(base); baseByName.set(row.name, base); baseByName.set(base, base) }
  }
  const nonObjectNames = new Set(typedRows.filter((r) => r.kind && r.kind !== 'strategy_object').map((r) => r.name))
  const referenced = collectReferencedFixtures(planBody)
  return { warnings: [...typedRowWarnings(typedRows), ...crossReferenceWarnings(declared, referenced, { nonObjectNames, baseByName })] }
}
