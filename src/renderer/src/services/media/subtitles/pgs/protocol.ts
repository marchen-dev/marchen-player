import type { PgsSessionErrorCode, PgsSessionStats } from '@marchen-dev/player/subtitles'
export type { PgsSessionErrorCode, PgsSessionStats } from '@marchen-dev/player/subtitles'
export type PgsSource =
  { kind: 'file'; file: File } | { kind: 'url'; url: string; remote?: boolean }

export interface PgsTrackRef {
  number: number
  uid: string
  codec: string
}

export type PgsWorkerRequest =
  | {
      type: 'open'
      source: PgsSource
      track: PgsTrackRef
      /** 容器未声明视频传递函数时的补充判断（例如兼容内核探测到的 PQ / HLG） */
      hdrHint?: boolean
    }
  /** 播放位置变化；generation 变化表示跳转、换偏移等需要丢弃旧结果的操作 */
  | { type: 'update'; time: number; generation: number; playing: boolean }
  | { type: 'close' }

export interface PgsBitmapRect {
  x: number
  y: number
  width: number
  height: number
  bitmap: ImageBitmap
}

/** 一个显示集的合成结果；rects 为空表示清屏。坐标属于 PGS 画布 */
export interface PgsBitmapFrame {
  /** 块在文件中的位置，作为稳定 ID（扫描与索引得到的值一致） */
  key: number
  start: number
  /** 下一个显示集的开始时间；尚不知道时为 Infinity */
  end: number
  width: number
  height: number
  rects: PgsBitmapRect[]
}

export type PgsWorkerReply =
  | { type: 'ready'; mode: 'index' | 'scan'; hdr: boolean }
  | {
      type: 'frames'
      generation: number
      frames: PgsBitmapFrame[]
      /** 仍需保留的帧 key；主线程应释放不在其中的位图 */
      keep: number[]
      /** 已送出帧的结束时间更新（扫描模式下，下一句被扫描到后才知道） */
      ends: [key: number, end: number][]
    }
  | { type: 'stats'; stats: PgsSessionStats }
  | { type: 'error'; code: PgsSessionErrorCode; message: string; fatal: boolean }
