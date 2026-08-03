import { parentPort, workerData } from 'node:worker_threads'
import JSZip from 'jszip'
import { parseXMindToXMindMarkFile } from '@markxmind/markxmind-core'

const decodeXml = value => value
  .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
  .replaceAll('&quot;', '"').replaceAll('&apos;', "'")

const legacyXmlToXMindMark = xml => {
  const tokens = [...xml.matchAll(/<\/?topic\b[^>]*>|<title>([\s\S]*?)<\/title>/gi)]
  let depth = -1
  const lines = []
  for (const token of tokens) {
    if (/^<topic\b/i.test(token[0])) depth += 1
    if (/^<\/topic/i.test(token[0])) depth -= 1
    if (token[1] !== undefined) {
      const title = decodeXml(token[1].replace(/<[^>]+>/g, '').trim())
      if (title) lines.push(depth === 0 ? title : `${'    '.repeat(Math.max(0, depth - 1))}- ${title}`)
    }
  }
  if (lines.length === 0) throw new Error('legacy content.xml contains no topic titles')
  return `${lines.join('\n')}\n`
}

async function convert() {
  const bytes = Buffer.from(workerData.arrayBuffer)
  if (workerData.representation !== 'legacy-xml') {
    const zip = await JSZip.loadAsync(bytes)
    const entry = Object.values(zip.files).find(value => /(^|\/)content\.json$/i.test(value.name))
    if (!entry) throw new Error('Zen content.json is missing')
    JSON.parse(await entry.async('string'))
    return { text: await parseXMindToXMindMarkFile(workerData.arrayBuffer), parser: 'markxmind' }
  }
  const zip = await JSZip.loadAsync(bytes)
  const entry = Object.values(zip.files).find(value => /(^|\/)content\.xml$/i.test(value.name))
  if (!entry) throw new Error('legacy content.xml is missing')
  return { text: legacyXmlToXMindMark(await entry.async('string')), parser: 'legacy-xml' }
}

try {
  const result = await convert()
  parentPort.postMessage({ ok: true, ...result })
} catch (error) {
  parentPort.postMessage({ ok: false, message: error?.message ?? String(error) })
}
