// Private delivery (AC42). Real adapter disabled until qualified; fake destination
// keys by period+revision and reconciles uncertain outcomes before retry.
export function createFakeDelivery({ fault = null, sent = new Set() } = {}) {
  return {
    name: 'fake',
    async send({ periodKey, revision }) {
      const key = `${periodKey}:${revision}`
      if (sent.has(key)) return { state: 'applied', replay: true, key }
      if (fault === 'uncertain') { sent.add(key); return { state: 'uncertain', key } }
      if (fault === 'fail') return { state: 'failed', key, error: 'FAKE_DELIVERY_FAILED' }
      sent.add(key)
      return { state: 'applied', key }
    },
    async reconcile({ periodKey, revision }) {
      const key = `${periodKey}:${revision}`
      return sent.has(key) ? { state: 'applied', key, reconciled: true } : { state: 'failed', key, error: 'NOT_SENT' }
    },
  }
}

export function createRealDelivery() {
  return { name: 'real', async send() { throw new Error('DELIVERY_DISABLED') },
    async reconcile() { throw new Error('DELIVERY_DISABLED') } }
}
