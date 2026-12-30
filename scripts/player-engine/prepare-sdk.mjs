import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cp, mkdtemp, readFile, rename, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = dirname(fileURLToPath(import.meta.resolve('@marchen-dev/player')))
const root = fileURLToPath(new URL('../../src/renderer/public/', import.meta.url))
const target = join(root, 'marchen')
const staging = await mkdtemp(join(root, '.marchen-'))
try {
  for (const dir of ['workers', 'licenses'])
    await cp(join(dist, dir), join(staging, dir), { recursive: true })
  const manifest = JSON.parse(
    await readFile(join(staging, 'licenses/libav-hevc/manifest.json'), 'utf8'),
  )
  const installed = JSON.parse(
    await readFile(
      new URL('../../node_modules/@suemor/libav-hevc/manifest.json', import.meta.url),
      'utf8',
    ),
  )
  assert.deepEqual(manifest, installed, '应用与 SDK 的 HEVC 解码资源版本不一致')
  for (const [name, expected] of Object.entries(manifest.files)) {
    assert.equal(basename(name), name)
    const bytes = await readFile(join(staging, 'workers/hevc', name))
    assert.equal(bytes.length, expected.bytes, name)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected.sha256, name)
  }
  await rm(target, { recursive: true, force: true })
  await rename(staging, target)
  // 旧脚本生成的同版本副本不再随 Web 和 Electron 重复发布。
  if (manifest.version === '0.2.0')
    await rm(join(root, 'wasm/libav/0.2.0'), { recursive: true, force: true })
} finally {
  await rm(staging, { recursive: true, force: true })
}
