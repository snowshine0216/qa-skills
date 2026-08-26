import {
  resolveAgentModel,
  resolveRuntimeAgentModel,
} from '../../../../../lib/run-trace/agentRegistry.mjs'
import { inspectReceiptProtocol } from './llmReceiptProtocol.mjs'

export async function resolveLlmModel(call) {
  const receiptOutputFile = call.receiptOutputFile ?? call.outputFile
  const protocol = await inspectReceiptProtocol(call.manifestPath, receiptOutputFile)
  if (protocol.required === false) {
    return {
      ...resolveAgentModel(call.agentName),
      runtime: call.runtime ?? null,
      receiptRequired: false,
      receiptStatus: null,
      receiptWarning: null,
    }
  }
  if (protocol.required === null) {
    return {
      ...resolveAgentModel(call.agentName),
      runtime: call.runtime ?? null,
      receiptRequired: null,
      receiptStatus: null,
      receiptWarning: protocol.warning,
    }
  }
  const resolved = await resolveRuntimeAgentModel({
    agentId: call.agentId,
    agentName: call.agentName,
    outputPath: receiptOutputFile,
    runtime: call.runtime ?? process.env.SUBAGENT_RUNTIME ?? null,
  })
  return {
    model: resolved.model,
    modelSource: resolved.modelSource,
    runtime: resolved.runtime ?? call.runtime ?? null,
    receiptRequired: true,
    receiptStatus: resolved.receiptStatus,
    receiptWarning: resolved.warning,
  }
}
