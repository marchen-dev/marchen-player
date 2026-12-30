/**
 * 字幕失败的低基数原因，main 与 renderer 共用。
 * 遥测只按原因聚合，原始文案可能含本地路径或字幕正文，不进入上报。
 */
export type SubtitleFailureReason =
  | 'read_failed'
  | 'not_downloaded'
  | 'unsupported_format'
  | 'too_large'
  | 'vtt_header'
  | 'timestamp_invalid'
  | 'empty'
  /** 内嵌：MKV/EBML 结构损坏或无法定位 */
  | 'container_invalid'
  /** 内嵌：字幕块截断、缺少时间或时长、使用不支持的 lacing */
  | 'block_invalid'
  /** 内嵌：ASS 事件字段或时间无效 */
  | 'event_invalid'
  /** 字幕文本不是合法 UTF-8 */
  | 'text_encoding'
  /** 内嵌：压缩字幕块解压失败 */
  | 'decompress_failed'
  /** 内嵌：目标轨道不存在或已变化 */
  | 'track_missing'
  | 'unknown'

/**
 * 原因下的细分诊断，同样是低基数稳定值，只用于遥测定位具体失败点，不参与界面文案与 issue 分组。
 * 原始错误说明不进上报，没有细分时线上只能看到 reason，无法区分同一原因下的不同抛出点。
 */
export type SubtitleFailureDetail =
  /** block_invalid：Cluster 中的字幕块出现在 Cluster 时间之前 */
  | 'missing_cluster_time'
  /** block_invalid：字幕块头被截断或使用了不支持的 lacing */
  | 'lacing'
  /** block_invalid：字幕块既没有 BlockDuration，轨道也没有 DefaultDuration */
  | 'missing_duration'
  /** block_invalid：按索引读取单个块时结构无效 */
  | 'indexed_block'

export interface SubtitleErrorOptions extends ErrorOptions {
  detail?: SubtitleFailureDetail
}

/** 带稳定原因的字幕错误；message 面向用户展示，reason 面向遥测聚合 */
export class SubtitleError extends Error {
  readonly reason: SubtitleFailureReason
  readonly detail?: SubtitleFailureDetail
  /**
   * 失败所在内嵌轨的 Matroska codec ID，由知道轨道的上层补充（抛出点未必拿得到轨道）。
   * 上报前会枚举化，原始值不直接进入遥测属性。
   */
  codec?: string
  container?: {
    format: 'ebml' | 'segment' | 'unknown'
    header: string
    elementOffset?: number
    firstByte?: number
  }

  constructor(reason: SubtitleFailureReason, message: string, options?: SubtitleErrorOptions) {
    super(message, options)
    this.name = 'SubtitleError'
    this.reason = reason
    if (options?.detail) this.detail = options.detail
  }
}

export const getSubtitleFailureReason = (error: unknown): SubtitleFailureReason =>
  error instanceof SubtitleError ? error.reason : 'unknown'
