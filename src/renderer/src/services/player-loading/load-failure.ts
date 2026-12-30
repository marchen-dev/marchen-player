import type { ErrorState } from '@marchen-dev/player-loading'
import type { MediaSourceErrorCode } from '@marchen-dev/shared/media-sources'
import { isMediaSourceErrorCode } from '@marchen-dev/shared/media-sources'
import { t } from '@renderer/lib/i18n'

/**
 * 加载失败（导入或识别阶段出错）时的文案与可用操作。
 *
 * 底层错误只作为诊断详情；界面按来源给出用户能理解的原因和下一步。
 * 媒体源带稳定错误码，可以区分「重试能解决」与「需要去媒体源处理」。
 */

/** 第一个是主操作；「返回」由界面固定追加，不在此列 */
export type LoadFailureAction = 'retry' | 'change_link' | 'reselect' | 'open_source'

/** 本地文件打开失败的原因，决定标题、说明与文件卡片上的图标 */
export type LocalFailureReason = 'not_found' | 'permission' | 'downloading' | 'unknown'

/** 失败的本地文件：界面在标题下显示文件名，让用户知道是哪个视频打不开 */
export interface LocalFailureFile {
  name: string
  reason: LocalFailureReason
}

export interface LoadFailureView {
  title: string
  /**
   * 标题之下的补充说明。本地文件失败时第二行显示文件名，标题已能说清的原因
   * （找不到、读取失败）不再重复说明，为空字符串
   */
  description: string
  actions: LoadFailureAction[]
  /**
   * 是否提供「反馈问题」。原因明确、用户自己能处理的失败（找不到文件、没有权限、
   * 需要重新登录、连不上服务器）不是程序问题，不给反馈入口；原因不明的才可能是 bug
   */
  reportable: boolean
  file?: LocalFailureFile
}

/** 本地导入链路上的稳定错误码与失败原因的对应；不在表里的都按笼统原因处理 */
const LOCAL_REASONS: Record<string, LocalFailureReason> = {
  'videoImport.file_moved': 'not_found',
  'videoImport.permission_denied': 'permission',
  'downloads.not_finished': 'downloading',
}

/**
 * 重试无效、需要到媒体源页面重新登录或检查配置的错误。
 * 标题在取用时按错误码查 `player:loadFailure.provider.titles.<错误码>`，不放在模块顶层的常量里。
 */
const OPEN_SOURCE_CODES = ['auth_failed', 'forbidden', 'source_removed', 'not_found'] as const
type OpenSourceCode = (typeof OPEN_SOURCE_CODES)[number]
const isOpenSourceCode = (code: MediaSourceErrorCode): code is OpenSourceCode =>
  (OPEN_SOURCE_CODES as readonly string[]).includes(code)

/** 服务器能力或证书问题，重试与重新登录都无法解决 */
const UNRECOVERABLE = new Set<MediaSourceErrorCode>([
  'certificate',
  'unsupported_version',
  'range_unsupported',
])

export function describeLoadFailure(state: ErrorState, isWeb: boolean): LoadFailureView {
  if (state.providerRequest) return describeProviderFailure(state.error.code, isWeb)

  if (state.remoteRequest) {
    return {
      title: t('player:loadFailure.remote.title'),
      description: t('player:loadFailure.remote.description'),
      // Web 端没有网络视频能力，只能返回
      actions: isWeb ? [] : ['retry', 'change_link'],
      // 链接打不开的原因无法细分，可能是格式或读取问题，允许反馈
      reportable: true,
    }
  }

  const reason = (state.error.code && LOCAL_REASONS[state.error.code]) || 'unknown'
  const local = state.localRequest
  return {
    title: t(`player:loadFailure.local.${reason}.title`),
    // 只有标题说不清下一步的原因才补一句：没有权限要去改权限，没下载完要等下载
    description:
      reason === 'permission' || reason === 'downloading'
        ? t(`player:loadFailure.local.${reason}.description`)
        : '',
    // 还没下载完的文件重新选择也打不开，只能返回
    actions: reason === 'downloading' ? [] : ['reselect'],
    reportable: reason === 'unknown',
    file: local && { name: local.name, reason },
  }
}

function describeProviderFailure(code: string | undefined, isWeb: boolean): LoadFailureView {
  // 媒体源只在桌面端提供，Web 端既不能重试也没有媒体源页面
  if (!isMediaSourceErrorCode(code)) {
    return {
      title: t('player:loadFailure.provider.unreachableTitle'),
      description: t('player:loadFailure.provider.unreachableDescription'),
      actions: isWeb ? [] : ['retry'],
      reportable: false,
    }
  }

  const description = t(`errors:mediaSource.${code}`)
  if (isOpenSourceCode(code)) {
    return {
      title: t(`player:loadFailure.provider.titles.${code}`),
      description,
      actions: isWeb ? [] : ['open_source'],
      reportable: false,
    }
  }
  if (UNRECOVERABLE.has(code)) {
    return {
      title: t('player:loadFailure.provider.unplayableTitle'),
      description,
      actions: [],
      reportable: true,
    }
  }
  return {
    title:
      code === 'unreachable' || code === 'invalid_response'
        ? t('player:loadFailure.provider.unreachableTitle')
        : t('player:loadFailure.provider.openFailedTitle'),
    description,
    actions: isWeb ? [] : ['retry'],
    // 连不上服务器是网络或服务器的问题；其余打开失败原因不明，允许反馈
    reportable: code !== 'unreachable',
  }
}
