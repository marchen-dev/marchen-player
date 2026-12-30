import type { ImportedTextKind } from '@marchen-dev/shared/text'
import { decodeImportedText } from '@marchen-dev/shared/text'
import { telemetry } from './client'

export async function readImportedText(bytes: Uint8Array, kind: ImportedTextKind) {
  const { text, encoding, method, confidence } = await decodeImportedText(bytes, kind)
  telemetry.capture('import_text_decoded', { kind, encoding, method, confidence })
  return text
}
