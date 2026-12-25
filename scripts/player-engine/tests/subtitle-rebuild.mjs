import { writeFile } from 'node:fs/promises'

// node scripts/player-engine/tests/subtitle-incremental-gate.mjs --rebuild
export async function checkRebuild(page, output, errors) {
  const mode = process.argv.includes('--append')
    ? 'append'
    : process.argv.includes('--replace')
      ? 'replace'
      : 'rebuild'
  const result = await page.evaluate(async (mode) => {
    const { incremental, full } = window.instances
    const samples = []
    const canvas = document.getElementById('incremental')
    const context = canvas.getContext('2d')
    let frames = 0
    let blank = 0
    let monitoring = false
    function observe() {
      if (!monitoring) return
      frames++
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      if (!new Uint32Array(pixels.buffer).some(Boolean)) blank++
      requestAnimationFrame(observe)
    }
    const original = await window.events('full')
    let inserted = 0
    const apply = async (content, time, paused = true) => {
      if (mode === 'append') {
        while (inserted < content.length) {
          const { _index, ...event } = original[Math.min(inserted, 2)]
          if (inserted >= 3) {
            event.ReadOrder = inserted
            event.Text = `Future ${inserted - 3}`
          }
          incremental.createEvent(event)
          inserted++
        }
      } else {
        if (mode === 'rebuild') incremental.freeTrack()
        incremental.setTrack(window.header + content.join('\n'))
      }
      incremental.setRate(1)
      incremental.setIsPaused(paused, time)
      incremental.setCurrentTime(time)
      await Promise.race([
        window.events('incremental'),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('等待字幕 Worker 超时')), 3000),
        ),
      ])
    }
    const compare = async (phase, count, time, ink) => {
      await apply(window.lines.slice(0, count), time)
      const frame = await window.frame(time)
      samples.push({
        phase,
        ...frame,
        passed: frame.differentChannels === 0 && Boolean(frame.fullInk) === ink,
      })
    }
    await compare('first', 1, 2, true)
    await compare('overlap', 2, 3.5, true)
    await compare('pause', 3, 3.5, true)
    await compare('seek', 3, 13, true)
    await compare('gap', 3, 11, false)
    await compare('back', 3, 3.5, true)
    // 模拟不断补入未来事件，当前台词始终可见，逐帧检测整帧消失。
    const content = window.lines.slice()
    monitoring = true
    observe()
    for (let i = 0; i < 30; i++) {
      content.push(window.lines[2].replace('Last subtitle', `Future ${i}`))
      await apply(content, 3.5)
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    const after = await window.frame(3.5)
    samples.push({
      phase: 'repeat',
      ...after,
      passed: after.fullInk > 0 && after.differentChannels === 0,
    })
    // 以连续时钟推进，比较重建后的静态台词，避免以不同 Worker 的动画时差作为错误。
    full.setIsPaused(false, 4)
    incremental.setIsPaused(false, 4)
    const started = performance.now()
    const moving = await Array.fromAsync(Array.from({ length: 12 }), async () => {
      const time = 4 + (performance.now() - started) / 1000
      content.push(window.lines[2].replace('Last subtitle', `Future ${content.length}`))
      await apply(content, time, false)
      await new Promise((resolve) => setTimeout(resolve, 80))
      return time
    })
    for (const instance of Object.values(window.instances))
      instance.setIsPaused(true, moving.at(-1))
    monitoring = false
    await compare('pause-after-play', 3, moving.at(-1), true)
    return { mode, samples, frames, blank }
  }, mode)
  const passed =
    result.samples.every((s) => s.passed) && result.frames > 0 && !result.blank && !errors.length
  const report = JSON.stringify({ ...result, errors, passed }, null, 2)
  await writeFile(`${output}/${mode}.json`, report)
  console.log(report)
  if (!passed) process.exitCode = 1
}
