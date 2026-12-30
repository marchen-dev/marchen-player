/**
 * 播放中/影视库页面的重新匹配弹幕对话框
 *
 * 播放中：通过 service.rematch() 触发重新匹配（热更新弹幕）。
 * 影视库页面：直接更新 history 记录和 library 关联。
 */

import type { MatchedVideo } from '@marchen-dev/player-loading'
import { db } from '@renderer/database/db'
import { handleRematchLibraryUpdate } from '@renderer/database/lib/library-writer'
import { ipcClient } from '@renderer/lib/client'
import { apiClient } from '@renderer/request'
import { RouteName, useCurrentRoute } from '@renderer/router'
import { usePlayerLoadingState } from '@renderer/services/player-loading/hooks'
import { getPlayerLoadingService } from '@renderer/services/player-loading/index'
import { usePlayerPortalContainer } from '@renderer/services/player-runtime'
import { useQuery } from '@tanstack/react-query'
import { useAtomValue } from 'jotai'

import { showMatchAnimeDialogAtom } from '../player/loading/dialog/hooks'
import { MatchAnimeDialog } from '../player/loading/dialog/MatchAnimeDialog'

export const MatchDanmakuDialog = () => {
  const { open, hash } = useAtomValue(showMatchAnimeDialogAtom)
  const routes = useCurrentRoute()
  const portalContainer = usePlayerPortalContainer()
  const isLibraryPage = routes?.path === RouteName.LIBRARY
  const loading = usePlayerLoadingState()
  const service = getPlayerLoadingService()
  const session = service.sessionId
  // 播放中沿用优先播放后台匹配得到的非精确候选，免去重新搜索；只在内存中，不重复请求
  const playingCandidates =
    !isLibraryPage && loading.step === 'ready' && loading.video.hash === hash
      ? loading.matchCandidates
      : undefined

  // 仅在影视库页面获取匹配数据（播放中由 service 管理）
  const { data: matchData } = useQuery({
    queryKey: [apiClient.match.Matchkeys.postVideoEpisodeId, hash],
    queryFn: async () => {
      const historyData = await db.history.get({ hash })
      const source = historyData?.source
      if (!source) return
      let fileHash = hash
      let fileSize = source.size
      let fileName = source.name
      if (source.kind === 'electron-file') {
        const detail = await ipcClient?.player.getAnimeDetailByPath({ path: source.path })
        if (!detail || detail.ok !== 1 || !detail.fileHash || !detail.fileSize || !detail.fileName)
          return
        fileHash = detail.fileHash
        fileSize = detail.fileSize
        fileName = detail.fileName
      }
      if (!fileHash || !fileSize || !fileName) return
      const response = await apiClient.match.postVideoEpisodeId({ fileSize, fileHash, fileName })
      if (response.success === false) throw new Error(response.errorMessage || '弹幕匹配失败')
      return response
    },
    enabled: !!hash && isLibraryPage,
  })

  const handleUpdateHistory = async (params?: MatchedVideo) => {
    if (!params || !hash) return

    // 读取旧的 animeId，用于更新 library 关联
    const oldHistory = await db.history.get(hash)
    const oldAnimeId = oldHistory?.animeId

    if (isLibraryPage) {
      // 影视库页面：直接更新 history 记录（播放器未运行）
      await db.history.update(hash, {
        skipDanmakuMatch: undefined,
        animeId: params.animeId,
        episodeId: params.episodeId,
        animeTitle: params.animeTitle,
        episodeTitle: params.episodeTitle,
        danmaku: undefined, // 清除弹幕缓存，下次播放时重新获取
      })
    } else {
      // 播放中：通过 service 重新匹配（热更新弹幕）
      // 读取历史期间可能切集或重开同一文件，不能把旧选择提交给新媒体。
      const state = service.currentState
      if (service.sessionId !== session || state.step !== 'ready' || state.video.hash !== hash)
        return
      service.rematch(params)
    }

    // 更新 library 表的关联关系
    handleRematchLibraryUpdate(oldAnimeId, params.animeId, params.episodeId, hash)
  }

  if (!open || !hash) return null
  if (!isLibraryPage && (loading.step !== 'ready' || loading.video.hash !== hash)) return null
  return (
    <MatchAnimeDialog
      key={hash}
      allowImport={!isLibraryPage}
      container={isLibraryPage ? undefined : portalContainer}
      matchData={isLibraryPage ? matchData : playingCandidates}
      onSelected={handleUpdateHistory}
    />
  )
}
