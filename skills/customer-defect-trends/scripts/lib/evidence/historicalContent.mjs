import { extractStorageAssertions, parseStorageBlocks } from './storageAssertions.mjs'
import { createSourceIdentity, sha256Hex } from './identity.mjs'
import { buildHistoricalSource } from './historicalSource.mjs'

function headerKey(value) {
  const normalized = String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
  if (normalized === 'id') return 'id'
  if (normalized === 'assertion') return 'assertion'
  if (normalized === 'expected result' || normalized === 'expectedresult') return 'expected'
  return normalized
}

function cellsOf(line) {
  const trimmed = String(line ?? '').trim()
  if (!trimmed.includes('|')) return []
  return trimmed.replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())
}

function lineOffset(lines, index) {
  return Buffer.byteLength(lines.slice(0, index).join('\n') + (index > 0 ? '\n' : ''), 'utf8')
}

function markdownTables(lines, planIdentity) {
  const assertions = []
  for (let index = 0; index < lines.length - 2; index += 1) {
    const header = cellsOf(lines[index])
    if (header.length < 2 || !/^\s*\|?\s*:?-{3,}/.test(lines[index + 1])) continue
    const keys = header.map((cell) => headerKey(cell))
    if (!keys.includes('assertion') || !keys.includes('expected')) continue
    for (let row = index + 2; row < lines.length; row += 1) {
      if (!lines[row].includes('|')) break
      const cells = cellsOf(lines[row])
      const values = Object.fromEntries(keys.map((key, cell) => [key, cells[cell] ?? '']))
      if (!values.assertion || !values.expected) continue
      const start = lineOffset(lines, row)
      assertions.push({
        assertionId: values.id || `loc:table-row:${start}`,
        title: values.assertion, expectedResult: values.expected, planIdentity,
        locator: { kind: 'table-row', start, end: start + Buffer.byteLength(lines[row], 'utf8') },
        evidenceIds: [],
      })
    }
  }
  return assertions
}

function markdownHeadings(lines, planIdentity) {
  const assertions = []
  for (let index = 0; index < lines.length; index += 1) {
    const heading = /^(#{1,6})\s+([A-Z][A-Z0-9_-]*):\s+(.+)$/.exec(lines[index])
    if (!heading) continue
    for (let next = index + 1; next < lines.length; next += 1) {
      if (/^#{1,6}\s+/.test(lines[next])) break
      const expected = /^Expected result:\s*(.+)$/i.exec(lines[next])
      if (!expected) continue
      assertions.push({
        assertionId: heading[2], title: heading[3], expectedResult: expected[1].trim(), planIdentity,
        locator: {
          kind: 'heading-section',
          start: lineOffset(lines, index),
          end: lineOffset(lines, next) + Buffer.byteLength(lines[next], 'utf8'),
        },
        evidenceIds: [],
      })
      break
    }
  }
  return assertions
}

export function extractHistoricalAssertions({
  format, text, digest, planIdentity, maxBytes, maxBlocks,
} = {}) {
  const source = String(text ?? '')
  const capturedDigest = digest ?? sha256Hex(source)
  if (format === 'confluence-storage') {
    const parsed = parseStorageBlocks({ storage: source, maxBytes, maxBlocks })
    return { ...extractStorageAssertions({ ...parsed, planIdentity }), capturedDigest }
  }
  if (format === 'markdown' || format === 'xmind-markdown') {
    const lines = source.split(/\r?\n/)
    return {
      extractionStatus: 'extracted',
      assertions: [...markdownTables(lines, planIdentity), ...markdownHeadings(lines, planIdentity)],
      limitations: [],
      capturedDigest,
    }
  }
  return {
    extractionStatus: 'unsupported-format',
    assertions: [],
    limitations: [{ kind: 'unsupported-format', format: format ?? null }],
    capturedDigest,
  }
}

export function selectHistoricalVersion(versions, cutoffAt) {
  const cutoff = Date.parse(cutoffAt)
  const dated = (versions ?? [])
    .map((row) => ({ ...row, time: Date.parse(row.createdAt) }))
    .filter((row) => Number.isFinite(row.time) && Number.isFinite(cutoff) && row.time <= cutoff)
  if (dated.length === 0) return null
  return dated.reduce((best, row) => (row.time > best.time ? row : best))
}

export async function captureHistoricalPageBody({ page, deps, cutoffAt }) {
  const listed = deps.listPageVersions
    ? await deps.listPageVersions({ pageId: page.id })
    : {
      versions: page.version == null
        ? []
        : [{ number: page.version, createdAt: page.updatedAt ?? page.createdAt }],
    }
  const selected = selectHistoricalVersion(listed.versions ?? [], cutoffAt)
  if (selected == null) {
    return {
      status: 'historical-version-unavailable', reason: 'postdates-cutoff',
      body: null, availableAt: null, pageCreatedAt: page.createdAt ?? null,
      resolvedVersion: null, requestedVersion: null,
    }
  }
  const captured = await deps.getPageVersionContent({ pageId: page.id, version: selected.number })
  return {
    status: captured.status, reason: captured.reason ?? null, body: captured.body,
    availableAt: captured.versionAvailableAt ?? null,
    pageCreatedAt: captured.pageCreatedAt ?? page.createdAt ?? null,
    resolvedVersion: captured.resolvedVersion ?? selected.number,
    requestedVersion: selected.number,
  }
}

export function historicalPageRecord({ page, result, complaint, now, body }) {
  const extracted = body.body?.text
    ? extractHistoricalAssertions({
      format: body.body.format ?? 'confluence-storage',
      text: body.body.text,
      digest: body.body.digest,
      planIdentity: { kind: 'confluence', id: page.id, version: body.resolvedVersion ?? page.version },
    })
    : { extractionStatus: 'not-attempted', assertions: [], capturedDigest: null }
  const digest = body.body?.digest ?? extracted.capturedDigest ?? null
  const identity = createSourceIdentity({
    kind: 'confluence', origin: 'confluence', id: page.id,
    version: body.resolvedVersion ?? page.version ?? null,
    digest, retrievedAt: now, availableAt: body.availableAt,
  })
  const content = body.body == null ? null : {
    format: body.body.format, text: body.body.text, digest,
    byteLength: body.body.byteLength ?? Buffer.byteLength(body.body.text, 'utf8'),
    extractionStatus: extracted.extractionStatus, assertions: extracted.assertions,
  }
  return {
    source: { identity, completeness: result.completeness, sourceKind: complaint.sourceKind ?? null, content },
    historical: buildHistoricalSource({
      identity, sourceKind: complaint.sourceKind ?? null, sourceKey: complaint.sourceId ?? null,
      receiptIds: [],
      acquisitionStatus: body.status === 'captured' ? 'captured' : body.status,
      reason: body.status === 'captured' ? null : (body.reason ?? null),
      nextAction: null, content,
      provenance: {
        pageCreatedAt: body.pageCreatedAt ?? page.createdAt ?? null,
        versionAvailableAt: body.availableAt, versionEvidenceIds: [],
      },
      scope: {
        inspectedLocators: [page.id], skippedLocators: [], listingRows: result.listingRows ?? 0,
        contentReads: result.contentReads ?? 1, pageCount: result.scope?.pageCount ?? 1,
        requestCount: result.scope?.requestCount ?? 1, continuation: result.scope?.continuation ?? null,
        complete: result.scope?.complete === true && body.status === 'captured',
      },
    }),
  }
}
