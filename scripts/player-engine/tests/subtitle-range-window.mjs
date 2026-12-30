/** 本地 HTTP Range 对照实验，默认用 ffmpeg 生成无音频样片，可传入自己的 MKV 文件路径。 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { createServer as createVite } from 'vite'

const output = resolve('.tmp/subtitle-range-window')
await mkdir(output, { recursive: true })
const sample = process.argv[2] ?? resolve(output, 'fixture.mkv')
const latency = Number(process.env.RANGE_LATENCY_MS ?? 50)
const target = Number(process.env.SUBTITLE_TIME ?? 60)
assert(Number.isFinite(target) && target >= 0 && Number.isFinite(latency) && latency >= 0)
if (!process.argv[2]) {
  const stamp = (s) =>
    `00:${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')},000`
  const lines = Array.from({ length: 60 }, (_, i) =>
    [i + 1, `${stamp(i * 2)} --> ${stamp(i * 2 + 1)}`, `Test ${i}`].join('\n'),
  )
  const srt = resolve(output, 'fixture.srt')
  await writeFile(srt, `${lines.join('\n\n')}\n`)
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=320x180:rate=10:duration=120',
    '-i',
    srt,
    '-c:v',
    'mpeg4',
    '-q:v',
    '4',
    '-g',
    '20',
    '-c:s',
    'ass',
    sample,
  ])
}
const { size } = await stat(sample)
const etag = '"sample"'
let requests = 0
let bytes = 0
const server = createServer((req, res) => {
  res.setHeader('ETag', etag)
  if (req.method === 'HEAD') {
    res.setHeader('Content-Length', size)
    res.end()
    return
  }
  const match = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? '')
  if (!match || req.headers['if-match'] !== etag) return res.writeHead(416).end()
  const start = Number(match[1])
  const end = Number(match[2])
  if (start > end || end >= size) return res.writeHead(416).end()
  requests++
  bytes += end - start + 1
  setTimeout(() => {
    if (res.destroyed) return
    res.writeHead(206, {
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${size}`,
    })
    const stream = createReadStream(sample, { start, end })
    res.on('close', () => stream.destroy())
    stream.on('error', (err) => res.destroy(err))
    stream.pipe(res)
  }, latency)
})
const vite = await createVite({
  configFile: false,
  cacheDir: resolve(output, 'vite-cache'),
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { '@marchen-dev/shared': resolve('packages/shared/src') } },
})
try {
  const media = '/src/renderer/src/services/media/'
  const { openRangeSource } = await vite.ssrLoadModule(`${media}range-source.ts`)
  const { IndexedTextWindow } = await vite.ssrLoadModule(`${media}subtitles/text-window.ts`)
  const { MatroskaSubtitles } = await vite.ssrLoadModule(`${media}subtitles/matroska.ts`)
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  const url = `http://127.0.0.1:${server.address().port}`
  const results = []
  for (const strategy of ['window', 'whole']) {
    // 不允许实验在坏索引时无界扫描用户提供的大文件。
    requests = bytes = 0
    const abort = new AbortController()
    const started = performance.now()
    const source = await openRangeSource(url, abort.signal)
    let reserved = 0
    let reads = 0
    const reader = await MatroskaSubtitles.open(
      {
        size,
        read: (start, end, signal) => {
          reserved += end - start
          reads++
          if (reserved > 32 * 1024 * 1024 || reads > 512) abort.abort(new Error('超出实验读取预算'))
          return source.read(start, end, signal)
        },
      },
      abort.signal,
      strategy === 'window' ? 64 * 1024 : undefined,
    )
    const track = reader.tracks.find((t) => t.supported && t.kind === 'text')
    assert(track, '没有支持的文本轨')
    const catalogMs = Math.round(performance.now() - started)
    const stages = []
    function mark(stage, count) {
      stages.push({ stage, count, requests, bytes, ms: Math.round(performance.now() - started) })
    }
    if (strategy === 'window') {
      const index = await reader.cueIndex(track.number, abort.signal, { remote: true })
      assert(index, '没有可用的字幕索引，停止实验')
      mark('index', index.length)
      const window = new IndexedTextWindow(reader, track.number, index)
      let received = 0
      const previous = new Set()
      for (const [name, from, ahead] of [
        ['first', target, 5],
        ['ahead', target, 30],
        ['back', target - 10, 10],
        ['repeat', target, 5],
      ]) {
        const before = requests
        const cues = await window.load(from, ahead, abort.signal)
        if (!process.argv[2]) {
          for (const cue of cues) {
            assert(cue.text.endsWith(`Test ${cue.start / 2}`))
            assert(!previous.has(cue.start))
            previous.add(cue.start)
          }
        }
        if (name === 'repeat') {
          assert.equal(cues.length, 0)
          assert.equal(requests, before)
        }
        received += cues.length
        if (!process.argv[2] && target === 60) {
          assert.equal(received, { first: 3, ahead: 15, back: 20, repeat: 20 }[name])
        }
        mark(name, received)
      }
    } else {
      let count = 0
      for await (const cue of reader.cues(track.number, abort.signal)) if (cue.text) count++
      if (!process.argv[2]) assert.equal(count, 60)
      mark('whole', count)
    }
    results.push({ strategy, catalogMs, stages })
  }
  const report = JSON.stringify({ size, latency, target, results }, null, 2)
  await writeFile(resolve(output, 'report.json'), report)
  console.log(report)
} finally {
  server.closeAllConnections()
  server.close()
  await vite.close()
}
