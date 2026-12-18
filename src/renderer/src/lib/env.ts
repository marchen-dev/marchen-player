import { readApiRouteConfig, readApiSignConfig } from '@renderer/request/api-route-config'
import { readSampleAssetsBase } from '@renderer/services/sample/config'
import { readTranslationAssetsBase } from '@renderer/services/translation/assets/config'

export const SENTRY_DSN = import.meta.env.VITE_SENTRY_DSN?.trim() ?? ''
export const POSTHOG_KEY = import.meta.env.VITE_POSTHOG_KEY?.trim() ?? ''
export const POSTHOG_HOST = import.meta.env.VITE_POSTHOG_HOST?.trim() ?? ''

export const isDev = import.meta.env.DEV
export const isProd = import.meta.env.PROD
export const isTelemetryEnabled = isProd || import.meta.env.VITE_TELEMETRY_DEBUG === 'true'

export const API_ROUTES = readApiRouteConfig(import.meta.env)
export const API_SIGN = readApiSignConfig(import.meta.env)
/** 翻译引擎与模型的存储桶基址；未配置为 null，弹幕翻译不可用 */
export const TRANSLATION_ASSETS_BASE = readTranslationAssetsBase(import.meta.env)
/** 示例视频的存储桶基址；未配置为 null，Web 空态不显示示例入口 */
export const SAMPLE_ASSETS_BASE = readSampleAssetsBase(import.meta.env)
