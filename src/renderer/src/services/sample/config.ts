export interface SampleAssetsEnvironment {
  VITE_SAMPLE_ASSETS_URL?: string
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * 读取示例视频的存储桶基址（例如 https://assets.suemor.com/marchen/samples），构建脚本与 Renderer 共用。
 *
 * 可选：不配置时返回 null，Web 空态不显示「试试示例视频」，本地开发与 PR 检查不受影响。
 * 配置了但格式非法时抛错，避免把打不开的地址带进正式包。本机回环地址允许 HTTP，便于本地验证。
 */
export const readSampleAssetsBase = (env: SampleAssetsEnvironment): string | null => {
  const value = env.VITE_SAMPLE_ASSETS_URL?.trim()
  if (!value) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('示例视频配置 VITE_SAMPLE_ASSETS_URL 必须是有效的 HTTPS 地址')
  }
  const secure =
    url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname))
  if (!secure || url.search || url.hash) {
    throw new Error('示例视频配置 VITE_SAMPLE_ASSETS_URL 必须是无查询参数和片段的 HTTPS 基址')
  }
  return url.toString().replace(/\/+$/, '')
}
