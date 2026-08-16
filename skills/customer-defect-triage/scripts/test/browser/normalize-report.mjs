import { createRequire } from 'node:module'
import {
  normalizePlaywrightReport, normalizePlaywrightReportText,
} from '../../lib/stage6/playwright-report.mjs'

export { normalizePlaywrightReport, normalizePlaywrightReportText }

export const installPlaywrightJsonNormalizer = () => {
  if (globalThis.__cdtPlaywrightJsonNormalizer) return
  globalThis.__cdtPlaywrightJsonNormalizer = true
  const fs = createRequire(import.meta.url)('fs')
  const originalAsync = fs.promises.writeFile.bind(fs.promises)
  const originalSync = fs.writeFileSync.bind(fs)
  const rewrite = (path, data) => (
    String(path).endsWith('results.json') && typeof data === 'string'
      ? normalizePlaywrightReportText(data)
      : data
  )
  fs.promises.writeFile = (path, data, ...rest) => originalAsync(path, rewrite(path, data), ...rest)
  fs.writeFileSync = (path, data, ...rest) => originalSync(path, rewrite(path, data), ...rest)
}
