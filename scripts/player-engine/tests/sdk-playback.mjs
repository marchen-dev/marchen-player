// Exercise the application UI and SDK together, with disposable files and an isolated profile.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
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
      assert.equal(await engine('compat'), 'compat')
      assert.equal(await engine('auto'), 'native')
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
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server?.close()
  await rm(dir, { recursive: true, force: true })
}
