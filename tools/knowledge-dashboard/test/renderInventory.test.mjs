import { describe, expect, it } from 'vitest'
import { inventory } from '../static/renderInventory.js'

const token = '2dad'.repeat(16)
const stateFor = item => ({
  inventory: { query: '', status: 'all', type: 'all', sort: 'title', includeSystem: false },
  inventoryCounts: {
    operator: 1, system: 0,
    statuses: { draft: 1, 'needs-review': 0, 'needs-process': 0, 'changes-requested': 0, published: 0, processed: 0, rejected: 0 },
  },
  inventoryConfidence: 'complete', visibleInventory: [item], summary: { roots: { knowledge_display_root: 'knowledge/' } },
})

describe('Inventory rendering', () => {
  it('leads a missing-title production artifact with its filename and retains its stable ID and exact path', () => {
    const item = {
      artifact_id: `proposal:${token}`, file_name: `${token}.json`, path: `staging/${token}.json`,
      title: undefined, source: 'Repository', category: 'domain', status: 'draft',
    }
    const html = inventory(stateFor(item))

    expect(html).toContain(`<span class="row-title">${token}.json</span>`)
    expect(html).toContain(`<code>${item.artifact_id}</code>`)
    expect(html).toContain(`<span class="row-path"><code>${item.path}</code>`)
    expect(html).not.toContain(`<span class="row-title">${item.artifact_id}</span>`)
  })

  it('escapes filename, stable ID, and exact path without changing their hierarchy', () => {
    const item = {
      artifact_id: 'proposal:<stable>', file_name: '2dad<script>.json', path: 'staging/<exact>.json',
      title: 'Semantic <title>', source: 'Repository', category: 'domain', status: 'draft',
    }
    const html = inventory(stateFor(item))

    expect(html).toContain('<span class="row-title">2dad&lt;script&gt;.json</span>')
    expect(html).toContain('<code>proposal:&lt;stable&gt;</code>')
    expect(html).toContain('<span class="row-path"><code>staging/&lt;exact&gt;.json</code>')
    expect(html).not.toContain('2dad<script>.json')
  })
})
