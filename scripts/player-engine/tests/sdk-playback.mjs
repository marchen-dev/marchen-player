// Exercise the application UI and SDK together, with disposable files and an isolated profile.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
const dir = await mkdtemp(join(tmpdir(), 'marchen-sdk-'))
let browser, server
try {
  for (const [name, codec] of [
    ['clip.mp4', 'libx264'],
    ['single.mkv', 'libx265'],
    ['hevc.mkv', 'libx265'],
  ]) {
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=320x180:duration=12:rate=24',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=48000:cl=stereo',
      '-map',
      '0:v',
      '-map',
      '1:a',
      ...(name === 'hevc.mkv'
        ? ['-map', '1:a', '-metadata:s:a:0', 'language=eng', '-metadata:s:a:1', 'language=jpn']
        : []),
      '-shortest',
      '-c:a',
      'aac',
      '-c:v',
      codec,
      '-preset',
      'ultrafast',
      '-g',
      '48',
      ...(codec === 'libx265' ? ['-x265-params', 'log-level=error:pools=2'] : []),
      join(dir, name),
    ])
  }
  server = await createServer({
    cacheDir: join(dir, 'vite'),
    // Only replace the desktop lease bridge. The renderer still probes HEAD,
    // reads byte ranges, switches engines and renews through its normal path.
    plugins: [
      {
        name: 'fixture-media-lease',
        enforce: 'pre',
        transform(code, id) {
          if (id.endsWith('/media/remote-source.ts'))
            return code.replace('@renderer/lib/client', 'virtual:fixture-lease')
        },
        resolveId(id) {
          if (id === 'virtual:fixture-lease') return '\0fixture-lease'
        },
        load(id) {
          if (id !== '\0fixture-lease') return
          return `export const ipcClient = { player: {
          createRemoteMediaLease: async ({url,id}) => ({url: url+'?lease='+id, name: 'remote.mp4'}),
          releaseMediaLease: () => {}
        }}`
        },
      },
    ],
    server: { host: '127.0.0.1', port: 0, open: false },
    logLevel: 'error',
  })
  await server.listen()
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  })
  const page = await browser.newPage({ locale: 'zh-CN' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url())
    if (u.origin === new URL(server.resolvedUrls.local[0]).origin) return route.continue()
    const episode = {
      animeId: 11,
      episodeId: 110001,
      animeTitle: 'Test',
      episodeTitle: 'Episode',
      type: 'tv',
      matchType: 'hash',
    }
    return route.fulfill({
      json: {
        success: true,
        isMatched: true,
        matches: [episode],
        bangumi: { ...episode, episodes: [episode], imageUrl: '' },
        bangumiList: [],
        comments: [],
        count: 0,
      },
    })
  })
  const remote = await readFile(join(dir, 'clip.mp4'))
  let reads = 0
  let renewalGate
  await page.route('**/remote.mp4*', async (route) => {
    const headers = { ETag: '"fixture"', 'Accept-Ranges': 'bytes', 'Content-Type': 'video/mp4' }
    if (route.request().method() === 'HEAD') {
      if (renewalGate) {
        renewalGate.started.resolve()
        await renewalGate.release.promise
      }
      return route.fulfill({
        headers: { ...headers, 'Content-Length': String(remote.length) },
        status: 200,
      })
    }
    const range = route
      .request()
      .headers()
      .range?.match(/^bytes=(\d+)-(\d*)$/)
    if (!range) return route.fulfill({ headers, body: remote })
    reads++
    const start = Number(range[1])
    const end = Math.min(Number(range[2] || remote.length - 1), remote.length - 1)
    return route.fulfill({
      status: 206,
      headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${remote.length}` },
      body: remote.subarray(start, end + 1),
    })
  })
  await page.goto(server.resolvedUrls.local[0])
  async function engine(pref) {
    return page.evaluate(async (pref) => {
      const { jotaiStore } = await import('/src/atoms/store.ts')
      const { playerEngineStateAtom } = await import('/src/atoms/player-engine.ts')
      if (pref) await jotaiStore.get(playerEngineStateAtom).selectPreference(pref)
      return jotaiStore.get(playerEngineStateAtom)?.actual
    }, pref)
  }
  for (const name of ['clip.mp4', 'single.mkv', 'hevc.mkv']) {
    await page.locator('input[type=file]').first().setInputFiles(join(dir, name))
    await page.waitForFunction(
      () => {
        const v = document.querySelector('[data-player-video]')
        return v?.videoWidth === 320 && !v.paused && v.currentTime > 0.1
      },
      null,
      { timeout: 15000 },
    )
    await page.waitForFunction(
      () =>
        Number(
          document
            .querySelector('[role="slider"][aria-valuetext*="/"]')
            ?.getAttribute('aria-valuemax'),
        ) > 11,
    )
    const actual = await engine()
    if (name === 'single.mkv') assert.ok(['native', 'compat'].includes(actual))
    else assert.equal(actual, name === 'clip.mp4' ? 'native' : 'compat')
    assert.equal(
      await page.locator('[data-player-video]').evaluate((v) => !!v.srcObject),
      actual === 'compat',
    )
    console.log(name, actual)
    if (name === 'clip.mp4') {
      // Exercise the host-owned visual layers across SDK surface replacement.
      await page.mouse.move(600, 400)
      await page.getByRole('button', { name: '设置', exact: true }).last().click()
      // Re-enter from the right while the controls are hidden. Panel movement
      // should preserve the cursor without waking the controls behind it.
      const panel = page.locator('[data-player-settings-panel]')
      await panel.hover({ trial: true })
      const { width } = page.viewportSize()
      await page.mouse.move(width + 10, 300)
      const hiddenControls = page.locator('[data-player-controls][data-controls-visible="false"]')
      await hiddenControls.waitFor({ state: 'attached', timeout: 4000 })
      await page.mouse.move(width - 10, 300)
      await page.mouse.move(width - 100, 300)
      assert.equal(await hiddenControls.count(), 1)
      assert.notEqual(await panel.evaluate((el) => getComputedStyle(el).cursor), 'none')
      await page.getByText('90°', { exact: true }).click()
      await page.getByRole('button', { name: '关闭播放器设置', exact: true }).click()
      await panel.waitFor({ state: 'detached' })
      await hiddenControls.waitFor({ state: 'attached', timeout: 4000 })
      assert.equal(await hiddenControls.evaluate((el) => getComputedStyle(el).cursor), 'none')
      await page.evaluate(() => {
        const dataTransfer = new DataTransfer()
        const text = '1\n00:00:00,000 --> 00:00:12,000\nSubtitle test\n'
        dataTransfer.items.add(new File([text], 'test.srt'))
        document
          .querySelector('[data-player-video]')
          .dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }))
      })
      const hasSubtitles = () =>
        [...document.querySelectorAll('[data-player-subtitle-surface] canvas')].some((canvas) => {
          const ctx = canvas.getContext('2d')
          return (
            ctx &&
            canvas.width &&
            canvas.height &&
            new Uint32Array(ctx.getImageData(0, 0, canvas.width, canvas.height).data.buffer).some(
              Boolean,
            )
          )
        })
      await page.waitForFunction(hasSubtitles, null, { timeout: 5000 })
      await page.evaluate(() => {
        const canvas = document.querySelector('[data-player-subtitle-surface] canvas')
        window.subtitleResizes = []
        const observer = new MutationObserver((events) =>
          window.subtitleResizes.push(...events.map((e) => e.attributeName)),
        )
        observer.observe(canvas, { attributes: true, attributeFilter: ['width', 'height'] })
      })
      for (const [pref, expected] of [
        ['compat', 'compat'],
        ['auto', 'native'],
      ]) {
        assert.equal(await engine(pref), expected)
        await page.waitForSelector('[data-player-video][data-rotation="90"]')
        await page.waitForFunction(hasSubtitles, null, { timeout: 4000 })
        assert.deepEqual(
          await page.evaluate(() => window.subtitleResizes),
          [],
          'same-size engine switch cleared subtitle canvas',
        )
      }
      console.log('rotation and subtitles preserved across engine changes')
    }
    if (name === 'hevc.mkv') {
      await page.mouse.move(600, 400)
      await page.getByRole('button', { name: '设置', exact: true }).last().click({ timeout: 4000 })
      const audio = page.getByRole('combobox', { name: '音轨' })
      await audio.click({ timeout: 4000 })
      await page.getByRole('option', { name: /ja/ }).click({ timeout: 4000 })
      await page.waitForFunction(
        async () => {
          const { db } = await import('/src/database/db.ts')
          return (await db.history.toArray()).some((r) => r.audioTrack?.language === 'ja')
        },
        null,
        { timeout: 5000 },
      )
      await page
        .getByRole('button', { name: '关闭播放器设置', exact: true })
        .click({ timeout: 3000 })
      await audio.waitFor({ state: 'hidden', timeout: 2000 })
      await page
        .locator('[data-player-settings-panel]')
        .waitFor({ state: 'detached', timeout: 3000 })
      await page.waitForTimeout(350)
      console.log('audio switch and history passed')
    }
    assert.equal(await page.locator('video').count(), 1)
    await page.mouse.move(650, 340)
    const slider = page.locator('[role="slider"][aria-valuetext*="/"]').first()
    await slider.waitFor({ timeout: 3000 })
    const box = await slider.boundingBox()
    await slider.click({ position: { x: box.width * 0.65, y: box.height / 2 }, timeout: 3500 })
    await page.waitForFunction(
      () =>
        Number(
          document
            .querySelector('[role="slider"][aria-valuetext*="/"]')
            ?.getAttribute('aria-valuenow'),
        ) >= 7,
      null,
      { timeout: 4000 },
    )
    await page.waitForTimeout(700)
    assert.ok(Number(await slider.getAttribute('aria-valuenow')) >= 7, 'seek rolled back')
    await page.evaluate(async () => {
      ;(await import('/src/services/player-loading/index.ts')).getPlayerLoadingService().cancel()
    })
    await page.waitForFunction(() => !document.querySelector('[data-player-root]'))
    console.log(name, 'playback, seek, disposal passed')
  }
  const output = '[data-player-video]'
  async function openRemote() {
    await page.evaluate(async (size) => {
      const { getPlayerLoadingService } = await import('/src/services/player-loading/index.ts')
      const { SAMPLE } = await import('/src/services/sample/manifest.ts')
      const { createSampleVideo } = await import('/src/services/sample/source.ts')
      const video = createSampleVideo(window.location.origin)
      const source = {
        kind: 'remote-url',
        url: new URL('/remote.mp4', window.location.href).href,
        hash: video.hash,
        name: 'remote.mp4',
        size,
      }
      getPlayerLoadingService().loadSample(
        { ...video, name: source.name, source, size },
        SAMPLE.match,
      )
    }, remote.length)

    await page.waitForFunction(
      (selector) => {
        const v = document.querySelector(selector)
        return v?.videoWidth === 320 && !v.paused && v.currentTime > 0
      },
      output,
      { timeout: 12000 },
    )
  }
  await openRemote()
  await engine('native')
  await page.keyboard.press('Space')
  await page.waitForFunction((selector) => document.querySelector(selector)?.paused, output, {
    timeout: 3000,
  })
  const slider = page.locator('[role="slider"][aria-valuetext*="/"]').first()
  const box = await slider.boundingBox()
  const move = (ratio) => page.mouse.move(box.x + ratio * box.width, box.y + box.height / 2)
  const time = () => page.locator(output).evaluate((v) => v.currentTime)
  const start = await time()
  await move(0.3)
  await page.mouse.down()
  await move(0.7)
  assert.equal(await time(), start, 'remote drag sought before release')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.mouse.up()
  assert.equal(await time(), start, 'cancelled remote drag moved the clock')
  await move(0.1)
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForFunction(
    (selector) => {
      const v = document.querySelector(selector)
      return !v.seeking && Math.abs(v.currentTime - 1.2) < 0.15
    },
    output,
    { timeout: 3000 },
  )
  await page.evaluate(() => {
    for (let i = 0; i < 2; i++)
      for (const type of ['keydown', 'keyup'])
        window.dispatchEvent(
          new KeyboardEvent(type, { key: 'ArrowRight', code: 'ArrowRight', bubbles: true }),
        )
  })
  await page.waitForFunction(
    (selector) => {
      const v = document.querySelector(selector)
      return !v.seeking && v.currentTime > 11 && v.paused
    },
    output,
    { timeout: 4000 },
  )
  // Run both recovery paths with a fresh logical session per lease budget.
  const expire = (v) => {
    Object.defineProperty(v, 'error', {
      configurable: true,
      value: { code: 2, message: 'fixture lease expired' },
    })
    v.dispatchEvent(new Event('error'))
  }
  const oldUrl = await page.locator(output).evaluate((v) => v.currentSrc)
  await page.locator(output).evaluate(expire)
  await page.waitForFunction(
    ({ output, oldUrl }) => {
      const v = document.querySelector(output)
      return (
        v?.currentSrc &&
        v.currentSrc !== oldUrl &&
        v.videoWidth === 320 &&
        !v.seeking &&
        v.currentTime > 11 &&
        v.paused
      )
    },
    { output, oldUrl },
    { timeout: 10000 },
  )
  assert.ok(reads > 0)
  await page.keyboard.press('Space')
  await page.waitForFunction((selector) => !document.querySelector(selector)?.paused, output, {
    timeout: 3000,
  })
  console.log(
    'remote ranges, drag cancellation, consecutive seeks, lease renewal and resume passed',
  )
  await page.keyboard.press('Space')
  await page.waitForFunction((selector) => document.querySelector(selector)?.paused, output, {
    timeout: 3000,
  })
  await move(0.2)
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForFunction(
    (selector) => {
      const v = document.querySelector(selector)
      return !v.seeking && Math.abs(v.currentTime - 2.4) < 0.15
    },
    output,
    { timeout: 4000 },
  )
  assert.equal(await engine('compat'), 'compat')
  await page.keyboard.press('Space')
  const waitPosition = (min, max) =>
    page.waitForFunction(
      ({ min, max }) => {
        const value = Number(
          document
            .querySelector('[role="slider"][aria-valuetext*="/"]')
            ?.getAttribute('aria-valuenow'),
        )
        return value > min && value < max
      },
      { min, max },
      { timeout: 5000 },
    )
  await waitPosition(2.7, 5)
  await move(0.3)
  await page.mouse.down()
  await move(0.6)
  await page.mouse.up()
  await waitPosition(7.6, 10)
  console.log('remote compat drag resumed at the committed position')
  // Deliver the shortcut in the same turn as pointerup, before the seek
  // can finish. Check the app clock: compat's muted video has its own clock.
  async function dragThenSkip() {
    await move(0.2)
    await page.mouse.down()
    await page.evaluate(() =>
      window.addEventListener(
        'pointerup',
        () => {
          for (const type of ['keydown', 'keyup'])
            window.dispatchEvent(
              new KeyboardEvent(type, { key: 'ArrowRight', code: 'ArrowRight', bubbles: true }),
            )
        },
        { once: true },
      ),
    )
    await page.mouse.up()
    await waitPosition(8.5, 11)
  }
  await dragThenSkip()
  console.log('remote compat drag plus immediate skip kept playing')
  async function closeRemote() {
    await page.evaluate(async () => {
      ;(await import('/src/services/player-loading/index.ts')).getPlayerLoadingService().cancel()
    })
    await page.waitForFunction(() => !document.querySelector('[data-player-root]'))
  }
  await closeRemote()
  await openRemote()
  await engine('native')
  const previous = await page.locator(output).evaluate((v) => v.currentSrc)
  await move(0.3)
  await page.mouse.down()
  await page.locator(output).evaluate((v) => {
    v.addEventListener(
      'seeking',
      () => {
        Object.defineProperty(v, 'error', {
          configurable: true,
          value: { code: 2, message: 'lease expired during seek' },
        })
        v.dispatchEvent(new Event('error'))
      },
      { once: true },
    )
  })
  await page.mouse.up()
  await page.waitForFunction(
    ({ output, previous }) => {
      const v = document.querySelector(output)
      return v?.currentSrc && v.currentSrc !== previous && !v.paused && v.currentTime > 3.8
    },
    { output, previous },
    { timeout: 8000 },
  )
  console.log('playing scrub resumed after interrupted seek and lease renewal')
  await dragThenSkip()
  console.log('remote native drag plus immediate skip kept playing')
  await closeRemote()
  await openRemote()
  await engine('native')
  renewalGate = { started: Promise.withResolvers(), release: Promise.withResolvers() }
  await page.locator(output).evaluate(expire)
  await Promise.race([
    renewalGate.started.promise,
    page.waitForTimeout(5000).then(() => {
      throw new Error('renewal not started')
    }),
  ])
  await closeRemote()
  await page.locator('input[type=file]').first().setInputFiles(join(dir, 'clip.mp4'))
  await page.waitForFunction(
    (selector) => {
      const v = document.querySelector(selector)
      return v?.currentSrc.startsWith('blob:') && v.videoWidth === 320 && !v.paused
    },
    output,
    { timeout: 10000 },
  )
  const replacement = await page.locator(output).evaluate((v) => v.currentSrc)
  renewalGate.release.resolve()
  await page.waitForTimeout(350)
  assert.equal(await page.locator(output).evaluate((v) => v.currentSrc), replacement)
  assert.equal(await page.locator('video').count(), 1)
  console.log('late lease did not replace the new session')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server?.close()
  await rm(dir, { recursive: true, force: true })
}
