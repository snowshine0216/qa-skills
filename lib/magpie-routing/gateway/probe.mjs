// Readiness checks for the pilot gateway, shared by cc-magpie's on-demand
// start and `cc-magpie gateway start`.

import { PILOT_ADDR } from '../pilot-env.mjs'

const MODELS_URL = `http://${PILOT_ADDR}/v1/models`
const START_ATTEMPTS = 40

export function connectionRefused(error) {
  return error?.code === 'ECONNREFUSED' || error?.cause?.code === 'ECONNREFUSED'
}

export async function checkGateway(fetchImpl) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 500)
  try {
    const response = await fetchImpl(MODELS_URL, {
      method: 'GET',
      headers: { 'x-api-key': 'magpie' },
      body: undefined,
      signal: controller.signal,
    })
    if (!response.ok) throw new Error('gateway response')
  } finally {
    clearTimeout(timeout)
  }
}

export async function gatewayAnswers(fetchImpl) {
  try {
    await checkGateway(fetchImpl)
    return true
  } catch (error) {
    if (connectionRefused(error)) return false
    throw new Error('Magpie pilot gateway check failed')
  }
}

export async function waitForGateway(fetchImpl, sleepImpl) {
  for (let attempt = 0; attempt < START_ATTEMPTS; attempt += 1) {
    if (await gatewayAnswers(fetchImpl)) return
    if (attempt < START_ATTEMPTS - 1) await sleepImpl(200)
  }
  throw new Error('Magpie pilot gateway did not become ready')
}

export async function waitForGatewayDown(fetchImpl, sleepImpl) {
  for (let attempt = 0; attempt < START_ATTEMPTS; attempt += 1) {
    if (!(await gatewayAnswers(fetchImpl))) return true
    if (attempt < START_ATTEMPTS - 1) await sleepImpl(200)
  }
  return false
}
