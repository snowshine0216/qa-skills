import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { isInventoryPathLayoutValid, validateDisjointLayout } from './layoutGeometry.mjs'

export const REVIEW_CENTER_VIEWPORTS = Object.freeze([
  { id: 'desktop', width: 1440, height: 1000 },
  { id: 'tablet', width: 1024, height: 1000 },
  { id: 'mobile', width: 390, height: 844 },
])
export const REVIEW_CENTER_THEMES = Object.freeze(['dark', 'light'])

const rowCells = Object.freeze(['title', 'status', 'context', 'evidence', 'time', 'actions'])
const cellSelector = Object.freeze({
  title: '.review-row-title', status: '.review-row-status', context: '.review-row-context',
  evidence: '.review-row-evidence', time: 'time', actions: '.review-row-actions',
})
const pairs = values => values.flatMap((value, index) => values.slice(index + 1).map(other => [value, other]))

const rowLayout = row => row.evaluate((article, selectors) => {
  const json = element => element.getBoundingClientRect().toJSON()
  return {
    card: json(article),
    items: Object.fromEntries(Object.entries(selectors).map(([name, selector]) => [name, json(article.querySelector(selector))])),
    cells: [...article.children].map(cell => ({ clientWidth: cell.clientWidth, scrollWidth: cell.scrollWidth })),
  }
}, cellSelector)

export const inspectReviewCenterRows = async (rows, tolerance = 1) => {
  const layouts = await Promise.all(Array.from({ length: await rows.count() }, (_, index) => rowLayout(rows.nth(index))))
  const results = layouts.map(layout => validateDisjointLayout({
    container: layout.card,
    items: layout.items,
    disjointPairs: pairs(rowCells),
    tolerance,
  }))
  return Object.freeze({
    valid: layouts.every(layout => layout.cells.every(cell => cell.scrollWidth <= cell.clientWidth + tolerance))
      && results.every(result => result.valid),
    results: Object.freeze(results),
  })
}

export const inspectInventoryRows = async (rows, tolerance = 1) => {
  const selectors = Object.freeze({ main: '.row-main', status: '.badge', path: '.row-path' })
  const layouts = await Promise.all(Array.from({ length: await rows.count() }, (_, index) => rows.nth(index).evaluate((row, names) => {
    const json = element => element.getBoundingClientRect().toJSON()
    return {
      card: json(row),
      items: Object.fromEntries(Object.entries(names).map(([name, selector]) => [name, json(row.querySelector(selector))])),
      identity: ['.row-title', '.row-main code'].map(selector => {
        const element = row.querySelector(selector)
        return { clientWidth: element.clientWidth, scrollWidth: element.scrollWidth }
      }),
      path: (() => {
        const element = row.querySelector('.row-path code')
        const range = document.createRange()
        range.selectNodeContents(element)
        const style = getComputedStyle(element)
        return {
          clientWidth: element.clientWidth, scrollWidth: element.scrollWidth,
          overflowX: style.overflowX, textOverflow: style.textOverflow,
          whiteSpace: style.whiteSpace, overflowWrap: style.overflowWrap,
          lineCount: range.getClientRects().length,
        }
      })(),
      cells: [...row.children].map(cell => ({
        clientWidth: cell.clientWidth,
        scrollWidth: cell.scrollWidth,
        overflowX: getComputedStyle(cell).overflowX,
      })),
    }
  }, selectors)))
  const results = layouts.map(layout => validateDisjointLayout({
    container: layout.card,
    items: layout.items,
    disjointPairs: pairs(Object.keys(selectors)),
    tolerance,
  }))
  const pathLayoutValid = layouts.every(layout => isInventoryPathLayoutValid(layout.path, tolerance))
  return Object.freeze({
    valid: pathLayoutValid && layouts.every(layout => layout.identity.every(item => item.scrollWidth <= item.clientWidth + tolerance)
      && layout.cells.every(cell => cell.scrollWidth <= cell.clientWidth + tolerance || cell.overflowX !== 'visible'))
      && results.every(result => result.valid),
    path_layout_valid: pathLayoutValid,
    results: Object.freeze(results),
  })
}

const dialogLayout = dialog => dialog.evaluate(element => {
  const heading = element.querySelector('h2')
  const close = element.querySelector('.dialog-header button')
  const range = document.createRange()
  range.selectNodeContents(heading)
  return {
    dialog: element.getBoundingClientRect().toJSON(),
    heading: range.getBoundingClientRect().toJSON(),
    heading_client_width: heading.clientWidth,
    heading_scroll_width: heading.scrollWidth,
    heading_line_count: range.getClientRects().length,
    close: close.getBoundingClientRect().toJSON(),
  }
})

export const inspectReviewActionDialog = async (dialog, tolerance = 1) => {
  const layout = await dialogLayout(dialog)
  const geometry = validateDisjointLayout({
    container: layout.dialog,
    items: { heading: layout.heading, close: layout.close },
    disjointPairs: [['heading', 'close']],
    tolerance,
  })
  const collision = geometry.violations.find(violation => violation.type === 'collision')
  const valid = geometry.valid
    && layout.heading_scroll_width <= layout.heading_client_width + tolerance
    && layout.heading_line_count > 1
    && layout.close.width >= 44 && layout.close.height >= 44
  return Object.freeze({
    valid,
    heading_close_overlap_px: collision ? collision.overlap.width : 0,
    layout: Object.freeze(layout),
    geometry,
  })
}

export const collectReviewCenterGeometry = async ({ browser, baseUrl, resetReviewFixture, productionArtifactId, viewport, theme }) => {
  await resetReviewFixture()
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.addInitScript(selected => localStorage.setItem('qa-knowledge-dashboard-theme', selected), theme)
  await page.goto(baseUrl)
  await page.getByRole('button', { name: 'Review Center', exact: true }).click()
  const rows = page.locator('.review-center-row')
  const rowGeometry = await inspectReviewCenterRows(rows)
  const productionRow = rows.filter({ hasText: productionArtifactId })
  await productionRow.getByRole('button', { name: 'Feedback', exact: true }).click()
  const dialogGeometry = await inspectReviewActionDialog(page.getByRole('dialog'))
  await context.close()
  return Object.freeze({
    viewport: viewport.id,
    theme,
    row_containment_valid: rowGeometry.valid,
    dialog_layout_valid: dialogGeometry.valid,
    heading_close_overlap_px: dialogGeometry.heading_close_overlap_px,
  })
}

const captureNames = Object.freeze({
  inventory: 'inventory',
  queue: 'review-queue',
  dialog: 'review-feedback-dialog',
})

export const writeReviewCenterCorrectionEvidence = async ({ page, outputRoot, state, viewport, theme }) => {
  const prefix = captureNames[state]
  if (!prefix || !REVIEW_CENTER_THEMES.includes(theme) || !REVIEW_CENTER_VIEWPORTS.some(item => item.id === viewport)) {
    throw new Error('Review Center correction evidence identity is invalid')
  }
  await mkdir(outputRoot, { recursive: true })
  const path = join(outputRoot, `${prefix}-${viewport}-${theme}.png`)
  await page.screenshot({ path, fullPage: true, animations: 'disabled', caret: 'hide', scale: 'css' })
  return path
}
