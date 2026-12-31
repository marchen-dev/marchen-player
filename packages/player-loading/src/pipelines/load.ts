/**
 * 主加载 Pipeline
 *
 * 编排完整的加载流程：import → hash → match → [wait user] → danmaku → ready
 * 使用 RxJS concat 保证步骤顺序执行，通过 event$ 输出状态转换事件。
 */

import type { Observable } from 'rxjs'
import type {
  Command,
  DanmakuEntry,
  HistoryEntry,
  MatchedVideo,
  PipelineEvent,
  ServiceDeps,
  VideoInfo,
} from '../types'
import { concat, defer, EMPTY, from, of } from 'rxjs'
import { filter, map, take } from 'rxjs/operators'

import { mergeDanmakuEntries } from '../state-machine'
import { getPersistentMediaSource } from '../types'

/**
 * 创建主加载 pipeline
 *
 * @param source 加载来源（file 或 path）
 * @param deps 注入的依赖
 * @param command$ 命令流（用于等待用户选择）
 * @returns Observable<PipelineEvent> 状态转换事件流
 */
export function createLoadPipeline(
  source: { type: 'file'; file: File } | { type: 'path'; path: string },
  deps: ServiceDeps,
  command$: Observable<Command>,
): Observable<PipelineEvent> {
  return concat(
    // Step 1: 开始导入
    of<PipelineEvent>({ type: 'started' }),

    // Step 2: 导入视频获取基本信息
    defer(() => {
      const importPromise =
        source.type === 'file'
          ? deps.importer.importFromFile(source.file)
          : deps.importer.importFromPath(source.path)

      return from(importPromise).pipe(map((video): PipelineEvent => ({ type: 'hashed', video })))
    }),

    // Step 3-5: 匹配 → 可能等待用户 → 加载弹幕 → ready
    // 使用 defer 确保在前面步骤完成后才执行（需要 video 数据）
    defer(() => createMatchAndLoadSegment(deps, command$)),
  )
}

/**
 * 匹配 + 加载弹幕段（占位）
 * 实际的匹配和加载逻辑在 service.ts 的 executeFullLoad 中编排，
 * 因为需要访问 service 的 currentState 和 command$。
 */
function createMatchAndLoadSegment(
  _deps: ServiceDeps,
  _command$: Observable<Command>,
): Observable<PipelineEvent> {
  return EMPTY
}

export function historyMatch(history: HistoryEntry | null): MatchedVideo | undefined {
  return history?.episodeId && history?.animeId
    ? {
        episodeId: history.episodeId,
        animeTitle: history.animeTitle || '',
        episodeTitle: history.episodeTitle || '',
        animeId: history.animeId,
      }
    : undefined
}

/** 优先复用已读取的记录，首次加载和重试共用此入口。 */
export function executeMatch(
  video: VideoInfo,
  deps: ServiceDeps,
  record?: HistoryEntry | null,
): Observable<PipelineEvent> {
  return defer(async () => {
    const match = historyMatch(record === undefined ? await deps.history.get(video.hash) : record)
    if (match) return { type: 'matched' as const, matchOrigin: 'history' as const, match }

    // 首次远程开播与前缀读取并行。这里等待时播放器已经收到 ready。
    const matchHash = video.matchHash ?? (await deps.importer.waitForMatchHash?.(video))
    // 远程来源没读到识别前缀时没有可靠 hash，直接交给用户手动匹配
    if ((video.source.kind === 'remote-url' || video.source.kind === 'provider-item') && !matchHash)
      return { type: 'waitingUser' as const, video, matchData: { isMatched: false, matches: [] } }

    // 调 API 匹配
    const result = await deps.api.match({
      hash: matchHash ?? video.hash,
      size: video.size,
      name: video.name,
    })

    // 精准匹配
    if (result.isMatched && result.matches[0]) {
      const m = result.matches[0]
      return {
        type: 'matched' as const,
        matchOrigin: 'auto' as const,
        match: {
          episodeId: m.episodeId,
          animeTitle: m.animeTitle || '',
          episodeTitle: m.episodeTitle || '',
          animeId: m.animeId,
        },
      }
    }

    // 未精准匹配，需要用户选择
    return {
      type: 'waitingUser' as const,
      matchData: result,
      video,
    }
  }) as Observable<PipelineEvent>
}

/** 只有历史确认属于同一剧集的在线缓存才能沿用，本地来源始终保留。 */
export async function getAvailableDanmaku(
  video: VideoInfo,
  deps: ServiceDeps,
  match?: MatchedVideo,
): Promise<DanmakuEntry[]> {
  const [cached, history] = await Promise.all([
    deps.cache.get(video.hash),
    deps.history.get(video.hash),
  ])
  const sameMatch =
    match && history?.episodeId === match.episodeId && history?.animeId === match.animeId
  return (cached ?? history?.danmaku ?? []).filter((entry) => entry.type !== 'auto' || sameMatch)
}

/**
 * 执行弹幕加载逻辑
 * 优先使用缓存，新番或无缓存时重新请求
 */
export function executeFetchDanmaku(
  match: MatchedVideo,
  video: VideoInfo,
  deps: ServiceDeps,
  forceRefresh = false,
): Observable<PipelineEvent> {
  return defer(async () => {
    const { hash } = video

    // 检查缓存
    if (!forceRefresh) {
      const cached = await getAvailableDanmaku(video, deps, match)
      const isStale = await deps.cache.isStale(hash)
      if (cached.some((entry) => entry.type === 'auto') && !isStale) {
        const mergedComments = mergeDanmakuEntries(cached)
        return { type: 'danmakuLoaded' as const, danmaku: cached, mergedComments }
      }
    }

    // 请求新弹幕（始终取原文，繁简转换在渲染层完成）
    const commentsData = await deps.api.getDanmu(match.episodeId, { withRelated: true })

    // 保留已有的 local 弹幕
    const existingCache = await deps.cache.get(hash)
    const localDanmaku = existingCache?.filter((d) => d.type !== 'auto') ?? []
    const selected =
      existingCache?.find((d) => d.type === 'auto' && d.source === 'dandanplay')?.selected ?? true

    const danmaku: DanmakuEntry[] = [
      { type: 'auto', source: 'dandanplay', content: commentsData, selected },
      ...localDanmaku,
    ]

    const mergedComments = mergeDanmakuEntries(danmaku)
    return { type: 'danmakuLoaded' as const, danmaku, mergedComments }
  }) as Observable<PipelineEvent>
}

/**
 * 等待用户选择（selectMatch 或 playNow）
 * pipeline 在此处"挂起"，直到收到用户命令
 */
export function waitForUserSelection(command$: Observable<Command>): Observable<Command> {
  return command$.pipe(
    filter((cmd) => cmd.type === 'selectMatch' || cmd.type === 'playNow'),
    take(1),
  )
}

/**
 * 完成加载：保存历史并维持 ready 稳定终态
 */
export function executeFinish(
  video: VideoInfo,
  match: MatchedVideo,
  danmaku: DanmakuEntry[],
  mergedComments: import('../types').CommentModel[],
  deps: ServiceDeps,
): Observable<PipelineEvent> {
  return defer(async () => {
    await deps.history.save({
      hash: video.hash,
      source: getPersistentMediaSource(video),
      episodeId: match.episodeId,
      animeTitle: match.animeTitle,
      episodeTitle: match.episodeTitle,
      animeId: match.animeId,
      danmaku,
    })
    await deps.cache.set(video.hash, danmaku)
    return { type: 'danmakuLoaded' as const, danmaku, mergedComments }
  }) as Observable<PipelineEvent>
}
