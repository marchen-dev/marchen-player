/**
 * Service 组装：创建 PlayerLoadingService 单例
 *
 * 注入所有 adapter 实现，根据运行环境选择 Importer。
 * 导出 service 实例供 React hook 和组件使用。
 */

import { PlayerLoadingService } from '@marchen-dev/player-loading'
import { videoAtom } from '@renderer/atoms/player'
import { jotaiStore } from '@renderer/atoms/store'
import { isWeb } from '@renderer/lib/utils'
import { installPlayerLoadingTelemetry } from '@renderer/services/telemetry/player-loading-observer'

import { DandanplayAPI } from './adapters/dandanplay-api'
import { ElectronImporter } from './adapters/electron-importer'
import { IndexedDBHistoryStore } from './adapters/history-store'
import { IndexedDBCache } from './adapters/indexeddb-cache'
import { WebImporter } from './adapters/web-importer'
import { readPlayFirst } from './play-first-policy'

// 全局单例（SPA 生命周期内不销毁）
let serviceInstance: PlayerLoadingService | null = null

/**
 * 获取 PlayerLoadingService 单例
 * 首次调用时创建，后续调用返回同一实例
 */
export function getPlayerLoadingService(): PlayerLoadingService {
  if (!serviceInstance) {
    serviceInstance = new PlayerLoadingService({
      api: new DandanplayAPI(),
      cache: new IndexedDBCache(),
      importer: isWeb ? new WebImporter() : new ElectronImporter(),
      history: new IndexedDBHistoryStore(),
      // 读取最新偏好；service 在每次加载开始时调用一次，播放中切换只影响下一次加载
      policy: { playFirst: readPlayFirst },
    })

    installPlayerLoadingTelemetry(serviceInstance, readPlayFirst)

    // 同步 service state 中的 video 信息到 videoAtom
    // 这样 SettingProvider、Event.tsx 等仍然从 videoAtom 读取 hash 的组件能正常工作
    // 只在 video 信息完整时（hash 存在）才同步，跳过 hashing 阶段的 Partial<VideoInfo>
    serviceInstance.state$.subscribe((state) => {
      if ('video' in state && state.video && state.video.hash) {
        const { source, hash, size, name, playList } = state.video as Required<typeof state.video>
        const current = jotaiStore.get(videoAtom)
        if (current.hash !== hash || current.source !== source) {
          jotaiStore.set(videoAtom, { source, hash, size, name, playList })
        }
      }
    })
  }
  return serviceInstance
}

// 导出类型供外部使用
export type { PlayerLoadingService } from '@marchen-dev/player-loading'
export {
  type CommentModel,
  type DanmakuEntry,
  type LoadingState,
  type MatchedVideo,
  type StepName,
  type VideoInfo,
  VISIBLE_STEPS,
} from '@marchen-dev/player-loading'
