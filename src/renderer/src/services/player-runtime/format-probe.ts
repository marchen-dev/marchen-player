import type { PlaybackResource } from './platform/media-resource'
import { UnsupportedInputFormatError } from 'mediabunny'

export async function probePlaybackTracks(resource: PlaybackResource) {
  try {
    const [description, primaryAudio] = await Promise.all([
      resource.metadata.describe(),
      resource.input.getPrimaryAudioTrack(),
    ])
    return { tracks: description.tracks, primaryAudioId: primaryAudio?.id }
  } catch (error) {
    if (!(error instanceof UnsupportedInputFormatError)) throw error
    return { tracks: [], primaryAudioId: undefined, formatError: error }
  }
}

/** 仅探测失败后读取，独立租约和超时，不阻塞原生起播或报错 UI。 */
export async function readFormatDiagnostics(resource: PlaybackResource, name: string) {
  const extension = /\.([^.\\/]+)$/.exec(name)?.[1]?.toLowerCase()
  let lease: ReturnType<PlaybackResource['acquire']> | undefined
  let size: number | undefined
  try {
    lease = resource.acquire()
    size = lease.source.size
    const bytes = size
      ? await lease.source.read(0, Math.min(size, 32), AbortSignal.timeout(1500))
      : new Uint8Array()
    return {
      extension,
      size_bytes: size,
      header_hex: Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(''),
    }
  } catch {
    return { extension, size_bytes: size, header_hex: null }
  } finally {
    lease?.release()
  }
}
