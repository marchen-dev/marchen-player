import { reportSiteError } from '../telemetry'

// 官网只接收演示异常，不混入播放器的功能使用统计。
export function captureFeatureUsed(..._args: unknown[]): void {}

export function reportOperationalError(
  _area: string,
  operation: string,
  error: unknown,
  ..._rest: unknown[]
): void {
  reportSiteError(error, operation)
  console.warn(`[site] ${operation}`, error)
}
