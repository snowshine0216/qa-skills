export function choiceIdFormula(row, lastChoiceRow) {
  return {
    formula: `IF(F${row}="","",IFERROR(INDEX(Choices!$B$2:$B$${lastChoiceRow},MATCH(K${row}&"|"&F${row},Choices!$G$2:$G$${lastChoiceRow},0)),"#INVALID_LABEL"))`,
  }
}

export function statusFormula(row) {
  const other = `OR(TRIM(O${row})<>"",TRIM(QuestionDetail!K${row})<>"")`
  const reject = `QuestionDetail!L${row}`
  const split = `QuestionDetail!M${row}`
  return {
    formula: `IF($J${row}="vacated","vacated",IF($F${row}="","open",IF($I${row}="#INVALID_LABEL","invalid",IF($I${row}="unknown","unknown",IF($I${row}="reject_question",IF(AND(${reject}<>"",OR(${reject}<>"must_split",${split}<>"")),"rejected_question","invalid"),IF($I${row}="other",IF(${other},"accepted","invalid"),"accepted"))))))`,
  }
}

export function cueFormula(row) {
  return {
    formula: `IF(OR(G${row}="accepted",G${row}="vacated"),"ready",IF(G${row}="open","unanswered","needs_fix"))`,
  }
}

export function vacatedFormula(row, applicabilityRow) {
  if (!applicabilityRow || applicabilityRow === row) return ''
  return {
    formula: `IF(AND($C${row}<>"applicability",$F${applicabilityRow}="not_applicable",$G${applicabilityRow}="accepted"),"vacated","")`,
  }
}

export function liveFingerprintFormula(row) {
  return { formula: `K${row}&"|"&C${row}&"|"&D${row}` }
}

export function tamperFormula(row) {
  return { formula: `IF(M${row}=N${row},"ok","TAMPERED")` }
}

export function recommendedLabel(item) {
  const match = (item.choices || []).find((choice) => choice.choice_id === item.recommended_choice_id)
  if (!match) return item.recommended_choice_id
  return `${match.label} [${match.choice_id}]`
}

export function allowedLabels(item) {
  return (item.choices || []).map((choice) => choice.label).join(' | ')
}

export function coordsDisplay(item) {
  return (item.coverage_coordinates || []).map((entry) => {
    if (entry.kind === 'platform') return `platform ${entry.token}/${entry.mode}`
    if (entry.kind === 'dimension') return `dimension ${entry.id}=${entry.value}`
    return `interaction ${entry.name}`
  }).join('; ')
}

export function evidenceFirstRow(packet, questionId) {
  let row = 2
  for (const item of packet.items || []) {
    if (item.question_id === questionId) return row
    row += (item.evidence_refs || []).length
  }
  return 2
}
