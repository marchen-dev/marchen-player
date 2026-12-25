import { ipcClient } from '@renderer/lib/client'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { useEffect } from 'react'

function setRatio(ratio: number) {
  void ipcClient?.app
    .setPlaybackRatio({ ratio })
    .catch((error) => reportOperationalError('player', 'window.resize', error))
}

// 两个内核都经 video 呈现，使用实际显示尺寸，包含像素宽高比。
export function usePlaybackWindowRatio(
  video: HTMLVideoElement | null,
  rotation: number,
  enabled: boolean,
) {
  useEffect(() => {
    if (!ipcClient) return
    if (!enabled) {
      setRatio(0)
      return
    }
    if (!video) return
    const sync = () => {
      const { videoWidth: width, videoHeight: height } = video
      if (width && height) setRatio(rotation % 180 ? height / width : width / height)
    }
    sync()
    video.addEventListener('resize', sync)
    return () => video.removeEventListener('resize', sync)
  }, [video, rotation, enabled])
}

// 切集时 NativePlayer 随 hash 重建，窗口只在真正退出播放或离开页面时恢复。
export function usePlaybackWindowRestore(stopped: boolean) {
  useEffect(() => {
    if (stopped) setRatio(0)
  }, [stopped])
  useEffect(() => () => setRatio(0), [])
}
