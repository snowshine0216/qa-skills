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
  const marker = `====== ${sectionName} ======`
  const idx = text.lastIndexOf(marker)
  if (idx === -1) return null
  return text.slice(idx + marker.length)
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
      const specMatch = line.match(/^\s*-\s+(\S+\.spec\.[jt]s)\s+\(\d+ failed\)/)
      if (specMatch) return { map, currentSpec: specMatch[1] }

      const tcMatch = line.match(/^\s{2,}-\s+(TC\S+)/)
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
  const nextBlockIdx = afterStart.search(/\n\[TC\d+[_-][\w-]+\]/)
  return nextBlockIdx === -1 ? afterStart : afterStart.slice(0, nextBlockIdx)
}

/**
 * Within a TC block, finds the LAST failing run line (✗ run_N),
 * then extracts the "Failed:" message and optional Spectre URL
 * from the lines that follow it.
 */
function extractRunDetails(tcBlock) {
  if (!tcBlock) return { errorMsg: '', spectreUrl: undefined }

  const lines = tcBlock.split('\n')
  let lastFailIdx = -1

  for (let i = 0; i < lines.length; i++) {
    if (/✗\s+run_\d+/.test(lines[i])) {
      lastFailIdx = i
    }
  }

  if (lastFailIdx === -1) return { errorMsg: '', spectreUrl: undefined }

  const afterLines = lines.slice(lastFailIdx + 1)
  const errorMsg = extractErrorMsg(afterLines)
  const spectreUrl = extractSpectreUrl(afterLines)

  return { errorMsg, spectreUrl }
}

function extractErrorMsg(lines) {
  for (const line of lines) {
    const m = line.match(/^\s*-\s+Failed:\s+(.+)$/)
    if (m) return m[1].trim()
  }
  return ''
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
