import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import { createDashboard } from '../static/app.mjs'

const TOOL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const PAGE = join(TOOL_ROOT, 'static', 'dashboard.html')

export const createDashboardWindow = ({ url = 'http://localhost:4317/', revision = null } = {}) => {
  const dom = new JSDOM(readFileSync(PAGE, 'utf8'), { url })
  const { window } = dom
  window.scrollTo = () => {}
  window.fetch = async (request) => { throw new Error('unexpected fetch ' + request) }
  const dashboard = createDashboard(window, { revision })
  return {
    dashboard,
    dom,
    window,
    setState: (change) => dashboard.transition(change),
  }
}
