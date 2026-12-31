import type { VideoImporter, VideoInfo } from '@marchen-dev/player-loading'
import { errorFromFailure } from '@marchen-dev/shared/errors'
/**
 * VideoImporter adapter (Electron)：通过 IPC 获取视频文件信息
 *
 * Electron 环境下，文件信息通过 main 进程的 IPC 接口获取。
 * 包括文件 hash 计算、播放列表获取等。
 */

import { ipcClient } from '@renderer/lib/client'
import { releaseRemoteImport } from '@renderer/services/media/remote-handoff'
import { hashLocalFile } from './local-file-hash'
import { importProviderVideo } from './provider-importer'
import { waitForMatchHash } from './ranged-import'
import { importRemoteVideo } from './remote-importer'

export class ElectronImporter implements VideoImporter {
  waitForMatchHash = waitForMatchHash
  importFromUrl = importRemoteVideo
  importFromProvider = importProviderVideo
  releaseImportedVideo = (video: VideoInfo) => releaseRemoteImport(video.source)
  /**
   * 从 File 对象导入（Electron 环境下的拖拽导入）
   * 通过 window.api.showFilePath 获取真实路径，再走 IPC 流程
   */
  async importFromFile(file: File): Promise<VideoInfo> {
    const path = window.api.showFilePath(file)
    const playList = (await ipcClient?.player.getAnimeInSamePath({ path })) ?? []
    const hash = await hashLocalFile(file)

    ipcClient?.app.addRecentDocument({ path })

    return {
      source: { kind: 'electron-file', path, hash, size: file.size, name: file.name },
      hash,
      size: file.size,
      name: file.name,
      playList,
    }
  }

  /**
   * 从文件路径导入（IPC 菜单打开、历史记录续播、播放列表切换）
   * 通过 IPC 调用 getAnimeDetailByPath 获取文件详情
   */
  async importFromPath(path: string): Promise<VideoInfo> {
    const animeData = await ipcClient?.player.getAnimeDetailByPath({ path })
    if (!animeData?.ok) {
      throw errorFromFailure(animeData, '无法读取视频文件')
    }

    const { fileHash, fileName, fileSize, rawPath } = animeData
    if (!fileHash || !fileName || !fileSize || !rawPath) {
      throw new Error('无法读取视频文件信息')
    }

    const playList = (await ipcClient?.player.getAnimeInSamePath({ path })) ?? []
    ipcClient?.app.addRecentDocument({ path: rawPath })

    return {
      source: {
        kind: 'electron-file',
        path: rawPath,
        hash: fileHash,
        size: fileSize,
        name: fileName,
      },
      hash: fileHash,
      size: fileSize,
      name: fileName,
      playList,
    }
  }
}
