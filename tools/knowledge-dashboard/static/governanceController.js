import { clearOperationError, setOperationError } from './operationState.js'

export const createGovernanceController = ({ api, getState, setState, draw, document }) => {
  const commit = next => { setState(next); draw() }
  const succeed = next => commit(clearOperationError(next))
  const attempt = async operation => {
    try { await operation() } catch (error) { commit(setOperationError(getState(), error)) }
  }
  const draftFromDocument = () => ({
    action: document.querySelector('#glossary-action').value,
    abbreviation: document.querySelector('#glossary-abbreviation').value,
    expansion: document.querySelector('#glossary-expansion').value,
    reason: document.querySelector('#glossary-reason').value,
    reviewer: 'local-operator', expected_digest: getState().glossary.digest,
  })

  return Object.freeze({
    chooseGlossaryAction: (action, abbreviation) => {
      const state = getState()
      const entry = state.glossary.entries.find(item => item.abbreviation === abbreviation)
      succeed({ ...state, glossaryDraft: { action, abbreviation, expansion: entry?.expansion ?? '', reason: '', expected_digest: state.glossary.digest }, glossaryPreview: null })
    },
    decideBundle: decision => attempt(async () => {
      const state = getState()
      const input = { decision, reviewer: 'local-operator', reason: state.reviewReason, expected_digest: state.selectedBundle.bundle_digest }
      const saved = await api.decideBundle(state.selectedBundle.bundle_id, input)
      const journey = (await api.journey()).events
      const label = { approve: 'Approval', reject: 'Bundle rejected', feedback: 'Bundle feedback' }[decision]
      succeed({ ...getState(), selectedBundle: saved.bundle, bundles: state.bundles.map(bundle => bundle.bundle_id === saved.bundle.bundle_id ? saved.bundle : bundle), journey, message: `${label} recorded; bundle is not applied.` })
    }),
    previewGlossary: () => attempt(async () => {
      const glossaryDraft = draftFromDocument()
      const glossaryPreview = await api.previewGlossary(glossaryDraft)
      succeed({ ...getState(), glossaryDraft, glossaryPreview, message: 'Glossary change previewed; canonical knowledge is unchanged.' })
    }),
    saveGlossary: () => attempt(async () => {
      const state = getState()
      const glossary = await api.mutateGlossary(state.glossaryDraft)
      const [journey, bundles] = await Promise.all([api.journey(), api.reviewBundles()])
      succeed({
        ...getState(), glossary, glossaryDraft: { action: 'insert', abbreviation: '', expansion: '', reason: '', expected_digest: glossary.digest },
        glossaryPreview: null, journey: journey.events, bundles: bundles.bundles,
        selectedBundle: bundles.bundles.find(bundle => bundle.bundle_id === state.selectedBundle?.bundle_id) ?? state.selectedBundle,
        message: 'Glossary snapshot saved as pending-apply; canonical knowledge is unchanged.',
      })
    }),
  })
}
