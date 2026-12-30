import { isVideoFile } from '@marchen-dev/shared/media'

/** 分流时不能调用 selectFileBatch：它会替换当前播放列表，即使没有视频。 */
export function classifyPlayerDrop(files: File[]) {
  const videos = files.filter((file) => isVideoFile(file.name))
  if (videos.length) return { kind: 'video' as const, videos }
  const subtitles = files.filter((file) => /\.(?:ass|ssa|srt|vtt)$/i.test(file.name))
  const danmaku = files.filter((file) => /\.(?:xml|json)$/i.test(file.name))
  if (!subtitles.length && !danmaku.length) return { kind: 'unsupported' as const }
  return { kind: 'tracks' as const, subtitles, danmaku }
}

export type PlayerTrackDrop = Exclude<ReturnType<typeof classifyPlayerDrop>, { kind: 'video' }>
