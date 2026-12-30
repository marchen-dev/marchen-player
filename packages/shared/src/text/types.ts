export type ImportedTextKind = 'subtitle' | 'xml' | 'json'

export interface TextDetection {
  encoding: string
  method: 'bom' | 'xml' | 'utf16_pattern' | 'utf8' | 'detector' | 'fallback'
  confidence: number | null
}
