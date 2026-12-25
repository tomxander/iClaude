// The rail: the screens, and the parts of the one on show.

export function lists({ say, all, at, near, label, list, rail }) {
  if (!rail) return

  const box = at(rail)
  const rows = all('.card>.box', rail).filter(
    each => each.parentElement.dataset.k !== 'see-all',
  )

  for (const row of rows) {
    const { left, right, height } = at(row)
    const key = row.parentElement.dataset.k ?? ''

    if (!near(left - box.left, 8) || !near(box.right - right, 7)) {
      say('row edges', label(row.parentElement))
    }

    const isTallJob = /^job/.test(key) && height <= 70

    if (!near(height, /^(layer|more)/.test(key) ? 28 : 32, 0.6) && !isTallJob) {
      say('row height', height)
    }
  }

  const words = all('[data-k^="screen-"] .t,[data-k^="job-"] .t', rail)
  const starts = [...new Set(words.map(each => Math.round(at(each).left)))]

  if (starts.length > 1) say('list text edges', list(starts))

  const last = Math.max(...rows.map(row => at(row).bottom))

  if (last > box.bottom + 1) say('list too long', last - box.bottom)
}
