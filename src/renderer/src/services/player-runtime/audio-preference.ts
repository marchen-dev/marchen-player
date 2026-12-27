import type { MediaAudioTrack } from '@renderer/features/player/session/types'

function language(value: string) {
  try {
    return Intl.getCanonicalLocales(value)[0] ?? value
  } catch {
    return value
  }
}

/** 轨道编号只在媒体内有效；恢复时核对描述，找不到则选择明确的默认轨。 */
export function restoreAudioPreference(
  tracks: readonly MediaAudioTrack[],
  saved?: MediaAudioTrack,
  primaryId?: number,
) {
  if (saved) {
    const matches = tracks.filter(
      (track) =>
        language(track.language) === language(saved.language) &&
        track.codec === saved.codec &&
        track.label === saved.label &&
        track.channels === saved.channels,
    )
    const exact = matches.find((track) => track.id === saved.id)
    if (exact) return exact.id
    if (matches.length === 1) return matches[0].id
  }
  return (
    tracks.find((track) => track.id === primaryId)?.id ??
    tracks.find((track) => track.default)?.id ??
    tracks[0]?.id
  )
}

/** null 表示确实没有数据包，undefined 表示未知。时间戳为零、负数或延迟开声都有效。 */
export async function findAudioFallback(
  tracks: readonly MediaAudioTrack[],
  selectedId: number | undefined,
  firstTimestamp: (id: number) => Promise<number | null | undefined>,
) {
  const selected = tracks.find((track) => track.id === selectedId)
  if (!selected || tracks.length < 2 || (await firstTimestamp(selected.id)) !== null) return
  return findAlternateAudio(tracks, selected, firstTimestamp)
}

/** 仅返回确实读到数据的备选轨道，不据此判定原轨道为空。 */
export async function findAlternateAudio(
  tracks: readonly MediaAudioTrack[],
  selected: MediaAudioTrack,
  firstTimestamp: (id: number) => Promise<number | null | undefined>,
) {
  const rank = (track: MediaAudioTrack) =>
    (selected.language !== 'und' && track.language === selected.language ? 2 : 0) +
    Number(track.default)
  const candidates = tracks
    .filter((track) => track.id !== selected.id && track.codec)
    .sort((a, b) => rank(b) - rank(a))
  for (const candidate of candidates) {
    if (Number.isFinite(await firstTimestamp(candidate.id))) return candidate.id
  }
  return undefined
}
