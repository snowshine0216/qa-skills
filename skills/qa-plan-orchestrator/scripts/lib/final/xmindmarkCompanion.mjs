// Batch-8 extraction from runPhase.mjs (runPhase7 finalization service): the
// XMindMark companion artifact writer. Moved verbatim, no behavior change.
// refine.mjs dynamically imports it from here directly (batch 9 repointed
// this off runPhase.mjs's former re-export facade, which also eliminated
// the refine.mjs -> runPhase.mjs reverse dependency).
import { appendFile, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { convertMarkdownToXmindmark } from '../xmind/xmindmarkConverter.mjs'
import { exportXMindFile } from '../xmind/xmindExporter.mjs'

/**
 * Write the XMindMark companion artifact and its binary .xmind file alongside
 * qa_plan_final.md. Archives any prior .xmindmark / .xmind files using
 * archiveTimestamp, writes the new ones, and appends a trailer to the
 * finalization record.
 * Warn-and-continue: returns false only when .xmindmark write or finalization
 * record I/O fails. .xmind export failures are non-fatal (logged as
 * XMIND_EXPORT_FAILED) and still result in true being returned.
 *
 * @param {string} xmindmarkPath     - Absolute path to qa_plan_final.xmindmark
 * @param {string} finalPath         - Absolute path to qa_plan_final.md (source)
 * @param {string} finalizationRecordPath - Absolute path to finalization_record_*.md
 * @param {string} archiveTimestamp  - Compact timestamp string for archive name
 * @param {string} runDir            - Run output directory (for archive target)
 * @returns {Promise<boolean>}       - true on success, false on failure
 */
export async function writeXmindmarkCompanion(
  xmindmarkPath,
  finalPath,
  finalizationRecordPath,
  archiveTimestamp,
  runDir
) {
  try {
    const xmindPath = xmindmarkPath.replace(/\.xmindmark$/, '.xmind')

    if (await fileExists(xmindmarkPath)) {
      const xmindmarkArchive = `qa_plan_final_${archiveTimestamp}.xmindmark`
      await rename(xmindmarkPath, join(runDir, xmindmarkArchive))
    }
    if (await fileExists(xmindPath)) {
      const xmindArchive = `qa_plan_final_${archiveTimestamp}.xmind`
      await rename(xmindPath, join(runDir, xmindArchive))
    }

    const finalMd = await readFile(finalPath, 'utf8')
    const xmindmarkText = convertMarkdownToXmindmark(finalMd)
    await writeFile(xmindmarkPath, xmindmarkText, 'utf8')

    const xmindWritten = await exportXMindFile(xmindmarkText, xmindPath)
    if (!xmindWritten) {
      console.log('XMIND_EXPORT_FAILED: xmind export did not complete')
    }

    await appendFile(
      finalizationRecordPath,
      `\n## XMindMark companion\n\n- File: \`qa_plan_final.xmindmark\`\n` +
        (xmindWritten
          ? `- File: \`qa_plan_final.xmind\`\n- To open directly in XMind: use \`qa_plan_final.xmind\`.\n`
          : '') +
        `- To render online: paste \`qa_plan_final.xmindmark\` contents into <https://markxmind.js.org/> and export.\n`,
      'utf8'
    )
    return true
  } catch (error) {
    console.log(`XMINDMARK_CONVERT_FAILED: ${error.message}`)
    return false
  }
}
