export function bomEncoding(bytes: Uint8Array) {
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return 'utf-16le'
  if (bytes[0] === 0xFE && bytes[1] === 0xFF) return 'utf-16be'
  if (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) return 'utf-8'
  return undefined
}

export function xmlEncoding(bytes: Uint8Array) {
  const prefix = new TextDecoder().decode(bytes.subarray(0, 512))
  return /^<\?xml\s[^?]*?\bencoding\s*=\s*["']([\w.-]+)["']/i.exec(prefix)?.[1]
}

// 时间轴和标记中有大量 ASCII。只在空字节明显集中于一侧时推断无 BOM 的 UTF-16。
export function utf16Pattern(bytes: Uint8Array) {
  if (bytes.length % 2 !== 0) return
  const pairs = Math.min(bytes.length / 2, 512)
  let even = 0
  let odd = 0
  for (let i = 0; i < pairs * 2; i += 2) {
    if (bytes[i] === 0) even++
    if (bytes[i + 1] === 0) odd++
  }
  const threshold = Math.max(4, pairs / 4)
  if (odd >= threshold && odd > even * 8) return 'utf-16le'
  if (even >= threshold && even > odd * 8) return 'utf-16be'
  return undefined
}

const candidates = ['GB18030', 'Big5', 'SHIFT_JIS', 'EUC-JP', 'EUC-KR', 'windows-1252']

export async function detectLegacy(bytes: Uint8Array) {
  const { detectAll } = await import('jschardet')
  // 跳过纯 ASCII 的文件头，避免长样式表耗尽样本预算。
  const start = bytes.findIndex((byte) => byte >= 128)
  const sample = bytes.subarray(start, start + 32 * 1024)
  const [first, second] = detectAll(sample, { detectEncodings: candidates })
  if (!first?.encoding || first.confidence <= 0) return
  // 短文本分数普遍偏低，候选得分接近时保留原有 UTF-8 容错行为。
  if (first.confidence < 0.2 && first.confidence < 1.5 * (second?.confidence ?? 0)) return
  return first
}
