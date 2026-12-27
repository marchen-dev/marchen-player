// These packet-level experiments compare a libav build against the original
// host decoder. The legacy adapter is never included in an application build.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
export function referenceEntry() {
  const dir = resolve('test-results/player-engine/reference')
  const entry = 'scripts/player-engine/tests/adapter-entry.ts'
  const input = execFileSync('git', [
    'archive',
    '84f28736491570b49a4712021be9d547273e8773',
    entry,
    'src/renderer/src/services/media/hevc-decoder.ts',
    'src/renderer/src/services/media/hevc-runtime.ts',
    'src/renderer/src/services/media/render',
  ])
  mkdirSync(dir, { recursive: true })
  execFileSync('tar', ['-xf', '-', '-C', dir], { input })
  return resolve(dir, entry)
}
