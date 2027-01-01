type Ranges = readonly (readonly [number, number])[]

// Chromium 暂停拉流后，租约仍可继续预读。保留不连续区间，不跨过尚未下载的缺口。
export function mergeBufferedRanges(native: Ranges = [], cached: Ranges = []) {
  const merged: [number, number][] = []
  for (const [start, end] of [...native, ...cached].sort((a, b) => a[0] - b[0])) {
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue
    const last = merged.at(-1)
    if (last && start <= last[1]) last[1] = Math.max(last[1], end)
    else merged.push([start, end])
  }
  return merged
}
