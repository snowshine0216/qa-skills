/**
 * Converts XMindMark text to a binary .xmind file (ZIP/JSON format) using
 * @markxmind/markxmind-core and writes it to the given output path.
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

    const arrayBuffer = await parseXMindMarkToXMindFile(xmindmarkText)
    await writeFile(outputPath, Buffer.from(arrayBuffer))
    return true
  } catch {
    return false
  }
}
