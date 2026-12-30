import type { ImportedTextKind, TextDetection } from './types'
import { bomEncoding, detectLegacy, utf16Pattern, xmlEncoding } from './detect'

type DecodedText = TextDetection & { text: string }

function decode(
  bytes: Uint8Array,
  encoding: string,
  method: TextDetection['method'],
  confidence: number | null = null,
): DecodedText {
  const decoder = new TextDecoder(encoding, { fatal: method !== 'fallback' })
  return { text: decoder.decode(bytes), encoding: decoder.encoding, method, confidence }
}

export async function decodeImportedText(
  bytes: Uint8Array,
  kind: ImportedTextKind,
): Promise<DecodedText> {
  // 编码声明和采样结果都可能不准确，仅在完整文件严格解码成功时采用。
  function attempt(encoding: string, method: TextDetection['method'], confidence?: number) {
    try {
      return decode(bytes, encoding, method, confidence)
    } catch (error) {
      if (error instanceof TypeError || error instanceof RangeError) return undefined
      throw error
    }
  }

  const bom = bomEncoding(bytes)
  if (bom) return attempt(bom, 'bom') ?? decode(bytes, bom, 'fallback')

  const declared = kind === 'xml' && xmlEncoding(bytes)
  const xml = declared && attempt(declared, 'xml')
  if (xml) return xml

  const pattern = utf16Pattern(bytes)
  const unicode = (pattern && attempt(pattern, 'utf16_pattern')) ?? attempt('utf-8', 'utf8')
  if (unicode) return unicode

  const guess = await detectLegacy(bytes)
  const legacy = guess?.encoding && attempt(guess.encoding, 'detector', guess.confidence)
  return legacy || decode(bytes, 'utf-8', 'fallback')
}
