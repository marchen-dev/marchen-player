import { getStorageNS } from '@renderer/lib/ns'
import { sampleHost } from '@renderer/services/sample/embed'
import { atomWithStorage, createJSONStorage } from 'jotai/utils'

export const createSettingATom = <T extends object>(
  settingKey: string,
  createDefaultSettings: () => T,
  normalize: (value: T) => T = (value) => value,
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
  return atomWithStorage(
    getStorageNS(settingKey),
    createDefaultSettings(),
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
