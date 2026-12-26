/**
 * Marchen 自定义协议常量
 *
 * 用于 Electron 的 protocol.handle 注册自定义协议，
 * 使应用可以通过 marchen:// 前缀访问本地文件资源（如视频、字幕等）
 */

/** 协议名称，用于 protocol.handle 注册 */
export const MARCHEN_PROTOCOL = 'marchen'

/** 协议前缀，用于拼接完整的协议 URL（如 marchen://path/to/file） */
export const MARCHEN_PROTOCOL_PREFIX = `${MARCHEN_PROTOCOL}://`

/** 只代理已知的公开图片，不能把任意地址交给主进程下载。 */
export function artworkSource(src: unknown) {
  if (typeof src !== 'string' || src.length > 512) return
  if (
    /^https:\/\/image\.tmdb\.org\/t\/p\/(?:w1280|w500|w300)\/[\w-]{1,120}\.(?:jpg|png|webp)$/.test(
      src,
    )
  )
    return 'tmdb'
  if (
    /^https:\/\/(?:assets\.anixplayer\.net|cdn\.dandanplay\.net)\/image\/(?:[\w-]+\/){1,5}[\w-]+\.(?:jpe?g|png|webp|avif)$/i.test(
      src,
    )
  )
    return 'dandan'
  return undefined
}
