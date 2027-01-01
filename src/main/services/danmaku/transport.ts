/** 保留平台各自的地址校验与重试，网络请求只经过匿名 Electron 分区。 */
export const fetchDanmaku: typeof fetch = async (input, options) => {
  if (typeof input !== 'string') throw new TypeError('弹幕接口需要字符串地址')
  const { requestDanmaku } = await import('../../lib/media-request')
  return requestDanmaku(input, options ?? {})
}
