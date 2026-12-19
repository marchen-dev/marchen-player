// 在独立页面测真实 DOM 渲染器，隔离视频解码、React 和遥测。运行 node scripts/benchmark-danmaku.mjs
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { build } from 'vite'

const [bundle] = await build({
  configFile: false,
  logLevel: 'error',
  resolve: {
    alias: { '@marchen/danmaku-engine': resolve('packages/danmaku-engine/src/index.ts') },
  },
  build: {
    write: false,
    lib: {
      entry: resolve('src/renderer/src/services/player-runtime/danmaku/dom-danmaku-renderer.ts'),
      formats: ['iife'],
      name: 'Danmaku',
    },
    rollupOptions: {
      external: /^@renderer\//,
      output: { globals: () => 'ui' },
    },
  },
})
const browser = await chromium.launch({
  channel: 'chrome',
  args: process.argv.includes('--disable-gpu') ? ['--disable-gpu'] : [],
})
try {
  const page = await browser.newPage()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const layouts = async () =>
    (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'LayoutCount').value
  await page.setContent(
    '<style>.absolute{position:absolute;left:0;top:0;white-space:nowrap;font-weight:600}</style><div id="stage" style="position:relative;width:1920px;height:1080px"></div>',
  )
  await page.addScriptTag({
    content: `var ui={t:key=>key,CONTENT_LANG:"zh-CN",reportOperationalError:console.error};${
      bundle.output[0].code
    }`,
  })
  await page.evaluate(async () => {
    const stage = document.getElementById('stage')
    const renderer = new window.Danmaku.DomDanmakuRenderer(
      stage,
      { now: () => 0 },
      { duration: 15, hoverPause: true, displayArea: 1, fontSize: 26 },
    )
    await document.fonts.ready
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    // 同步推进单批，排除相邻帧的噪声。每轮重置活动节点，保留尺寸缓存。
    window.renderer = renderer
    window.prepare = () => {
      renderer.reset()
      renderer.play()
      void stage.clientWidth
    }
    window.batch = (count, seed) => {
      const items = Array.from({ length: count }, (_, i) => ({
        id: String(i),
        time: 0,
        text: `弹幕测试 Test 🎉 ${i % 5 === 0 ? seed + i : '重复'}`,
        mode: 'scroll',
        color: '#fff',
      }))
      const previous = renderer.getDiagnostics().dropped
      const start = performance.now()
      renderer.renderCandidates(items)
      void stage.clientWidth
      const { active, dropped } = renderer.getDiagnostics()
      return { ms: performance.now() - start, active, dropped: dropped - previous }
    }
  })
  for (const count of [1, 10, 30, 100, 500]) {
    const samples = []
    for (let i = 0; i < 35; i++) {
      await page.evaluate(() => window.prepare())
      const before = await layouts()
      const result = await page.evaluate(
        ([n, seed]) => window.batch(n, seed),
        [count, count * 100000 + i * 1000],
      )
      if (i >= 5) samples.push({ ...result, layouts: (await layouts()) - before })
    }
    samples.sort((a, b) => a.ms - b.ms)
    const { active, dropped } = samples[0]
    assert(
      samples.every(
        (sample) =>
          sample.active === Math.min(count, 30) && sample.active + sample.dropped === count,
      ),
    )
    assert(Math.max(...samples.map((sample) => sample.layouts)) <= 2)
    console.log({
      count,
      active,
      dropped,
      layouts: Math.max(...samples.map((s) => s.layouts)),
      p50: samples[14].ms.toFixed(2),
      p95: samples[28].ms.toFixed(2),
    })
  }
  // 验证全命中场景以及 240 个测量节点耗尽后的候选。后续固定弹幕应能正常入场。
  const checks = await page.evaluate(() => {
    const renderer = window.renderer
    window.prepare()
    window.batch(30, 1)
    window.prepare()
    const layer = document.querySelector('[data-danmaku-measurement-layer]')
    const mutations = new MutationObserver(() => {})
    mutations.observe(layer, { childList: true })
    window.batch(30, 1)
    const cachedWrites = mutations.takeRecords().length
    mutations.disconnect()
    window.prepare()
    renderer.renderCandidates(
      Array.from({ length: 501 }, (_, index) => ({
        id: String(index),
        time: 0,
        text: String(index),
        mode: index === 500 ? 'top' : 'scroll',
        color: '#fff',
      })),
    )
    const lastPlaced = Boolean(renderer.getMotionSnapshot('500'))
    renderer.dispose()
    return { cachedWrites, lastPlaced, remaining: renderer.activeNodeCount }
  })
  assert.deepEqual(checks, { cachedWrites: 0, lastPlaced: true, remaining: 0 })

  // 未收到缓冲事件时，即使媒体时间短暂停住，动画也应自主滚动并在结束时回收。
  for (const paused of [true, false]) {
    const result = await page.evaluate(async (paused) => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      let now = 1019
      const rate = paused ? 1 : 2
      const renderer = new window.Danmaku.DomDanmakuRenderer(
        document.getElementById('stage'),
        { now: () => now },
        { duration: 15 },
      )
      await document.fonts.ready
      await frame()
      renderer.replaceItems(
        [{ id: 'seek', text: '落点测试', time: 1014, mode: 'scroll', color: '#fff' }],
        now,
      )
      renderer.setRate(rate)
      if (!paused) renderer.play()
      renderer.seek(now)
      renderer.restoreAfterSeek(now)
      await frame()
      if (paused) renderer.play()
      const left = () => renderer.getVisibleRects()[0].left
      const initial = left()
      let previous = initial
      let duringStall = initial
      let backward = 0
      const start = performance.now()
      let beforeResume = initial
      while (performance.now() - start < 1050) {
        await frame()
        const x = left()
        if (now === 1019) duringStall = x
        backward = Math.max(backward, x - previous)
        previous = x
        const elapsed = performance.now() - start
        if (elapsed < 690) beforeResume = x
        const progress = Math.min(170, Math.max(0, elapsed - 260)) + Math.max(0, elapsed - 690)
        now = 1019 + (progress * rate) / 1000
      }
      const animation = document.querySelector('[data-danmaku-node="seek"]').getAnimations()[0]
      animation.finish()
      await frame()
      const remaining = renderer.activeNodeCount
      renderer.dispose()
      return {
        duringStall: initial - duringStall,
        backward,
        firstRun: initial - beforeResume,
        resumed: beforeResume - previous,
        remaining,
      }
    }, paused)
    assert(
      result.duringStall > 10 &&
        result.backward < 0.1 &&
        result.firstRun > 10 &&
        result.resumed > 10 &&
        result.remaining === 0,
      JSON.stringify({ paused, ...result }),
    )
  }
} finally {
  await browser.close()
}
