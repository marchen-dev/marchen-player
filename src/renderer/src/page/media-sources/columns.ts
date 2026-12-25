// 顺序同时决定表头与行内容的排列，名称吸收窗口宽度变化。
export const columnSpecs = {
  name: { min: 192, initial: 0, label: 'name' },
  size: { min: 94, initial: 132, label: 'size' },
  duration: { min: 88, initial: 142, label: 'durationLabel' },
  type: { min: 76, initial: 104, label: 'typeLabel' },
  year: { min: 76, initial: 130, label: 'yearLabel' },
  modified: { min: 160, initial: 196, label: 'modified' },
  progress: { min: 136, initial: 176, label: 'progressLabel' },
} as const

export type Column = keyof typeof columnSpecs
export const allColumns = Object.keys(columnSpecs) as Column[]

export function visibleColumns(available: Column[], width: number) {
  const result = [...available]
  for (const id of ['type', 'year', 'modified', 'duration', 'progress', 'size'] as const) {
    const extra = id === 'size' || id === 'progress' ? 0 : 120
    if (result.reduce((sum, key) => sum + columnSpecs[key].min, extra) <= width) break
    const index = result.indexOf(id)
    if (index >= 0) result.splice(index, 1)
  }
  return result
}

/** 先从紧邻的右列借宽度，触及最小值再向右传递。 */
export function resizeColumns(columns: Column[], base: number[], index: number, delta: number) {
  const widths = [...base]
  let remaining = Math.max(columnSpecs[columns[index]].min - widths[index], Math.round(delta))
  for (let j = index + 1; j < widths.length && remaining; j++) {
    const take = Math.min(remaining, widths[j] - columnSpecs[columns[j]].min)
    widths[j] -= take
    widths[index] += take
    remaining -= take
  }
  return widths
}

export function fitColumns(columns: Column[], width: number, saved?: number[]) {
  const widths = columns.map((key, i) => {
    const { min, initial } = columnSpecs[key]
    const value = saved?.[i]
    return typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value >= min &&
      value < 100000
      ? value
      : initial
  })
  widths[0] = width - widths.slice(1).reduce((a, b) => a + b, 0)
  if (widths[0] >= columnSpecs.name.min || columns.length === 1) return widths
  return resizeColumns(columns, widths, 0, 0)
}

export function columnTracks(widths: number[]) {
  return ['minmax(0, 1fr)', ...widths.slice(1).map((n) => `${n}px`)].join(' ')
}
