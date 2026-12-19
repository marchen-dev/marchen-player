/**
 * 替换播放器的遥测入口：官网的弹幕演示不上报功能使用与运行错误。
 * 只保留函数签名，错误仍输出到控制台方便排查。
 */
export function captureFeatureUsed(..._args: unknown[]): void {}

export function reportOperationalError(
  _area: string,
  operation: string,
  error: unknown,
  ..._rest: unknown[]
): void {
  console.warn(`[site] ${operation}`, error)
}
