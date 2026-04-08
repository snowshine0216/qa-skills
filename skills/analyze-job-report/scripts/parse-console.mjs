/**
 * parseConsoleSummary — pure function, no I/O, no side effects.
 *
 * Parses Jenkins console output to extract TC failures.
 *
 * @param {string} consoleText  Full console log text
 * @returns {{ tcId: string, specFile: string, errorMsg: string, spectreUrl?: string }[]}
 */
export function parseConsoleSummary(consoleText) {
  const summarySection = extractLastSection(consoleText, 'Failed Summary')
  if (!summarySection) return []

  const detailSection = extractLastSection(consoleText, 'Failed Detail')
  const tcToSpec = extractTcToSpecMap(summarySection)
  const tcIds = Object.keys(tcToSpec)

  return tcIds.map(tcId => buildTcResult(tcId, tcToSpec[tcId], detailSection))
}

// ---------------------------------------------------------------------------
// Section extraction
// ---------------------------------------------------------------------------

/** Returns the text of the LAST occurrence of a named section. */
function extractLastSection(text, sectionName) {
  // Match lines like "=== Failed Summary ===" or "--- Failed Detail ---" (any number of = or -)
  const pattern = new RegExp(`^[ =\\-]*${sectionName}[ =\\-]*$`, 'gm')
  let lastMatch = null
  let m
  while ((m = pattern.exec(text)) !== null) lastMatch = m
  if (!lastMatch) return null
  return text.slice(lastMatch.index + lastMatch[0].length)
}

// ---------------------------------------------------------------------------
// Summary parsing
// ---------------------------------------------------------------------------

/**
 * Returns { [tcId]: specFile } from the summary section text.
 * Spec file is captured from lines like "- Foo.spec.js (N failed)".
 * TC IDs are captured from lines like "  - TC12345_xx".
 */
function extractTcToSpecMap(summaryText) {
  const lines = summaryText.split('\n')
  const { map } = lines.reduce(
    ({ map, currentSpec }, line) => {
      const specMatch = line.match(/(\S+\.spec\.[jt]s)\s*\(\d+ failed\)/)
      if (specMatch) return { map, currentSpec: specMatch[1] }

      // Match TC IDs in several formats: TCXXX, TCXXX_01, TCXXX-01, BCIN-6512_01, BCIN-6512
      const tcMatch = line.match(/^\s*-\s+([A-Z][A-Z0-9]*[-_][\w-]+|TC\d+)/)
      if (tcMatch) return { map: { ...map, [tcMatch[1]]: currentSpec }, currentSpec }

      return { map, currentSpec }
    },
    { map: {}, currentSpec: '(unknown)' }
  )
  return map
}

// ---------------------------------------------------------------------------
// Detail parsing
// ---------------------------------------------------------------------------

/**
 * Extracts the text block for a given TC ID from the detail section.
 * A block starts at "[TC_ID]" and ends before the next "[TC_" line or end of text.
 */
function extractTcBlock(detailText, tcId) {
  if (!detailText) return null
  const startMarker = `[${tcId}]`
  const startIdx = detailText.indexOf(startMarker)
  if (startIdx === -1) return null

  const afterStart = detailText.slice(startIdx + startMarker.length)
  // Match next block header exactly: [TC<digits><_|-> ...] to avoid cutting on TC refs in error text
  // Handle both old (no indent) and new (indented) block headers, with optional trailing description
  const nextBlockIdx = afterStart.search(/\n[ \t]*\[[A-Z][A-Z0-9]*[-_][\w-]+\]/)
  return nextBlockIdx === -1 ? afterStart : afterStart.slice(0, nextBlockIdx)
}

/**
 * Within a TC block, collects all failing run lines (✗ run_N), then:
 * - extracts "Failed:" message from the LAST failing run
 * - extracts Spectre URL from the MOST RECENT failing run that has one
 *   (scanning in reverse so earlier image failures aren't lost when the
 *   final retry fails with a plain script error)
 */
function extractRunDetails(tcBlock) {
  if (!tcBlock) return { errorMsg: '', spectreUrl: undefined }

  const lines = tcBlock.split('\n')
  const failRunIndices = []

  for (let i = 0; i < lines.length; i++) {
    // Match ✗ (U+2717) or its UTF-8 corrupted form (one or more U+FFFD replacement chars)
    if (/(?:✗|\ufffd+)\s+run_\d+/.test(lines[i])) {
      failRunIndices.push(i)
    }
  }

  if (failRunIndices.length === 0) return { errorMsg: '', spectreUrl: undefined }

  const lastFailIdx = failRunIndices[failRunIndices.length - 1]
  const afterLines = lines.slice(lastFailIdx + 1)
  const errorMsg = extractErrorMsg(afterLines)

  let spectreUrl
  for (let i = failRunIndices.length - 1; i >= 0; i--) {
    const nextRunIdx = i + 1 < failRunIndices.length ? failRunIndices[i + 1] : lines.length
    const runLines = lines.slice(failRunIndices[i] + 1, nextRunIdx)
    spectreUrl = extractSpectreUrl(runLines)
    if (spectreUrl !== undefined) break
  }

  return { errorMsg, spectreUrl }
}

import { SCREENSHOT_ERROR_RE } from '../../../lib/report-columns.mjs'

function extractErrorMsg(lines) {
  let firstMsg = ''
  for (const line of lines) {
    const m = line.match(/^\s*-\s+Failed:\s*(.+)$/)
    if (m) {
      const msg = m[1].trim().replace(/^Error:\s*/, '')
      if (!firstMsg) firstMsg = msg
      // Prefer assertion errors over screenshot comparison errors:
      // when both appear in the same run, the assertion is the root cause.
      if (!SCREENSHOT_ERROR_RE.test(msg)) return msg
    }
  }
  return firstMsg
}

function extractSpectreUrl(lines) {
  const spectrePattern = /\/projects\/.+\/runs\/\d+/
  for (const line of lines) {
    const urlMatch = line.match(/https?:\/\/\S+/)
    // Return the raw URL including any #test_N fragment so fetchSpectreImages
    // can select the correct test entry from the Spectre JSON. The report
    // renderer strips the fragment for display.
    if (urlMatch && spectrePattern.test(urlMatch[0])) {
      return urlMatch[0]
    }
  }
  return undefined
}

// ---------------------------------------------------------------------------
// Result builder
// ---------------------------------------------------------------------------

function buildTcResult(tcId, specFile, detailSection) {
  const block = extractTcBlock(detailSection, tcId)
  const { errorMsg, spectreUrl } = extractRunDetails(block)
  return spectreUrl !== undefined
    ? { tcId, specFile, errorMsg, spectreUrl }
    : { tcId, specFile, errorMsg }
}
