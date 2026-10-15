import { chromium } from 'playwright'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { digestBytes } from '../../../../../../../lib/q4-workflow/evidence/codec.mjs'

const [root, receipt] = process.argv.slice(2)
const paths = directory => readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ?
  paths(join(directory, entry.name)) : entry.name.endsWith('.png') ? [join(directory, entry.name)] : [])
const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage(), receipts = []
  for (const path of paths(root)) {
    const bytes = readFileSync(path)
    const decoded = await page.evaluate(async source => {
      const image = new Image()
      image.src = source
      await image.decode()
      return { width: image.naturalWidth, height: image.naturalHeight, complete: image.complete }
    }, 'data:image/png;base64,' + bytes.toString('base64'))
    if (decoded.width !== bytes.readUInt32BE(16) || decoded.height !== bytes.readUInt32BE(20) || !decoded.complete) throw new Error('Real browser decode mismatch')
    receipts.push({ path, sha256: digestBytes(bytes), bytes: bytes.length, decoded })
  }
  const result = { schema: 1, actualBrowser: browser.version(), receipts, actualDecode: true, synthetic: true }
  writeFileSync(receipt, JSON.stringify(result, null, 2) + '\n')
  process.stdout.write(JSON.stringify({ imageCount: receipts.length, decoded: true, actualBrowser: result.actualBrowser }) + '\n')
} finally { await browser.close() }
