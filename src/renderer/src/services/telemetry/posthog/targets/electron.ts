import posthog from 'posthog-js/dist/module.full.no-external'

import { configureFeatureFlagReader, configureRemoteConfigSource } from '../../flags'
import { createPostHogTelemetryClient } from '../client'
import { createPostHogOptions } from '../options'

export const initializePostHogTarget = (key: string) => {
  posthog.init(key, {
    ...createPostHogOptions(),
    disable_external_dependency_loading: true,
  })
  configureFeatureFlagReader((flag) => posthog.getFeatureFlag(flag) ?? undefined)
  configureRemoteConfigSource({
    // flag 未开启时 payload 为空；getFeatureFlagResult 同时会记录一次 flag 曝光
    read: (flag) => {
      const result = posthog.getFeatureFlagResult(flag)
      return result?.enabled ? result.payload : undefined
    },
    subscribe: (listener) => posthog.onFeatureFlags(() => listener()),
  })
  return createPostHogTelemetryClient(posthog)
}
