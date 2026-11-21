// The page: ref head + CSS, h1, the hand-check / actions / Spectre-images notices (only when any), meta, counts, pattern notes, resolution, expired known
// issues (only when any), summary table, then per view its heading, tally and cards
// (SPEC-report-render "Layout"). Pure.
import { renderCard } from './card.mjs'
import { renderCounts } from './counts.mjs'
import { esc } from './escape.mjs'
import { renderExpiredKnown } from './expiredKnown.mjs'
import { renderHandNotices, renderNotices } from './handCheck.mjs'
import { renderMeta, renderResolution, renderViewHeader } from './meta.mjs'
import { renderPatternNotes } from './patterns.mjs'
import { PAGE_STYLES } from './styles.mjs'
import { renderSummaryTable } from './summaryTable.mjs'

const head = (title) =>
  `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PAGE_STYLES}</style></head>`

// Profile views first; a card from any other view still gets a section.
const sectionViews = (model) => [...new Set([...model.views, ...model.cards.map((c) => c.view)])]

const viewSection = (model, view) => {
  const ctx = { profile: model.profile, children: model.children, cards: model.cards, shots: model.shots, patternNotes: model.patternNotes, runFolder: model.runFolder }
  const cards = model.cards.filter((c) => c.view === view).map((c) => renderCard(c, ctx))
  return [renderViewHeader(model, view), ...cards].join('')
}

export const renderPage = (model) => [
  head(model.title),
  '<body><div class="wrap">',
  `<h1>${esc(model.title)}</h1>`,
  ...[renderHandNotices(model.handNotices), renderNotices('Actions', model.actionWarnings), renderNotices('Spectre images', model.spectreNotices)].filter(Boolean),
  renderMeta(model),
  renderCounts(model.counts),
  renderPatternNotes(model),
  renderResolution(model.cases),
  ...[renderExpiredKnown(model.expiredKnown)].filter(Boolean),
  `<h2>Summary by classification</h2>${renderSummaryTable(model.cards, model.notAssessedJobs)}`,
  ...sectionViews(model).map((view) => viewSection(model, view)),
  '</div></body></html>\n',
].join('\n')
