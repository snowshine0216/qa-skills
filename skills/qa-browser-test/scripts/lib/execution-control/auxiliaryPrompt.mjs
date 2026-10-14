export function buildAuxiliaryPrompt(auxiliary, { runDir, generation, outputPath }) {
  return `# Auxiliary ${auxiliary.subtype}: ${auxiliary.aux_id}

This is auxiliary work. Follow the frozen body below and do not write a planned scenario verdict,
planned check journal, or coverage manifest. Record checkpoints before browser interactions and
read the current generation control response. Write only qbt-auxiliary-result/v1 to ${outputPath}.

Run: ${runDir}
Generation: ${generation}
Source fingerprint: ${auxiliary.source_fingerprint}
Scope: ${JSON.stringify(auxiliary.scope)}
Body: ${JSON.stringify(auxiliary.body)}
`
}
