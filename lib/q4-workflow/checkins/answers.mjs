export function effectiveAnswers(previous = {}, incoming) {
  return incoming.reduce((answers, answer) => {
    if (['no-change', 'defer'].includes(answer.state) && Object.hasOwn(answers, answer.key)) return answers
    return { ...answers, [answer.key]: answer }
  }, { ...previous })
}
