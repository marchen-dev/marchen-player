import { UserError } from '@marchen-dev/shared/errors'
import { calculateFileHash } from '@marchen-dev/shared/lib/calc-file-hash'

/**
 * 计算拖入 / 选择的本地文件哈希，并把「文件已不存在」翻成稳定错误码。
 *
 * 浏览器读取已被移动或删除的 File 时抛 NotFoundError（DOMException 的 code 是数字，
 * 加载服务读不到字符串错误码），这里转成与 Electron 按路径打开时一致的 `videoImport.file_moved`，
 * 失败界面才能说出具体原因。NotReadableError 既可能是权限也可能是文件在选择后被修改，
 * 无法区分，保持原样走笼统说明。
 */
export async function hashLocalFile(file: File): Promise<string> {
  try {
    return await calculateFileHash(file)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') {
      throw new UserError('videoImport.file_moved', '视频文件可能被移动，无法继续播放', undefined, {
        cause: error,
      })
    }
    throw error
  }
}
