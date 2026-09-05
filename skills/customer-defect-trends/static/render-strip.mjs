import { escapeHtml } from './escape.mjs'
import { formatRate } from './state.mjs'

const plate = (stat, label, value, hint, rate) => `
  <article class="plate">
    <h2>${escapeHtml(label)}</h2>
    <p data-stat="${escapeHtml(stat)}"${rate == null ? '' : ` data-rate="${escapeHtml(String(rate))}"`}>${escapeHtml(value)}</p>
    <p class="hint">${escapeHtml(hint)}</p>
  </article>
`

export function renderStrip(strip) {
  const surface = strip.unlabeled.deliverySurface
  const capability = strip.unlabeled.capability
  const rca = strip.unlabeled.rcaClass
  return `
    <section data-strip>
      ${plate('population', 'Population', String(strip.population), 'full corpus · not a filter')}
      ${plate('stillOpen', 'Still open', String(strip.stillOpen), 'not a lead-time point')}
      ${plate('unlabeled-deliverySurface', 'Delivery surface unlabeled', formatRate(surface.unlabeledRate), `${surface.labeled} labeled`, surface.unlabeledRate)}
      ${plate('unlabeled-capability', 'Capability unlabeled', formatRate(capability.unlabeledRate), `${capability.labeled} labeled`, capability.unlabeledRate)}
      ${plate('unlabeled-rcaClass', 'RCA class unlabeled', formatRate(rca.unlabeledRate), `${rca.labeled} labeled`, rca.unlabeledRate)}
    </section>
  `
}
