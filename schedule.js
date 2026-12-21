export const durations = [60, 60, 50, 40, 60, 70]
export const hours = [
  [], [], [[480, 705], [810, 960]], [[420, 1200]], [], [[600, 1020]], [[480, 1020]]
]
export const clock = minutes =>
  [Math.floor(minutes / 60), minutes % 60].map(x => String(x).padStart(2, '0')).join(':')

const local = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Zurich', dateStyle: 'short', timeStyle: 'medium'
})
export const earliest = (now = Date.now()) => local.format(now + 86400000)

export function available(day, duration, blocks, now, windows = hours[new Date(day).getUTCDay()] ?? []) {
  const times = []
  const threshold = earliest(now)
  for (const [start, end] of windows) {
    for (let at = start; at + duration <= end; at += 15) {
      if (`${day} ${clock(at)}:00` < threshold) continue
      const conflict = blocks.some(block => {
        const gap = block.appointment ? 30 : 0
        return day >= block.first && day <= block.last &&
          at < block.end + gap && at + duration + gap > block.start
      })
      if (!conflict) times.push(at)
    }
  }
  return times
}
