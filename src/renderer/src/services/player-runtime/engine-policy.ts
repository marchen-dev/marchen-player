export type PlayerEngine = 'native' | 'compat'
export type EnginePreference = 'auto' | PlayerEngine

/** 持久化旧值仅在读取边界兼容，后续写入统一使用 compat。 */
export function normalizeEnginePreference(value: unknown): EnginePreference {
  if (value === 'canvas' || value === 'compat') return 'compat'
  return value === 'native' ? 'native' : 'auto'
}
