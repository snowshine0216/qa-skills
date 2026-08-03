const REQUIRED_DISPOSITIONS = new Set(['staged', 'approved', 'rejected', 'not-eligible', 'needs-review'])

export function buildReleaseInventory({ manifest, pageContexts }) {
  const pages = pageContexts.map(({ page, classification, ingestRecords, knowledge_disposition, proposal, extracted }) => ({
    page_id: String(page.page_id),
    version: page.version,
    title: page.title,
    source_status: page.status,
    classification: classification.class,
    classification_evidence: classification.evidence,
    attachment_status: {
      total: ingestRecords.length,
      xmind: ingestRecords.filter(record => record.kind === 'xmind').length,
      converted: ingestRecords.filter(record => record.status === 'converted').length,
      unresolved: ingestRecords.filter(record => record.release_gate_impact === true).length,
    },
    knowledge_disposition,
    proposal_id: proposal?.proposal_id ?? null,
    facets: extracted.facets,
  })).sort((left, right) => left.page_id.localeCompare(right.page_id))
  return {
    schema_version: 1,
    source_id: manifest.source_id,
    release: manifest.release,
    source_snapshot: manifest.snapshot_id,
    source_counts: manifest.counts,
    pages,
  }
}

export function verifyReleaseInventory(inventory) {
  const frozen = inventory.source_counts?.frozen_discovered ?? inventory.pages.length
  const accounted = inventory.source_counts?.terminally_accounted ?? 0
  const indexed = inventory.pages.length
  const dispositioned = inventory.pages.filter(page => REQUIRED_DISPOSITIONS.has(page.knowledge_disposition)).length
  const unclassified = inventory.pages.filter(page => !page.classification).map(page => page.page_id)
  const unresolved = inventory.pages.filter(page => page.attachment_status?.unresolved > 0).map(page => page.page_id)
  const documentPageIds = inventory.pages
    .filter(page => page.facets?.product_objects?.includes('document'))
    .map(page => page.page_id)
  const parityValid = frozen === accounted && accounted === indexed && indexed === dispositioned
    && unclassified.length === 0
  const valid = parityValid && unresolved.length === 0
  return {
    valid,
    parity_valid: parityValid,
    counts: { frozen, accounted, indexed, dispositioned },
    unclassified_page_ids: unclassified,
    unresolved_attachment_page_ids: unresolved,
    document_page_ids: documentPageIds,
  }
}
