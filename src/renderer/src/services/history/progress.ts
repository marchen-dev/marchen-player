/** 自然播完时历史记录将进度写为总时长。片尾前的任意位置仍可续播。 */
export function resumeTime(record?: { progress: number; duration: number }) {
  if (!record || !Number.isFinite(record.progress) || record.progress <= 0) return 0
  return record.duration > 0 && record.progress >= record.duration ? 0 : record.progress
}
