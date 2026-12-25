/** 配合本地 Vite 和 subtitle-range-window.mjs 的自造样片，使用真实 libass Worker。 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const data = await readFile(process.argv[2] ?? '.tmp/subtitle-range-window/fixture.mkv')
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('pageerror', (e) => console.error(e))
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text().slice(0, 200))
  })
  await page.route('**/src/main.tsx*', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: 'document.body.innerHTML = \'<canvas width="640" height="360"></canvas>\'',
    }),
  )
  let reads = 0
  let failedRange
  let recovered = false
  let inject = false
  await page.exposeFunction('beginRemoteReads', () => {
    inject = process.env.TEST_RANGE_FAILURE === '1'
  })
  await page.route('**/fixture.mkv', (r) => {
    const headers = { etag: '"fixture"', 'content-length': String(data.length) }
    if (r.request().method() === 'HEAD') return r.fulfill({ headers })
    const [, a, b] = /^bytes=(\d+)-(\d+)$/.exec(r.request().headers().range)
    reads++
    if (inject && !failedRange && Number(b) - Number(a) + 1 === 1024) {
      failedRange = a
      return r.fulfill({ status: 403, body: '' })
    }
    if (failedRange === a) recovered = true
    return r.fulfill({
      status: 206,
      headers: {
        ...headers,
        'content-length': String(+b - +a + 1),
        'content-range': `bytes ${a}-${b}/${data.length}`,
      },
      body: data.subarray(+a, +b + 1),
    })
  })
  await page.goto(`http://127.0.0.1:${process.env.TEST_PORT ?? 1106}/`)
  const results = await page.evaluate(async (size) => {
    let leases = 0
    window.electron = {
      ipcRenderer: {
        on: () => () => {},
        send: () => {},
        invoke: async (channel) => {
          if (channel === 'player:releaseMediaLease') {
            leases--
            return
          }
          const value = { url: new URL('/fixture.mkv', document.baseURI).href, name: 'fixture.mkv' }
          if (channel === 'mediaSources:createMediaLease') {
            leases++
            return { ok: true, value }
          }
          if (channel === 'player:createRemoteMediaLease') {
            leases++
            return value
          }
          if (channel === 'mediaSources:subtitles') return { ok: true, value: [] }
          throw new Error(channel)
        },
      },
    }
    const { createElectronSubtitleCatalogPort } =
      await import('/src/services/player-runtime/platform/electron.ts')
    const { LibassSubtitleAdapter } =
      await import('/src/services/player-runtime/subtitles/libass-subtitle-adapter.ts')
    const catalog = createElectronSubtitleCatalogPort()
    const canvas = document.querySelector('canvas')
    const errors = []
    let time = 60.5
    const reference = canvas.cloneNode()
    canvas.after(reference)
    const makeAdapter = (target) =>
      new LibassSubtitleAdapter(
        target,
        { now: () => time, snapshot: () => ({ rate: 1, paused: true, seeking: false }) },
        (e) => errors.push(String(e)),
      )
    const adapter = makeAdapter(canvas)
    const baseline = makeAdapter(reference)
    const { resolveEmbeddedSubtitle } = await import('/src/services/media/subtitles/resolve.ts')
    const { openRangeSource } = await import('/src/services/media/range-source.ts')
    const { MatroskaSubtitles } = await import('/src/services/media/subtitles/matroska.ts')
    const input = await openRangeSource(new URL('/fixture.mkv', document.baseURI).href)
    const reader = await MatroskaSubtitles.open(input)
    const full = await resolveEmbeddedSubtitle(input, reader.tracks[0].number)
    baseline.setTrack(full.url, full.release, [], await (await fetch(full.url)).text())
    const wait = (ms) => new Promise((done) => setTimeout(done, ms))
    const ink = () =>
      new Uint32Array(
        canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.buffer,
      ).filter(Boolean).length
    const sample = async (target, expected) => {
      time = target
      adapter.sync(true)
      baseline.sync(true)
      for (let i = 0; i < 100; i++) {
        await wait(50)
        adapter.sync()
        if (errors.length) throw new Error(errors.join(','))
        if (i >= 4 && Boolean(ink()) === expected && reference.toDataURL() === canvas.toDataURL())
          return ink()
      }
      throw new Error(`time=${time} ink=${ink()}`)
    }
    await window.beginRemoteReads()
    const samples = []
    for (const kind of ['provider-item', 'remote-url']) {
      const source = {
        kind,
        hash: 'test',
        provider: 'webdav',
        sourceId: 'test',
        itemRef: 'test',
        name: 'fixture.mkv',
        size,
        url: 'https://example.test/fixture.mkv',
      }
      const tracks = await catalog.list(source)
      if (!tracks.length) throw new Error('没有轨道')
      const track = await catalog.resolve(source, tracks[0])
      const header = await (await fetch(track.url)).text()
      adapter.setTrack(track.url, track.release, [], header, track.session)
      const first = await sample(60.5, true)
      const gap = await sample(61.5, false)
      const seek = await sample(2.5, true)
      const back = await sample(60.5, true)
      baseline.setFontScale(150)
      adapter.setFontScale(150)
      const scaled = await sample(60.5, true)
      adapter.close()
      samples.push({ kind, first, gap, seek, back, scaled, closed: ink(), leases })
      baseline.setFontScale(100)
      adapter.setFontScale(100)
    }
    adapter.dispose()
    baseline.dispose()
    return samples
  }, data.length)
  assert.deepEqual(pageErrors, [])
  if (inject) assert.equal(recovered, true, '失败的字幕块没有重新请求')
  console.log({ results, readsIncludingReference: reads })
  for (const r of results) {
    assert.equal(r.first, r.back)
    assert.equal(r.closed, 0)
    assert.equal(r.leases, 0)
    assert.notEqual(r.first, r.scaled)
  }
} finally {
  await browser.close()
}
