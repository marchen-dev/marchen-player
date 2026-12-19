export const NON_CRITICAL_FEATURE_FLAGS = {
  'compact-library-cards': false,
  'player-control-hints': true,
  'settings-ai-badge': false,
} as const

export type NonCriticalFeatureFlag = keyof typeof NON_CRITICAL_FEATURE_FLAGS
type FlagValue = boolean | string
type FlagReader = (flag: NonCriticalFeatureFlag) => FlagValue | undefined

let reader: FlagReader | undefined

export const configureFeatureFlagReader = (next?: FlagReader): void => {
  reader = next
}

export const getFeatureFlag = <F extends NonCriticalFeatureFlag>(
  flag: F,
): FlagValue | (typeof NON_CRITICAL_FEATURE_FLAGS)[F] => {
  try {
    return reader?.(flag) ?? NON_CRITICAL_FEATURE_FLAGS[flag]
  } catch {
    return NON_CRITICAL_FEATURE_FLAGS[flag]
  }
}

/**
 * 远程配置：读 flag 附带的 payload（例如远程通知 `announcement`），并在 flag 重新拉取后通知订阅方。
 *
 * 业务代码不直接引用 PostHog SDK；遥测初始化时由 PostHog target 注册读取方式。
 * 订阅可以早于注册：注册时补一次通知，保证启动顺序不影响拿到配置。
 */
export interface RemoteConfigSource {
  read: (flag: string) => unknown
  /** flag 加载或刷新后回调；返回取消订阅函数 */
  subscribe: (listener: () => void) => () => void
}

let remoteSource: RemoteConfigSource | undefined
let detachRemoteSource: (() => void) | undefined
const remoteListeners = new Set<() => void>()

const notifyRemoteListeners = () => {
  for (const listener of remoteListeners) {
    try {
      listener()
    } catch {
      /* 单个订阅方出错不影响其他订阅方 */
    }
  }
}

export const configureRemoteConfigSource = (next?: RemoteConfigSource): void => {
  detachRemoteSource?.()
  detachRemoteSource = undefined
  remoteSource = next
  if (next) {
    try {
      detachRemoteSource = next.subscribe(notifyRemoteListeners)
    } catch {
      /* 订阅失败时只靠注册时的这次通知 */
    }
  }
  notifyRemoteListeners()
}

/** 读取 flag 的 payload；未注册、flag 未开启或读取出错时返回 undefined */
export const getRemoteConfig = (flag: string): unknown => {
  try {
    return remoteSource?.read(flag)
  } catch {
    return undefined
  }
}

/** 订阅远程配置变化（flag 首次加载、刷新、注册或重置） */
export const onRemoteConfigChange = (listener: () => void): (() => void) => {
  remoteListeners.add(listener)
  return () => remoteListeners.delete(listener)
}
