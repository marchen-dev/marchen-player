import type { DanmakuItem } from '@marchen/danmaku-engine'
import type { PlaybackClock } from '@marchen/playback-core'
import { DomDanmakuRenderer } from '@renderer/services/player-runtime/danmaku/dom-danmaku-renderer'

const colours = ['#c2d9ff', '#86cafa', '#ffffff', '#ddc7ff', '#ffdc9e']

/** 上下两条独立的弹幕带共用时钟，始终留出中间的阅读区。 */
export function createShowcase(
  containers: HTMLElement[],
  lines: readonly string[],
  onBlock: (text: string) => void,
) {
  const hidden = new Set<string>()
  let elapsed = 14
  let since: number | null = null
  const now = () => elapsed + (since === null ? 0 : (performance.now() - since) / 1000)
  const clock: PlaybackClock = {
    now,
    snapshot: () => ({
      currentTime: now(),
      duration: 150,
      muted: true,
      rate: 1,
      paused: since === null,
      seeking: false,
      ended: false,
      volume: 0,
      buffered: [],
    }),
  }
  function block(text: string) {
    hidden.add(text)
    for (const { renderer, items } of bands)
      renderer.setBlockedIds(
        new Set(items.filter((item) => hidden.has(item.text)).map((item) => item.id)),
      )
    onBlock(text)
  }
  const bands = containers.map((container, band) => {
    const items: DanmakuItem[] = Array.from({ length: 100 }, (_, index) => ({
      id: String(index),
      time: index * 1.5 + band * 0.6,
      mode: 'scroll',
      text: lines[(index * 7 + band * 9) % lines.length],
      color: colours[(index * 3 + band) % colours.length],
      fontSize: [19, 16, 22, 17, 20, 15][index % 6],
    }))
    const renderer = new DomDanmakuRenderer(
      container,
      clock,
      {
        enabled: true,
        hoverPause: true,
        duration: 16 - band * 2,
        displayArea: 1,
        opacity: 0.85,
        fontSize: 18,
      },
      { onBlock: block },
    )
    renderer.replaceItems(items, 0)
    return { renderer, items }
  })
  const restore = () => bands.forEach(({ renderer }) => renderer.restoreAfterSeek(now()))
  restore()
  let timer: ReturnType<typeof setTimeout> | undefined
  function loop() {
    elapsed = 14
    since = performance.now()
    restore()
    timer = setTimeout(loop, 120000)
  }
  return {
    run(active: boolean) {
      if (active === (since !== null)) return
      if (active) {
        since = performance.now()
        bands.forEach(({ renderer }) => renderer.play())
        timer = setTimeout(loop, (134 - elapsed) * 1000)
      } else {
        clearTimeout(timer)
        elapsed = now()
        since = null
        bands.forEach(({ renderer }) => renderer.pause())
      }
    },
    dispose() {
      clearTimeout(timer)
      bands.forEach(({ renderer }) => renderer.dispose())
    },
  }
}
