#!/usr/bin/env node
import { dashboardCli } from './lib/dashboard/cli.mjs'
await dashboardCli(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1 })
