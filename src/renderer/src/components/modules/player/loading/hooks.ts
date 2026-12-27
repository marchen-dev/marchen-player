/**
 * 加载相关的 React hooks（最小化）
 *
 * 只保留 useLoadingHistoricalAnime：处理从历史记录页面导航过来的情况。
 * 其他加载逻辑已迁移到 PlayerLoadingService。
 */

import { describeError } from '@renderer/lib/errors'
import { t } from '@renderer/lib/i18n'
import { RouteName } from '@renderer/router'
import { usePlayerLoadingService } from '@renderer/services/player-loading/hooks'
import {
  loadHistoricalVideo,
  parseHistoricalImportSource,
} from '@renderer/services/player-loading/load-history'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

/**
 * 处理从历史记录页面导航到播放页面的情况
 * 读取 location.state 中的 hash，触发 service.loadFromPath
 */
export const useLoadingHistoricalAnime = () => {
  const service = usePlayerLoadingService()
  const [failure, setFailure] = useState<{
    title: string
    description: string
    sessionId: number
  }>()
  const sequenceRef = useRef(0)
  useEffect(
    () => () => {
      sequenceRef.current++
    },
    [],
  )
  const location = useLocation()
  const navigate = useNavigate()
  const consumedHashRef = useRef<string | null>(null)
  const hash = typeof location.state?.hash === 'string' ? location.state.hash : null

  const startFromBeginning = location.state?.startFromBeginning === true
  const importSource = parseHistoricalImportSource(location.state?.source)

  useEffect(() => {
    if (!hash) {
      // state 已被消费后才解除去重。从播放器首页打开播放记录弹窗续播时本 hook 不会重新挂载，
      // 不重置的话同一条记录取消加载后再次点击会被当成重复而忽略。
      consumedHashRef.current = null
      return
    }
    if (location.pathname !== RouteName.PLAYER || consumedHashRef.current === hash) return
    consumedHashRef.current = hash
    const token = ++sequenceRef.current
    const sessionId = service.sessionId
    setFailure(undefined)

    // 先消费 state，避免刷新或后续渲染重复加载同一条记录。
    navigate(location.pathname, { replace: true })
    void loadHistoricalVideo(hash, { service, importSource, startFromBeginning }).then((result) => {
      if (result.status === 'loaded' || result.status === 'cancelled') return
      // 续播失败在播放页内展示，同时保留失败遥测。
      // 媒体源的环境类错误（已移除、离线）在归一化时会降为 warning，不进 Sentry 异常
      reportOperationalError(
        'player',
        `history.resume.${importSource}`,
        result.status === 'error'
          ? result.error
          : Object.assign(new Error('播放记录缺少可用路径'), { code: 'missing_path' }),
        result.status !== 'error',
      )
      if (token !== sequenceRef.current || sessionId !== service.sessionId) return
      setFailure({
        sessionId,
        title: t('player:resume.failedTitle'),
        description:
          result.status === 'error'
            ? describeError(result.error, t('player:resume.readFailed'))
            : t('player:resume.expired'),
      })
    })
  }, [hash, startFromBeginning, importSource, location.pathname, navigate, service])
  return {
    failure: failure?.sessionId === service.sessionId ? failure : undefined,
    dismiss: () => setFailure(undefined),
  }
}
