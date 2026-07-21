/**
 * Recursively removes every `titleUnedited` key from a parsed XMind content
 * structure, returning a new structure (never mutates the input).
 *
 * Why: @markxmind/markxmind-core marks every topic title as
 * `titleUnedited: true`. XMind interprets that flag as "this title is an
 * auto-generated placeholder the user has not edited", so the moment a node is
 * double-clicked to edit, XMind clears the placeholder and the text vanishes.
 * Stripping the flag makes XMind treat every title as real, edited content that
 * survives editing.
 *
 * @param {unknown} node - Any value within the parsed content.json tree
 * @returns {unknown}     - The same value with all `titleUnedited` keys removed
 */
export function stripTitleUnedited(node) {
  if (Array.isArray(node)) {
    return node.map(stripTitleUnedited)
  }
  if (node !== null && typeof node === 'object') {
    return Object.fromEntries(
      Object.entries(node)
        .filter(([key]) => key !== 'titleUnedited')
        .map(([key, value]) => [key, stripTitleUnedited(value)]),
    )
  }
  return node
}

/**
 * Rewrites content.json inside an XMind archive with the `titleUnedited`
 * placeholder flag stripped, leaving manifest.json and metadata.json untouched.
 * I/O boundary: loads and regenerates the ZIP.
 *
 * @param {ArrayBuffer} arrayBuffer - Raw .xmind ZIP produced by markxmind-core
 * @param {object} JSZip            - The JSZip constructor
 * @returns {Promise<ArrayBuffer>}  - Sanitized .xmind ZIP
 */
async function sanitizeXMindArchive(arrayBuffer, JSZip) {
  const zip = await JSZip.loadAsync(arrayBuffer)
  const contentText = await zip.file('content.json').async('string')
  const sanitized = stripTitleUnedited(JSON.parse(contentText))
  zip.file('content.json', JSON.stringify(sanitized))
  return zip.generateAsync({
    type: 'arraybuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  })
}

/**
 * Converts XMindMark text to a binary .xmind file (ZIP/JSON format) using
 * @markxmind/markxmind-core, strips the `titleUnedited` placeholder flag so the
 * text survives double-click editing in XMind, and writes it to outputPath.
 *
 * Warn-and-continue pattern: returns false on any error so callers can
 * proceed without the .xmind artifact rather than failing the phase.
 *
 * @param {string} xmindmarkText  - XMindMark source text
 * @param {string} outputPath     - Absolute path to write the .xmind file
 * @returns {Promise<boolean>}    - true on success, false on failure
 */
export async function exportXMindFile(xmindmarkText, outputPath) {
  try {
    const { writeFile } = await import('node:fs/promises')
    const { parseXMindMarkToXMindFile } = await import('@markxmind/markxmind-core')
    const { default: JSZip } = await import('jszip')

    const arrayBuffer = await parseXMindMarkToXMindFile(xmindmarkText)
    const sanitized = await sanitizeXMindArchive(arrayBuffer, JSZip)
    await writeFile(outputPath, Buffer.from(sanitized))
    return true
  } catch {
    return false
  }
}
