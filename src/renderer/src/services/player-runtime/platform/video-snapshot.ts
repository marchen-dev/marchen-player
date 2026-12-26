import type { SnapshotPort } from './ports'

// 只检查缩小的中心区域，忽略上下黑边和边缘水印。
export function usableThumbnail(rgba: Uint8ClampedArray) {
  let sum = 0
  let squares = 0
  const count = rgba.length / 4
  if (!count) return false
  for (let i = 0; i < rgba.length; i += 4) {
    const y = (rgba[i] * 3 + rgba[i + 1] * 6 + rgba[i + 2]) / 10
    sum += y
    squares += y * y
  }
  const mean = sum / count
  return mean > 12 && squares / count - mean * mean > 36
}

// drawImage 必须在切换媒体前同步完成。编码只使用独立画布，不再访问播放元素。
export function videoSnapshotPort(maxWidth: number): SnapshotPort {
  return {
    async capture({ video }) {
      const { videoWidth: w, videoHeight: h } = video
      if (!w || !h || video.readyState < 2 || video.seeking || video.ended) return
      const canvas = document.createElement('canvas')
      canvas.width = 32
      canvas.height = 18
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(video, w * 0.1, h * 0.15, w * 0.8, h * 0.7, 0, 0, 32, 18)
      if (!usableThumbnail(ctx.getImageData(0, 0, 32, 18).data)) return
      const scale = Math.min(1, maxWidth / w, (maxWidth * 2) / h)
      canvas.width = Math.max(1, Math.round(w * scale))
      canvas.height = Math.max(1, Math.round(h * scale))
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.82),
      )
      if (!blob) return
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
      })
    },
  }
}
