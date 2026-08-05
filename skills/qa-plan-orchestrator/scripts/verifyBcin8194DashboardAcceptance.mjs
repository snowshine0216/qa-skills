#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { verifyBcin8194DashboardDetail } from './verification/bcin8194DashboardAcceptance.mjs'

const [path] = process.argv.slice(2)
if (!path) {
  console.error('Usage: node verifyBcin8194DashboardAcceptance.mjs <dashboard-api-response.json>')
  process.exit(1)
}

try {
  const payload = JSON.parse(await readFile(path, 'utf8'))
  const result = verifyBcin8194DashboardDetail(payload.detail ?? payload)
  console.log(JSON.stringify(result, null, 2))
  process.exitCode = result.ok ? 0 : 1
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
