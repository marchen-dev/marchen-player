import { getStorageNS } from '@renderer/lib/ns'
import { sampleHost } from '@renderer/services/sample/embed'
import { atomWithStorage, createJSONStorage } from 'jotai/utils'

export const createSettingATom = <T extends object>(
  settingKey: string,
  createDefaultSettings: () => T,
  normalize: (value: T) => T = (value) => value,
  migrate?: (saved: T) => T,
) => {
  // 官网页内的演示与独立 Web 播放器同源，不能互相改写偏好或订阅对方的设置变化。
  let memory: string | null = null
  const storage = sampleHost
    ? createJSONStorage<T>(() => ({
        getItem: () => memory,
        setItem: (_key, value) => {
          memory = value
        },
        removeItem: () => {
          memory = null
        },
      }))
    : createJSONStorage<T>()
  const key = getStorageNS(settingKey)
  const defaults = createDefaultSettings()
  // 仅在初始化时迁移已有存档，避免挂载、跨标签同步或普通写入时反复执行。
  if (migrate && !sampleHost) {
    const saved = storage.getItem(key, defaults)
    const next = saved && saved !== defaults ? migrate(saved) : saved
    if (next !== saved) {
      try {
        storage.setItem(key, next)
      } catch (error) {
        // 配额不足时沿用原存档，不阻塞启动。
        console.warn('设置迁移写入失败', error)
      }
    }
  }
  return atomWithStorage(
    key,
    defaults,
    {
      ...storage,
      getItem: (key, initialValue) => normalize(storage.getItem(key, initialValue)),
      setItem: (key, value) => storage.setItem(key, normalize(value)),
      subscribe: storage.subscribe
        ? (key, callback, initialValue) =>
            storage.subscribe!(key, (value) => callback(normalize(value)), initialValue)
        : undefined,
    },
    {
      getOnInit: true,
    },
  )
}
