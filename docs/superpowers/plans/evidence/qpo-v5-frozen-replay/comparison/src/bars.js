import { pct } from './format.js'

const clamp = (value) => Math.min(1, Math.max(0, value ?? 0))

export const ruler = ({ title, better, replay, qpo, marks, replayLabel, qpoLabel }) => {
  const node = document.createElement('section')
  node.className = 'ruler'
  const replayText = replayLabel ?? pct(replay)
  const qpoText = qpoLabel ?? pct(qpo)
  node.innerHTML = `
    <div class="ruler-label">
      <span>${title} <b class="delta">${better}</b></span>
      <span>
        <span class="pair"><span class="replay">${replayText}</span> · <span class="qpo">${qpoText}</span></span>
      </span>
    </div>
    <div class="track"></div>
  `
  const track = node.querySelector('.track')
  for (const mark of marks) {
    const el = document.createElement('div')
    el.className = 'mark'
    el.style.left = `${clamp(mark.at) * 100}%`
    el.innerHTML = `<span>${mark.label}</span>`
    track.append(el)
  }
  const addNeedle = (value, kind, label) => {
    const el = document.createElement('div')
    el.className = `needle ${kind}`
    el.style.left = `${clamp(value) * 100}%`
    el.dataset.value = label
    el.style.color = kind === 'replay' ? 'var(--replay)' : 'var(--qpo)'
    track.append(el)
  }
  addNeedle(qpo, 'qpo', qpoText)
  addNeedle(replay, 'replay', replayText)
  return node
}

export const costRuler = ({ title, replay, qpo, max, format }) => {
  const scale = Math.max(max || 0, replay || 0, qpo || 0, 1)
  return ruler({
    title,
    better: `max ${format(max)}`,
    replay: (replay ?? 0) / scale,
    qpo: (qpo ?? 0) / scale,
    replayLabel: format(replay),
    qpoLabel: format(qpo),
    marks: [{ at: (max ?? 0) / scale, label: 'max' }],
  })
}
