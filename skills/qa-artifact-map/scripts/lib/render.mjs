// skills/qa-artifact-map/scripts/lib/render.mjs
//
// Renders the three-sheet 'Artifact Map' workbook this skill formalizes from
// a one-off analysis script's earlier output. `buildWorkbook` is a pure
// construction of an exceljs Workbook from already-computed rows (legend.mjs /
// classify.mjs + status.mjs / runSummaryCompute.mjs) — no file reads here, no
// live Excel formulas anywhere (every number is a literal already computed by
// its source module). `writeWorkbookAtomic` is the one I/O function in this
// file: it serializes the workbook and delegates the crash-safe temp-write +
// fsync + rename dance to this repo's shared lib/json-io.mjs — see that
// module's header comment for the full recipe; this file does not reimplement
// it.
import ExcelJS from 'exceljs'
import { writeFileAtomic } from '../../../../lib/json-io.mjs'
import { parseRound } from './status.mjs'
const SHEET_STAGE_LEGEND = 'Stage Legend'
const SHEET_ARTIFACT_MAP = 'Artifact Map'
const SHEET_RUN_SUMMARY = 'Run Summary'
const STAGE_LEGEND_HEADER = [
  'Phase',
  'Name',
  'Description',
  'Dedicated Subagent(s)',
  'Artifact Count',
  'Rejected/Halted Count',
]
const ARTIFACT_MAP_HEADER = [
  '#',
  'Phase',
  'Round/Attempt',
  'Artifact File',
  'Type / Description',
  'Status',
  'Agent / Subagent',
  'Prompt / Query Source',
  'Size (bytes)',
  'Last Modified (UTC)',
  'Notes',
]

// Column position of the Status cell within a data row (1-based, matching
// ARTIFACT_MAP_HEADER above) — the one cell buildArtifactMapSheet fills with
// a status-derived color after the row is written.
const STATUS_COLUMN = 6

const RUN_SUMMARY_HEADER = ['Section', 'Metric', 'Value']

// Status colors are picked independently of stageId, except 'unclassified'
// (see resolveFill below) which always wins regardless of the row's lifecycle
// status — an unclassified file is actionable ("needs a new rule in this
// target's config") no matter what its filename pattern otherwise implies.
const STATUS_FILL_ARGB = {
  rejected: 'FFFFC7CE', // red/pink
  halted: 'FFFF0000', // stronger red
  final: 'FFC6EFCE', // light green
  // superseded / n/a: left unfilled (no entry below) — a neutral, non-actionable state.
}
const UNCLASSIFIED_FILL_ARGB = 'FFFFEB9C' // amber/yellow — actionable, distinct from the above

function solidFill(argb) {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } }
}

// Pure: which fill (if any) a mapRow's Status cell gets. stageId trumps
// status — see module header comment.
function resolveStatusFill(row) {
  if (row.stageId === 'unclassified') return solidFill(UNCLASSIFIED_FILL_ARGB)
  const argb = STATUS_FILL_ARGB[row.status]
  return argb ? solidFill(argb) : null
}

function hyperlinkCell(text) {
  return { text, hyperlink: text }
}

function buildStageLegendSheet(workbook, legendRows) {
  const sheet = workbook.addWorksheet(SHEET_STAGE_LEGEND)
  sheet.addRow(STAGE_LEGEND_HEADER)
  for (const row of legendRows) {
    // Plain literals only — artifactCount / rejectedOrHaltedCount are already
    // computed by legend.mjs from the classified rows; never re-derive them
    // here as a live SUM()/COUNTIF() formula.
    sheet.addRow([
      row.stageId,
      row.name,
      row.description,
      row.agents,
      row.artifactCount,
      row.rejectedOrHaltedCount,
    ])
  }
  return sheet
}

function buildArtifactMapSheet(workbook, mapRows) {
  const sheet = workbook.addWorksheet(SHEET_ARTIFACT_MAP)
  sheet.addRow(ARTIFACT_MAP_HEADER)
  mapRows.forEach((row, index) => {
    // parseRound is status.mjs's round/attempt parser (`foo_r2.md` or
    // `attempts/2/result.json`) — reused so status supersession and this
    // workbook column share one convention. Blank (not 0) for files with no
    // round marker; a single-shot output is not "attempt zero".
    const round = parseRound(row.relPath)?.round ?? ''
    const excelRow = sheet.addRow([
      index + 1,
      row.stageId,
      round,
      hyperlinkCell(row.relPath),
      row.typeLabel,
      row.status,
      row.agentHint || '',
      row.promptRef ? hyperlinkCell(row.promptRef) : '',
      row.size,
      row.mtimeIso,
      row.groundTruthNote ?? '',
    ])
    const fill = resolveStatusFill(row)
    if (fill) excelRow.getCell(STATUS_COLUMN).fill = fill
  })
  return sheet
}

// Pure: flatten summary.counts.byStatus into uniform 3-column rows.
function statusCountRows(byStatus) {
  return Object.entries(byStatus || {}).map(([status, count]) => ['Status Counts', status, count])
}

// Pure: one row per unclassified file (Value column left blank — the
// filename itself is the payload, and it's already a plain relPath, not
// something the Notes/Value convention needs to annotate further).
function unclassifiedFileRows(unclassifiedFiles) {
  return (unclassifiedFiles || []).map((relPath) => ['Unclassified Files', relPath, ''])
}

// Pure: render whatever `narrative` actually contains. `null` (the current
// runSummaryCompute.mjs default, before a later task populates it) gets one
// placeholder row. A populated object (e.g.
// {root_cause_by_file, cross_run_observations, retry_ceiling_flags}) is
// flattened generically — one row per array item, or per object entry, or one
// row for a scalar — so this renders sensibly regardless of exactly which
// keys a later task's narrative-generation step ends up producing.
function narrativeRows(narrative) {
  if (narrative == null) {
    return [['Narrative', '(status)', 'Narrative not yet generated for this run']]
  }
  return Object.entries(narrative).flatMap(([key, value]) => {
    if (Array.isArray(value)) {
      return value.map((item, i) => [
        'Narrative',
        `${key}[${i}]`,
        typeof item === 'object' ? JSON.stringify(item) : String(item),
      ])
    }
    if (value && typeof value === 'object') {
      return Object.entries(value).map(([subKey, subValue]) => [
        `Narrative: ${key}`,
        subKey,
        typeof subValue === 'object' ? JSON.stringify(subValue) : String(subValue),
      ])
    }
    return [['Narrative', key, String(value)]]
  })
}

function buildRunSummarySheet(workbook, summary, narrative) {
  const sheet = workbook.addWorksheet(SHEET_RUN_SUMMARY)
  sheet.addRow(RUN_SUMMARY_HEADER)
  const effectiveNarrative = narrative !== undefined ? narrative : summary?.narrative ?? null
  const rows = [
    ...statusCountRows(summary?.counts?.byStatus),
    ...unclassifiedFileRows(summary?.unclassifiedFiles),
    ...narrativeRows(effectiveNarrative),
  ]
  for (const row of rows) sheet.addRow(row)
  return sheet
}

// Pure construction — build the 3-sheet workbook in a fixed order
// (Stage Legend, Artifact Map, Run Summary) from already-computed rows.
// `narrative`, when passed explicitly, overrides `summary.narrative` — the
// two are separate parameters because narrative generation is an I/O-bound
// (LLM) step a later task adds; runSummaryCompute.mjs stays pure and never
// produces one itself (its own `narrative` field is always null today).
export function buildWorkbook({ legendRows, mapRows, summary, narrative }) {
  const workbook = new ExcelJS.Workbook()
  buildStageLegendSheet(workbook, legendRows || [])
  buildArtifactMapSheet(workbook, mapRows || [])
  buildRunSummarySheet(workbook, summary || {}, narrative)
  return workbook
}

// I/O at the edge: serialize the workbook to bytes, then hand off to this
// repo's shared atomic-file writer (lib/json-io.mjs) for the crash-safe
// temp-write + fsync + rename dance. Do not reimplement that dance here.
export async function writeWorkbookAtomic(workbook, destPath) {
  const buffer = await workbook.xlsx.writeBuffer()
  await writeFileAtomic(destPath, buffer)
}
