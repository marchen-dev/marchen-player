import type { PlayerRuntime } from '../runtime'

/**
 * 单视频循环：播到结尾后从头重播当前视频。
 *
 * 复用公开的 seek + play 命令，不修改 PlaybackSession 与 MediaPort 契约，
 * 也不影响兼容内核的解码路径。只在首次进入 ended 时触发一次，
 * 重复通知或循环途中用户接管播放（状态离开 ended）时不会重复重播。
 *
 * 起点用 source.startTime：兼容内核按 MP4 首帧时间定位，可能存在非零起始位置，
 * 显式使用它让两端语义一致。
 */
export const subscribeVideoLoop = (runtime: PlayerRuntime) => {
  let previousStatus = runtime.state.status
  let disposed = false
  // 本轮 ended 已经重播过。只有真正进入播放才解除，避免重播失败后在 ended 上反复 seek。
  let restarted = false
  const unsubscribe = runtime.subscribe(() => {
    const state = runtime.state
    const status = state.status
    if (status === 'ended' && previousStatus !== 'ended' && !disposed && !restarted) {
      restarted = true
      const startTime = 'source' in state ? (state.source.startTime ?? 0) : 0
      runtime.commands.seek(startTime)
      void runtime.commands.play()
    } else if (status === 'playing') {
      restarted = false
    }
    previousStatus = status
  })
  return () => {
    disposed = true
    unsubscribe()
  }
}
